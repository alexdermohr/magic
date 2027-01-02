#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { createConnection, createServer } from "node:net";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";

const installedMatcher = new URL("./rememberedAnswers.ts", import.meta.url);
const { rememberedAnswerKey, makeRememberedAnswer } = await import(
  (existsSync(installedMatcher)
    ? installedMatcher
    : new URL("../../src/lib/rememberedAnswers.ts", import.meta.url)
  ).href
);

const USAGE = `Usage: seat-client.mjs [--state DIR] COMMAND

  Ada on Heim-PC: systemctl --user start manabrew-ada-seat.service   (includes login)
  Ada commands:   --state ~/.local/state/manabrew-ada-seat status | rooms | stop

  serve --name NAME [--player simulation|responses] [--url https://magic.commonthing.net] [--idle-exit MINUTES]
        [--relay ws://127.0.0.1:PORT --decks FILE]   hold the seat connection
        [--model-requests N --model-requests-per-game N]  explicit admitted Responses run bounds
        [--shared-table]                             Ada at the site's own table, ranked or casual
  login FILE            read the access password (with --relay: the relay key) from FILE
  status | rooms | decks | view | stop | timings
  talk GAME SEAT [TEXT]                             read or send public room chat
  join ROOM [--password-file FILE]
  deck NAME | ready | unready | leave
  format Commander | start                           only for the longest-seated connected player
  bots [DECK...] [--provider forge|manabot]            seat server bots (default: forge)
  wait [--timeout S] [--change] [--brief] [--since REVISION]   until a decision is open
  card ID                                            full visible card data
  log --game GAME --seat SEAT                       last finished public table chat (managed Ada, offline)
  log [--since ENTRY]                                public game log, oldest entry first
  context GAME SEAT [--cursor CURSOR] [--limit N]      read public Chronicle and own legal choices
  answer PROMPT JSON [--wait S] [--brief] [--since REVISION]   JSON is one of the forms in prompt.answer
    --remember --game GAME --seat SEAT               remember the confirmed choice for this game
  remembered GAME SEAT | forget GAME SEAT KEY         manage this game's remembered answers
  ranked on | off                                    whether the next game counts, same player only
  record                                             wins, losses and the latest ranked games
  mode full | auto                                   auto answers prompts without a choice locally
  rematch GAME | concede GAME
  resume GAME SEAT                                   let a released API player decide again`;

const DEFAULT_URL = "https://magic.commonthing.net";
const ACCESS_COOKIE = "__Host-manabrew_access";
const COMMAND_TIMEOUT_MS = 15_000;
const KEEPALIVE_MS = 25_000;
const SILENCE_LIMIT_MS = 70_000;
const RECONNECT_DELAYS_MS = [500, 1_000, 2_000, 4_000, 8_000];
const RECONNECT_WINDOW_MS = 10 * 60_000;
const MAX_AUTO_ANSWERS = 40;
const REPLIES_KEPT = 8;
const DECIDING_MS = 15_000;
const BETWEEN_CALLS_MS = 2_000;
const NEWS_LIMIT = 60;
const PLAYER_LOG_LIMIT = 20;
const TABLE_LOG_LIMIT = 256;
const JOURNAL_LIMIT = 40;
const JOURNAL_BYTES = 32 * 1024;
const JOURNAL_FRAGMENT_BYTES = 24 * 1024;
const MAX_CONTROL_MS = 5 * 60_000;
const PUBLIC_ZONES = new Set([
  "battlefield",
  "graveyard",
  "exile",
  "command",
  "attractions",
  "junkyard",
]);
export const STEPS = [
  "untap",
  "upkeep",
  "draw",
  "main1",
  "combatBegin",
  "combatDeclareAttackers",
  "combatDeclareBlockers",
  "combatFirstStrikeDamage",
  "combatDamage",
  "combatEnd",
  "main2",
  "endOfTurn",
  "cleanup",
];

export class SeatError extends Error {
  constructor(code, message, detail) {
    super(message);
    this.code = code;
    this.detail = detail;
  }
}

// config.js is a script: web-entrypoint.sh writes the relay as a property of one object, the
// Commonserver file assigns it afterwards. The last one wins, as in the browser. Never evaluate it.
export function relayKey(config) {
  const relay = [...config.matchAll(/\brelay["']?\s*[:=]\s*(\{[^{}]*\})/g)].at(-1)?.[1];
  const literal = relay?.match(/["']?password["']?\s*:\s*("(?:[^"\\]|\\.)*")/)?.[1];
  if (!literal) throw new SeatError("siteError", "The site configuration names no relay");
  return JSON.parse(literal);
}

// The stops the web client starts with (usePhaseStopStore).
const STOP_STEPS = STEPS.filter((step) => step !== "untap" && step !== "cleanup");
const SELF_STOPS = ["main1", "combatDeclareAttackers", "main2"];
const OPPONENT_STOPS = ["endOfTurn"];

const invalid = (message) => new SeatError("invalidAnswer", message);
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

function subset(chosen, allowed, label) {
  if (!Array.isArray(chosen)) throw invalid(`${label} must be a list`);
  if (new Set(chosen).size !== chosen.length) throw invalid(`${label} contains duplicates`);
  const unknown = chosen.filter((id) => !allowed.includes(id));
  if (unknown.length) throw invalid(`${label} not offered: ${JSON.stringify(unknown)}`);
  return chosen;
}

function permutation(chosen, all, label) {
  if (subset(chosen, all, label).length !== all.length)
    throw invalid(`${label} must contain every offered id exactly once`);
  return chosen;
}

function integer(value, min, max, label) {
  if (!Number.isInteger(value) || value < min || value > max)
    throw invalid(`${label} must be an integer from ${min} to ${max}`);
  return value;
}

// The two pass buttons of the web client: usePromptEffects and usePhaseStopStore.
// With exhaustStack, nextStop also lets the known stack resolve first. The current step then counts
// as a stop too, because its own window with an empty stack is still to come.
export function passTo(target, view, slot, exhaustStack = false) {
  if (!["nextStop", "endTurn"].includes(target)) throw invalid("to must be nextStop or endTurn");
  if (!view) throw invalid("no game state to pass from yet");
  const endTurn = target === "endTurn";
  const resolving = view.stack.length > 0;
  if (resolving && (endTurn || !exhaustStack)) return endTurn ? { exhaustStack: true } : {};
  const order = view.players.filter((player) => player.status === "playing").map(({ id }) => id);
  const start = order.indexOf(view.activePlayerId);
  if (start < 0) return {};
  const current = STOP_STEPS.indexOf(view.step);
  for (let turn = endTurn ? 1 : 0; turn <= order.length; turn++) {
    const playerId = order[(start + turn) % order.length];
    const stops = playerId === slot ? SELF_STOPS : OPPONENT_STOPS;
    const from = turn > 0 ? 0 : current < 0 ? STOP_STEPS.length : current + (resolving ? 0 : 1);
    const phase = STOP_STEPS.slice(from).find((step) => stops.includes(step));
    if (phase)
      return {
        until: { playerId, phase, throughCombat: endTurn },
        ...(resolving ? { exhaustStack } : {}),
      };
  }
  return {};
}

// Prompts that offer no choice, by the rules of the web client: isAutopassWindow for priority and
// the resolvers in components/prompts/internal for the rest. seatClient.test.ts compares the two.
const TRIVIAL = {
  chooseAction: (input) =>
    input.actions.every((offered) => offered.type === "activateAbility" && offered.isManaAbility) &&
    trivial("no action except mana", { type: "pass", exhaustStack: false }),
  chooseBoardTargets: (input) =>
    !input.cancellable &&
    !(input.maxTargets > input.minTargets && input.chosenTargets >= input.minTargets) &&
    input.candidates.length === 1 &&
    trivial("only legal target", { type: "boardTargets", chosen: [input.candidates[0]] }),
  chooseFromSelection: ({ options, minTotal, maxTotal }) =>
    options.length > 0 &&
    options.every((option) => !option.canRepeat && option.weight === 1) &&
    minTotal === maxTotal &&
    minTotal === options.length &&
    trivial("every option is required", {
      type: "selectionDecision",
      chosenIndices: options.map((_, index) => index),
    }),
  chooseColor: ({ validColors, amount }) =>
    amount === 1 &&
    validColors.length === 1 &&
    trivial("only legal color", { type: "colorDecision", chosenColors: { [validColors[0]]: 1 } }),
  chooseNumber: ({ min, max }) =>
    min != null &&
    min === max &&
    trivial("only legal number", { type: "numberDecision", chosenNumber: min }),
  chooseCards: ({ cards, min, max }) =>
    (max <= 0 || min >= cards.length) &&
    trivial(max <= 0 ? "no cards to choose" : "every card is required", {
      type: "chooseCardsDecision",
      chosenCardIds: max <= 0 ? [] : cards.map((card) => card.id),
    }),
  chooseDamageAssignmentOrder: ({ blockerIds }) =>
    blockerIds.length <= 1 &&
    trivial("at most one blocker", {
      type: "damageAssignmentOrderDecision",
      orderedBlockerIds: blockerIds,
    }),
  chooseCombatDamageAssignment: ({ blockerIds, defenderId, totalDamage }) => {
    const assignees = [...blockerIds, ...(defenderId ? [defenderId] : [])];
    return (
      assignees.length === 1 &&
      trivial("one recipient", {
        type: "combatDamageAssignmentDecision",
        assignments: [{ assigneeId: assignees[0], damage: totalDamage ?? 0 }],
      })
    );
  },
  scry: ({ cards, zones }) =>
    cards.length === 0 &&
    trivial("no cards", { type: "scryDecision", zoneCardIds: zones.map(() => []) }),
  reorder: ({ items }) =>
    items.length <= 1 &&
    trivial("at most one item", { type: "reorderDecision", orderedIds: items.map(({ id }) => id) }),
  revealCards: () => trivial("acknowledged", { type: "revealCardsAcknowledged" }),
  diceRolled: () => trivial("acknowledged", { type: "diceRolledAcknowledged" }),
};

function trivial(reason, output) {
  return { reason, output };
}

// Forge asks again once the mana which an operator told it to tap is in the pool.
function poolPayment({ prompt: { promptId, input }, sent }) {
  return (
    sent?.payingFor !== undefined &&
    sent.promptId !== promptId &&
    !sent.noEffect &&
    input.type === "payManaCost" &&
    input.cardId === sent.payingFor &&
    input.canConfirmFromPool &&
    trivial("payment already chosen", { type: "pay", auto: false })
  );
}

// An unattended seat has no combat overlay to dismiss. Keep this separate
// from the shared UI preference rules, like the payment shortcut above.
function emptyCombat({ input }) {
  const { type, attackers, error } = input;
  if (error || !Array.isArray(attackers)) return null;
  if (type === "chooseAttackers" && !attackers.length)
    return trivial("no eligible attackers", { type: "declareAttackers", assignments: [] });
  if (type === "chooseBlockers" && attackers.every((a) =>
    !a.mustBeBlocked && Array.isArray(a.validBlockerIds) &&
    a.validBlockerIds.length < Math.max(1, a.minBlockers ?? 1)))
    return trivial("no eligible blockers", { type: "declareBlockers", assignments: [] });
  return null;
}

export function trivialAnswer(prompt) {
  return TRIVIAL[prompt.input.type]?.(prompt.input) || null;
}

const PROMPTS = {
  chooseStartingPlayer: {
    forms: () => [{ type: "chooseStartingPlayerDecision", playerId: "<one of playerIds>" }],
    chooseStartingPlayerDecision: (out, input) => ({
      playerId: subset([out.playerId], input.playerIds, "playerId")[0],
    }),
  },
  mulligan: {
    forms: () => [{ type: "mulliganDecision", keep: "<true|false>" }],
    mulliganDecision: (out) => ({ keep: boolean(out.keep, "keep") }),
  },
  mulliganPutBack: {
    forms: (input) => [{ type: "mulliganPutBackDecision", cardIds: `<${input.count} card ids>` }],
    mulliganPutBackDecision: (out, input) => {
      const cardIds = subset(out.cardIds, input.handCardIds, "cardIds");
      integer(cardIds.length, input.count, input.count, "number of cards");
      return { cardIds };
    },
  },
  chooseAction: {
    forms: () => [
      { type: "act", actionId: "<id from actions>" },
      { type: "pass" },
      { type: "pass", exhaustStack: true },
      { type: "pass", until: { playerId: "<player id>", phase: "<step>" } },
      { type: "pass", to: "<nextStop|endTurn>" },
    ],
    act: action,
    pass: (out, _input, view, slot) => {
      const result = {};
      if (out.exhaustStack !== undefined)
        result.exhaustStack = boolean(out.exhaustStack, "exhaustStack");
      if (out.to !== undefined) return passTo(out.to, view, slot, result.exhaustStack);
      if (out.until !== undefined) {
        const until = out.until;
        if (!isObject(until)) throw invalid("until must be an object");
        const players = (view?.players ?? []).map((player) => player.id);
        subset([until.playerId], players, "until.playerId");
        subset([until.phase], STEPS, "until.phase");
        result.until = { playerId: until.playerId, phase: until.phase };
        if (until.throughCombat !== undefined)
          result.until.throughCombat = boolean(until.throughCombat, "until.throughCombat");
      }
      return result;
    },
  },
  payManaCost: {
    forms: (input) => [
      // auto taps mana into the pool; only a second answer without it spends the pool.
      { type: "pay", auto: !input.canConfirmFromPool },
      ...(input.actions.length ? [{ type: "act", actionId: "<id from actions>" }] : []),
      ...(input.cancellable ? [{ type: "cancel" }] : []),
    ],
    act: action,
    pay: (out, input) => {
      const auto = boolean(out.auto ?? !input.canConfirmFromPool, "auto");
      if (!auto && !input.canConfirmFromPool)
        throw invalid("the mana pool does not cover the cost yet");
      return { auto };
    },
    cancel,
  },
  chooseAttackers: {
    forms: () => [
      { type: "declareAttackers", assignments: [{ attackerId: "<id>", targetId: "<id>" }] },
      { type: "declareAttackers", assignments: [] },
    ],
    declareAttackers: (out, input) => {
      const assignments = list(out.assignments, "assignments").map((entry) => {
        const option = input.attackers.find((attacker) => attacker.attackerId === entry.attackerId);
        if (!option) throw invalid(`attacker not offered: ${entry.attackerId}`);
        subset([entry.targetId], option.validTargetIds, "targetId");
        return { attackerId: entry.attackerId, targetId: entry.targetId };
      });
      unique(
        assignments.map((entry) => entry.attackerId),
        "attackerId",
      );
      return { assignments };
    },
  },
  chooseBlockers: {
    forms: () => [
      { type: "declareBlockers", assignments: [{ blockerId: "<id>", attackerId: "<id>" }] },
      { type: "declareBlockers", assignments: [] },
    ],
    declareBlockers: (out, input) => {
      const assignments = list(out.assignments, "assignments").map((entry) => {
        const option = input.attackers.find((attacker) => attacker.attackerId === entry.attackerId);
        if (!option) throw invalid(`attacker not offered: ${entry.attackerId}`);
        subset([entry.blockerId], option.validBlockerIds, "blockerId");
        return { blockerId: entry.blockerId, attackerId: entry.attackerId };
      });
      unique(
        assignments.map((entry) => `${entry.blockerId}>${entry.attackerId}`),
        "assignment",
      );
      return { assignments };
    },
  },
  chooseBoardTargets: {
    forms: (input) => [
      { type: "boardTargets", chosen: ["<one id from candidates>"] },
      ...(input.chosenTargets >= input.minTargets ? [{ type: "boardTargets", chosen: [] }] : []),
      ...(input.cancellable ? [{ type: "cancel" }] : []),
    ],
    boardTargets: (out, input) => {
      const chosen = list(out.chosen, "chosen", false);
      // The Forge host reads only the first target of a response and asks again for the next one.
      if (chosen.length > 1) throw invalid("choose one target per answer; the engine asks again");
      if (!chosen.length && input.chosenTargets < input.minTargets)
        throw invalid("a target is required");
      return {
        chosen: chosen.map((wanted) => {
          const id = isObject(wanted) ? wanted.id : wanted;
          const matches = input.candidates.filter(
            (candidate) =>
              candidate.id === id && (!isObject(wanted) || candidate.kind === wanted.kind),
          );
          if (matches.length !== 1) throw invalid(`target not offered: ${JSON.stringify(wanted)}`);
          return matches[0];
        }),
      };
    },
    cancel,
  },
  chooseBoolean: {
    forms: (input) => [
      { type: "decision", value: `<true = ${input.confirmLabel} | false = ${input.denyLabel}>` },
    ],
    decision: (out) => ({ value: boolean(out.value, "value") }),
  },
  chooseFromSelection: {
    forms: () => [{ type: "selectionDecision", chosenIndices: ["<index in options, from 0>"] }],
    selectionDecision: (out, input) => {
      const chosenIndices = list(out.chosenIndices, "chosenIndices", false);
      let total = 0;
      for (const index of chosenIndices) {
        integer(index, 0, input.options.length - 1, "chosenIndices");
        const option = input.options[index];
        if (!option.canRepeat && chosenIndices.filter((other) => other === index).length > 1)
          throw invalid(`option ${index} cannot repeat`);
        total += option.weight;
      }
      integer(total, input.minTotal, input.maxTotal, "total weight of the choice");
      return { chosenIndices };
    },
  },
  revealCards: {
    forms: () => [{ type: "revealCardsAcknowledged" }],
    revealCardsAcknowledged: () => ({}),
  },
  diceRolled: {
    forms: () => [{ type: "diceRolledAcknowledged" }],
    diceRolledAcknowledged: () => ({}),
  },
  scry: {
    forms: (input) => [
      { type: "scryDecision", zoneCardIds: input.zones.map((zone) => [`<card ids for ${zone}>`]) },
    ],
    scryDecision: (out, input) => {
      const piles = list(out.zoneCardIds, "zoneCardIds", false);
      integer(piles.length, input.zones.length, input.zones.length, "number of piles");
      if (!piles.every(Array.isArray)) throw invalid("every pile must be a list");
      permutation(
        piles.flat(),
        input.cards.map((card) => card.id),
        "zoneCardIds",
      );
      return { zoneCardIds: piles };
    },
  },
  chooseColor: {
    forms: (input) => [
      { type: "colorDecision", chosenColors: { [`<color, ${input.amount} in total>`]: 1 } },
    ],
    colorDecision: (out, input) => {
      if (!isObject(out.chosenColors)) throw invalid("chosenColors must be an object");
      const entries = Object.entries(out.chosenColors);
      subset(Object.keys(out.chosenColors), input.validColors, "chosenColors");
      let total = 0;
      for (const [, count] of entries)
        total += integer(count, 1, input.repeatAllowed ? input.amount : 1, "color count");
      integer(total, input.amount, input.amount, "number of colors");
      return { chosenColors: out.chosenColors };
    },
  },
  chooseNumber: {
    forms: (input) => [
      { type: "numberDecision", chosenNumber: `<integer ${input.min} to ${input.max}>` },
    ],
    numberDecision: (out, input) => ({
      chosenNumber: integer(out.chosenNumber, input.min, input.max, "chosenNumber"),
    }),
  },
  chooseDamageAssignmentOrder: {
    forms: () => [
      { type: "damageAssignmentOrderDecision", orderedBlockerIds: ["<every blocker id>"] },
    ],
    damageAssignmentOrderDecision: (out, input) => ({
      orderedBlockerIds: permutation(out.orderedBlockerIds, input.blockerIds, "orderedBlockerIds"),
    }),
  },
  chooseCombatDamageAssignment: {
    forms: (input) => [
      {
        type: "combatDamageAssignmentDecision",
        assignments: [
          { assigneeId: "<blocker or defender id>", damage: `<${input.totalDamage} in total>` },
        ],
      },
    ],
    combatDamageAssignmentDecision: (out, input) => {
      const allowed = [...input.blockerIds, ...(input.defenderId ? [input.defenderId] : [])];
      const assignments = list(out.assignments, "assignments").map((entry) => ({
        assigneeId: subset([entry.assigneeId], allowed, "assigneeId")[0],
        damage: integer(entry.damage, 0, input.totalDamage, "damage"),
      }));
      unique(
        assignments.map((entry) => entry.assigneeId),
        "assigneeId",
      );
      const total = assignments.reduce((sum, entry) => sum + entry.damage, 0);
      integer(total, input.totalDamage, input.totalDamage, "total damage");
      return { assignments };
    },
  },
  chooseCards: {
    forms: (input) => [
      { type: "chooseCardsDecision", chosenCardIds: [`<${input.min} to ${input.max} card ids>`] },
    ],
    chooseCardsDecision: (out, input) => {
      const chosenCardIds = subset(
        out.chosenCardIds,
        input.cards.map((card) => card.id),
        "chosenCardIds",
      );
      const min = Math.min(input.min, input.cards.length);
      integer(chosenCardIds.length, min, input.max, "number of cards");
      return { chosenCardIds };
    },
  },
  reorder: {
    forms: () => [{ type: "reorderDecision", orderedIds: ["<every item id>"] }],
    reorderDecision: (out, input) => ({
      orderedIds: permutation(
        out.orderedIds,
        input.items.map((item) => item.id),
        "orderedIds",
      ),
    }),
  },
};

function boolean(value, label) {
  if (typeof value !== "boolean") throw invalid(`${label} must be true or false`);
  return value;
}

function list(value, label, objects = true) {
  if (!Array.isArray(value)) throw invalid(`${label} must be a list`);
  if (objects && !value.every(isObject)) throw invalid(`${label} must contain objects`);
  return value;
}

function unique(values, label) {
  if (new Set(values).size !== values.length) throw invalid(`duplicate ${label}`);
}

function action(out, input) {
  const actionId = out.actionId;
  if (!input.actions.some((offered) => offered.id === actionId))
    throw invalid(`action not offered: ${actionId}`);
  return { actionId };
}

function cancel(_out, input) {
  if (!input.cancellable) throw invalid("this prompt cannot be cancelled");
  return {};
}

export function promptAction(prompt, output, view, slot) {
  const rules = PROMPTS[prompt.input.type];
  if (!rules) throw invalid(`unsupported prompt type ${prompt.input.type}`);
  if (!isObject(output) || typeof output.type !== "string" || output.type === "forms")
    throw invalid("the answer must be an object with a type");
  const build = Object.hasOwn(rules, output.type) ? rules[output.type] : null;
  if (!build) throw invalid(`${output.type} does not answer ${prompt.input.type}`);
  return {
    type: prompt.input.type,
    output: { type: output.type, ...build(output, prompt.input, view, slot) },
  };
}

const FLAGS_ON_CARD = [
  "tapped",
  "isAttacking",
  "isFaceDown",
  "isTransformed",
  "isCopy",
  "phasedOut",
  "isPlotted",
  "isRingBearer",
  "isCrewed",
  "exerted",
  "isBestowed",
  "isSolved",
  "isSuspended",
  "isOnAdventure",
  "isPrototyped",
  "isMadnessExiled",
  "isWarpExiled",
];
const VALUES_ON_CARD = [
  "damage",
  "attachedTo",
  "attackTargetId",
  "attackingPlayerId",
  "effectiveManaCost",
  "commanderTax",
  "classLevel",
  "finalChapter",
  "unlockedDoors",
];

const named = (name, before, after) =>
  new RegExp(`${before}${name.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&")}${after}`, "iu");
const addresses = (line, name) => named(name, "(?:^|\\s)@", "(?![\\p{L}\\p{N}_])").test(line.text);

/** A line to this player in the one form which every helper takes, "@Name text", else null. */
function questionTo(line, name) {
  const called = named(name, "^", "\\s*[,:!?]").test(line.text);
  const closing = named(name, "(?:^|[\\s,])", "[\\s.!?]*$").test(line.text);
  if (!addresses(line, name) && !called && !closing) return null;
  const said = line.text.replace(named(name, "^@?", "(?![\\p{L}\\p{N}_])[\\s,:;.!?]*"), "");
  return { ...line, text: `@${name} ${said}`.slice(0, 1000) };
}

// Forge leaves the label empty for a keyword which is a whole sentence, such as "CARDNAME can't
// block.", and for one which exists only in its script language. Only the first is a rule to show.
const keywordNames = (card, keywords) =>
  (keywords ?? [])
    .map(
      (keyword) =>
        (card.keywordLabels?.[keyword] ?? keyword) ||
        (keyword.endsWith(".") ? keyword.replaceAll("CARDNAME", card.identity?.name) : ""),
    )
    .filter(Boolean);

function face(card) {
  const types = [...(card.supertypes ?? []), ...(card.types ?? [])].join(" ");
  const granted = new Set(card.grantedKeywords);
  const keywords = keywordNames(
    card,
    card.keywords?.filter((keyword) => !granted.has(keyword)),
  );
  const cost = card.manaCost && card.manaCost !== "no cost" ? card.manaCost : "";
  const color = card.color ?? "";
  return {
    name: card.identity?.name || (card.isFaceDown ? "Face-down card" : ""),
    ...(cost ? { cost } : {}),
    ...([..."WUBRG"].some((symbol) => color.includes(symbol) !== cost.includes(symbol))
      ? { color: color || "colorless" }
      : {}),
    types: card.subtypes?.length ? `${types} - ${card.subtypes.join(" ")}` : types,
    ...(keywords.length || card.types?.includes("Creature") ? { keywords } : {}),
    ...(card.abilityText !== undefined
      ? { text: card.abilityText || "no abilities", printedText: card.text }
      : card.text
        ? { text: card.text }
        : {}),
    ...(card.stationLevels?.length ? { stationLevels: card.stationLevels } : {}),
  };
}

/**
 * Lists each visible face once, with its types, keywords and rules text. The cards in the reply
 * refer to it by name, or by `face` where one name has several. `faces` belongs to the game, so
 * that a face keeps its label and its place in the list.
 */
class CardSheet {
  constructor(faces) {
    this.faces = faces;
    this.shown = new Set();
  }

  label(card) {
    const data = face(card);
    const key = JSON.stringify(data);
    let known = this.faces.get(key);
    if (!known) {
      const earlier = [...this.faces.values()].filter(({ data: { name } }) => name === data.name);
      const label = earlier.length ? `${data.name} #${earlier.length + 1}` : undefined;
      known = { data, label };
      this.faces.set(key, known);
    }
    this.shown.add(known);
    return known.label;
  }

  list() {
    return [...this.faces.values()]
      .filter((known) => this.shown.has(known))
      .map(({ data: { name, ...data }, label }) => ({
        name,
        ...(label ? { face: label } : {}),
        ...data,
      }));
  }
}

// Forge tells some cards apart by their number, "Mutavault (315)".
const withoutCardNumbers = (text) => text.replace(/ \(\d+\)/g, "");

const faceName = ({ name, face: label = name }) => label;

function compactCard(card, sheet) {
  const label = sheet.label(card);
  const result = {
    id: card.id,
    name: card.identity?.name || (card.isFaceDown ? "Face-down card" : ""),
    ...(label ? { face: label } : {}),
  };
  if (card.power != null && card.toughness != null) {
    result.pt = `${card.power}/${card.toughness}`;
    const base = `${card.basePower}/${card.baseToughness}`;
    if (card.basePower != null && base !== result.pt) result.basePt = base;
  }
  for (const key of FLAGS_ON_CARD) if (card[key]) result[key] = true;
  if (card.zone === "battlefield" && card.summoningSick && card.types?.includes("Creature"))
    result.summoningSick = "no attack or {T} ability yet, blocking is not affected";
  for (const key of VALUES_ON_CARD) if (card[key]) result[key] = card[key];
  for (const key of ["attachmentIds", "mergedCardIds"])
    if (card[key]?.length) result[key] = card[key];
  if (Object.keys(card.counters ?? {}).length) result.counters = card.counters;
  const granted = keywordNames(card, card.grantedKeywords);
  if (granted.length) result.grantedKeywords = granted;
  if (card.choices?.length) result.choices = card.choices;
  if (card.pendingEffects?.length)
    result.pendingEffects = card.pendingEffects.map(withoutCardNumbers);
  if (card.identity?.isToken) result.token = true;
  if (card.commanderTax != null) result.commander = true;
  if (card.ownerId !== card.controllerId) {
    result.ownerId = card.ownerId;
    result.controllerId = card.controllerId;
  }
  return result;
}

/** Cards that differ in nothing but their id share one entry, which lists all their `ids`. */
function grouped(cards) {
  const groups = new Map();
  for (const { id, ...state } of cards) {
    const key = JSON.stringify(state);
    if (!groups.has(key)) groups.set(key, { ids: [], state });
    groups.get(key).ids.push(id);
  }
  return [...groups.values()].map(({ ids, state }) =>
    ids.length > 1 ? { ids, ...state } : { id: ids[0], ...state },
  );
}

/** Only its controller may look at a face-down card. */
const conceals = (card, slot) => Boolean(card?.isFaceDown) && card.controllerId !== slot;

function concealed(card) {
  const result = {
    id: card.id,
    name: "Face-down card",
    isFaceDown: true,
    ...(card.types?.length ? { types: card.types.join(" ") } : {}),
    ...(card.power != null && card.toughness != null
      ? { pt: `${card.power}/${card.toughness}` }
      : {}),
  };
  for (const key of ["tapped", "isAttacking", "phasedOut"]) if (card[key]) result[key] = true;
  for (const key of [
    "damage",
    "attachedTo",
    "attackTargetId",
    "attackingPlayerId",
    "ownerId",
    "controllerId",
  ])
    if (card[key]) result[key] = card[key];
  if (Object.keys(card.counters ?? {}).length) result.counters = card.counters;
  return result;
}

function faceDownIds(view, slot, prompt) {
  const ids = new Set();
  const hidden = new Set();
  const shown = new Set();
  const add = (card) => {
    if (!card?.id) return;
    if (conceals(card, slot)) ids.add(card.id);
    else (card.visibility === "hidden" ? hidden : shown).add(card.id);
  };
  for (const zone of view?.zones ?? []) zone.cards.forEach(add);
  add(prompt?.sourceCard);
  prompt?.input.cards?.forEach(add);
  prompt?.input.items?.forEach(({ card }) => add(card));
  for (const { sourceCard: source } of view?.stack ?? [])
    if (conceals(source, slot) || source?.visibility === "hidden") add(source);
  // A search shows this seat a card that its zone still lists as hidden.
  for (const id of hidden) if (!shown.has(id)) ids.add(id);
  return ids;
}

/** Forge redacts hidden cards itself. If a name still arrives, no free text may pass it on. */
function withoutConcealedNames(view, slot, prompt, concealedIds) {
  const secret = new Set();
  const known = new Set();
  const sort = (card) => {
    const name = card?.identity?.name;
    if (name) (isConcealed(card, concealedIds, slot) ? secret : known).add(name);
  };
  for (const zone of view?.zones ?? []) zone.cards.forEach(sort);
  sort(prompt?.sourceCard);
  prompt?.input.cards?.forEach(sort);
  prompt?.input.items?.forEach(({ card }) => sort(card));
  const concealedNames = [...secret]
    .flatMap((name) => [name, ...name.split(" // ")])
    .filter((name) => !known.has(name));
  // "Murder of Crows" stays whole although a concealed Murder is on the table.
  const longer = [...known].filter((name) => concealedNames.some((part) => name.includes(part)));
  const names = [...concealedNames, ...longer]
    .sort((a, b) => b.length - a.length)
    .map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (!concealedNames.length) return (value) => value;
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])(?:${names.join("|")})(?![\\p{L}\\p{N}])`, "gu");
  const clean = (value, key = "") => {
    if (typeof value === "string")
      return /^(id|type|kind)$|Ids?$/.test(key)
        ? value
        : value.replace(pattern, (name) => (known.has(name) ? name : "a hidden card"));
    if (Array.isArray(value)) return value.map((entry) => clean(entry, key));
    if (!isObject(value)) return value;
    return Object.fromEntries(Object.entries(value).map(([k, entry]) => [k, clean(entry, k)]));
  };
  return clean;
}

const isConcealed = (card, ids, slot) => conceals(card, slot) || ids.has(card?.id);

function stackSourceHidden(item, faceDown, slot) {
  const source = item.sourceCard;
  return (
    item.isCasting ||
    faceDown.has(item.sourceId) ||
    (source
      ? isConcealed(source, faceDown, slot) ||
        source.visibility === "hidden" ||
        ["hand", "library", "sideboard"].includes(source.zone)
      : !item.identity)
  );
}

function visibleCards(view, prompt, ownSeat) {
  const cards = new Map();
  const walk = (value) => {
    if (Array.isArray(value)) return value.forEach(walk);
    if (!isObject(value) || value.visibility === "hidden" || (ownSeat && conceals(value, ownSeat)))
      return;
    if (value.identity && value.id && !cards.has(value.id)) cards.set(value.id, value);
    Object.values(value).forEach(walk);
  };
  walk(
    ownSeat
      ? view?.zones.filter((zone) => zone.ownerId === ownSeat || PUBLIC_ZONES.has(zone.zone))
      : view?.zones,
  );
  walk(view?.stack?.filter((item) => !ownSeat || !item.isCasting).map((item) => item.sourceCard));
  walk(prompt?.input);
  walk(prompt?.sourceCard);
  return cards;
}

const playerState = (player) => ({
  id: player.id,
  name: player.name,
  status: player.status,
  life: player.life,
  landsPlayed: `${player.landsPlayedThisTurn}/${player.unlimitedLandPlays ? "any" : player.maxLandPlaysPerTurn}`,
  ...(player.unlimitedHandSize
    ? { maxHandSize: "none" }
    : player.maxHandSize != null && player.maxHandSize !== 7
      ? { maxHandSize: player.maxHandSize }
      : {}),
  ...(player.playerKeywords?.length ? { keywords: player.playerKeywords } : {}),
  ...(Object.keys(player.counters ?? {}).length ? { counters: player.counters } : {}),
  ...(Object.values(player.manaPool ?? {}).some(Boolean) ? { manaPool: player.manaPool } : {}),
  ...(Object.keys(player.commanderDamage ?? {}).length
    ? { commanderDamage: player.commanderDamage }
    : {}),
  ...(player.teamNumber != null ? { teamNumber: player.teamNumber } : {}),
  ...Object.fromEntries(
    [
      "cardsDrawnThisTurn",
      "damagePrevention",
      "isExtraTurn",
      "extraTurnCount",
      "controlledBy",
      "hasCityBlessing",
      "ringLevel",
      "speed",
      "hasEnduringStory",
      "dungeonState",
      "activeSchemeNames",
    ]
      .filter((key) => player[key])
      .map((key) => [key, player[key]]),
  ),
});

export function compactView(
  view,
  slot,
  publicOnly = false,
  faceDown = publicOnly && faceDownIds(view, slot),
  sheet = new CardSheet(new Map()),
) {
  const zonesOf = (id) => {
    const zones = {};
    for (const zone of view.zones.filter((entry) => entry.ownerId === id)) {
      const cards = zone.cards.filter(
        (card) =>
          card.visibility === "visible" &&
          (!publicOnly ||
            (PUBLIC_ZONES.has(zone.zone) &&
              (!isConcealed(card, faceDown, slot) || zone.zone === "battlefield"))),
      );
      const shown = grouped(
        cards.map((card) =>
          publicOnly && isConcealed(card, faceDown, slot)
            ? concealed(card)
            : compactCard(card, sheet),
        ),
      );
      if (zone.zone === "hand" || zone.zone === "library") {
        zones[`${zone.zone}Count`] = zone.count;
        if (shown.length) zones[zone.zone] = shown;
      } else if (zone.count) {
        zones[zone.zone] = shown;
        if (cards.length !== zone.count) zones[`${zone.zone}Count`] = zone.count;
      }
    }
    return zones;
  };
  return {
    turn: view.turn,
    step: view.step,
    activePlayerId: view.activePlayerId,
    priorityPlayerId: view.priorityPlayerId,
    ...(view.monarchId ? { monarchId: view.monarchId } : {}),
    ...(view.initiativeHolderId ? { initiativeHolderId: view.initiativeHolderId } : {}),
    ...(view.dayTime && view.dayTime !== "neither" ? { dayTime: view.dayTime } : {}),
    ...(view.activePlaneNames?.length ? { activePlaneNames: view.activePlaneNames } : {}),
    ...(view.combatAssignments?.length ? { blocks: view.combatAssignments } : {}),
    stack: view.stack.map((item) => {
      const source = item.sourceCard;
      const hidden = publicOnly && stackSourceHidden(item, faceDown, slot);
      // Forge writes the targets into this text, so it could name a concealed one.
      const guarded = publicOnly && item.targets?.some(({ id }) => faceDown.has(id));
      const label = !hidden && source?.identity?.name ? sheet.label(source) : undefined;
      return {
        id: item.id,
        controllerId: item.controllerId,
        ...(!hidden
          ? {
              name: item.identity?.name ?? source?.identity?.name,
              ...(label ? { face: label } : {}),
              ...(item.sourceId ? { sourceId: item.sourceId } : {}),
              text: guarded ? source?.text : item.text,
              targets: guarded
                ? item.targets.map(({ kind, id, intent }) => ({ kind, id, intent }))
                : item.targets,
            }
          : {}),
        ...(item.isCasting ? { isCasting: true } : {}),
      };
    }),
    players: view.players.map((player) => ({
      ...playerState(player),
      ...(player.id === slot ? { you: true } : {}),
      ...zonesOf(player.id),
    })),
  };
}

const cardStates = (entries = []) =>
  new Map(entries.flatMap(({ id, ids = [id], ...state }) => ids.map((one) => [one, state])));

function cardChanges(before, now) {
  const [old, present] = [cardStates(before), cardStates(now)];
  const changed = [...present]
    .filter(([id, state]) => JSON.stringify(old.get(id)) !== JSON.stringify(state))
    .map(([id, state]) => ({ id, ...state }));
  const removed = [...old.keys()].filter((id) => !present.has(id));
  return {
    ...(changed.length ? { changed: grouped(changed) } : {}),
    ...(removed.length ? { removed } : {}),
  };
}

const listsCards = (value) =>
  Array.isArray(value) && value.every((entry) => isObject(entry) && (entry.id || entry.ids));

const idsOf = (entries = []) => entries.flatMap(({ id, ids = [id] }) => ids);

/** Whether a reader who drops `removed` and puts the new cards last has the cards in their order. */
function keepsOrder(before, now) {
  const [old, present] = [idsOf(before), idsOf(now)];
  const expected = [
    ...old.filter((id) => present.includes(id)),
    ...present.filter((id) => !old.includes(id)),
  ];
  return expected.join() === present.join();
}

/** What differs between two results of compactView. Zones change card by card, the rest as a whole. */
export function viewChanges(before, now) {
  const result = {};
  const ended = [];
  for (const key of new Set([...Object.keys(before), ...Object.keys(now)])) {
    const [old, value] = [before[key], now[key]];
    if (JSON.stringify(old) === JSON.stringify(value)) continue;
    if (key === "players")
      result.players = value
        .map((player) => ({
          id: player.id,
          ...viewChanges(old.find(({ id }) => id === player.id) ?? {}, player),
        }))
        .filter((player) => Object.keys(player).length > 1);
    else if (key === "graveyard" && !keepsOrder(old, value)) result[key] = value;
    else if (key !== "stack" && listsCards(old ?? []) && listsCards(value ?? [])) {
      const changes = cardChanges(old, value);
      if (Object.keys(changes).length) result[key] = changes;
    } else if (value === undefined) ended.push(key);
    else result[key] = value;
  }
  return { ...result, ...(ended.length ? { ended } : {}) };
}

/** The public game log after entry `since`, oldest first, cut to its newest `limit` entries. */
export function gameLog(view, since = 0, limit = Infinity) {
  const entries = [];
  for (const { turn, entries: lines } of view?.chronicle ?? [])
    for (const { id, cards, ...entry } of lines)
      if (Number(id) > since)
        entries.push({
          id: Number(id),
          turn,
          ...entry,
          ...(cards
            ? { cards: cards.map((card) => ({ id: card.id, name: card.identity.name })) }
            : {}),
        });
  const omitted = Math.max(0, entries.length - limit);
  return { ...(omitted ? { omitted } : {}), entries: entries.slice(omitted) };
}

const TALK_ZONES = new Set(["battlefield", "command", "graveyard"]);
const TALK_LOG_LIMIT = 20;
const TALK_CARDS_LIMIT = 80;
// The native helper refuses a longer battlefield, however small it is.
const TALK_BATTLEFIELD_LIMIT = 200;
const TALK_KEPT_LOG = 8;
const TALK_KEPT_MESSAGES = 2;
const MAX_TALK_BYTES = 11_000;
const oneLine = (text) => text.replace(/\p{Cc}+/gu, " ");
// The log calls "Mabel, Heir to Cragflame" just "Mabel".
export const shortName = (name) => name.split(/,| \/\/ /)[0].toLowerCase();

const MAX_DECISIONS = 80;
const TALK_DECISIONS_LIMIT = 8;
const TALK_KEPT_DECISIONS = 3;
const REASON_LIMIT = 200;
// A reason with one of these words speaks of what only this seat knows or plans.
const PRIVATE_WORDS =
  /(?<!\p{L})(?:hands?|librar(?:y|ies)|decks?|hold(?:ing)?|bluff(?:ing)?|tricks?|counterspells?|secret(?:ly)?|(?:keep|leave|save)[^.]*mana|open mana|mana (?:up|open))(?!\p{L})/iu;

/** The stated reason if everybody may read it, otherwise none. */
function publicReason(reason, view, names, played) {
  const text = typeof reason === "string" ? oneLine(reason).trim() : "";
  if (!text || [...text].length > REASON_LIMIT || PRIVATE_WORDS.test(text)) return {};
  const open = [...names.values(), played].filter(Boolean);
  const said = text.toLowerCase();
  // "revelation" alone also names Shamanic Revelation.
  const wordsOf = (value) => value.toLowerCase().match(/\p{L}[\p{L}'’-]{3,}/gu) ?? [];
  const openWords = new Set(open.flatMap(wordsOf));
  const spoken = new Set(wordsOf(text).filter((word) => !openWords.has(word)));
  const leaks = view.zones.some(({ cards }) =>
    cards.some(({ identity }) => {
      const name = identity?.name;
      if (!name || open.includes(name)) return false;
      return said.includes(shortName(name)) || wordsOf(name).some((word) => spoken.has(word));
    }),
  );
  return leaks ? {} : { reason: text };
}

/**
 * What a decision of this seat shows everybody: the choice, what else was open in public zones, and
 * the reason given with the same answer. Choices about hidden cards have no record.
 */
function publicDecision({ view, slot, prompt: { promptId, input } }, { answer, reason }) {
  const concealedIds = faceDownIds(view, null);
  const names = new Map();
  const command = new Set();
  for (const { zone, cards } of view.zones)
    for (const card of cards)
      if (
        PUBLIC_ZONES.has(zone) &&
        card.visibility === "visible" &&
        !isConcealed(card, concealedIds, null)
      ) {
        names.set(card.id, card.identity.name);
        if (zone === "command") command.add(card.id);
      }
  const nameOf = (cardId) => names.get(cardId) ?? "a face-down card";
  const list = (ids, between = ", ") => {
    const counts = new Map();
    for (const name of [...new Set(ids)].map(nameOf)) counts.set(name, (counts.get(name) ?? 0) + 1);
    return [...counts]
      .map(([name, count]) => (count > 1 ? `${count} ${name}` : name))
      .join(between);
  };
  const record = (did, instead, about, played, card) => ({
    promptId,
    log: gameLog(view).entries.at(-1)?.id ?? 0,
    about: about.map(shortName),
    ...(card ? { card, slot } : {}),
    shown: {
      turn: view.turn,
      step: view.step,
      ...(view.activePlayerId === slot ? { ownTurn: true } : {}),
      did,
      ...(input.type === "chooseAction" ? { mana: openMana(input.actions).total } : {}),
      ...(instead.length ? { instead } : {}),
      ...publicReason(reason, view, names, played),
    },
  });
  if (input.type === "chooseAction") {
    const real = input.actions.filter(
      ({ type, isManaAbility }) => type !== "undoMana" && !isManaAbility,
    );
    const chosen = input.actions.find((action) => action.id === answer.actionId);
    if (chosen && (!real.includes(chosen) || chosen.mode?.type === "foretellExile")) return null;
    const card =
      chosen &&
      view.zones.flatMap(({ cards }) => cards).find((entry) => entry.id === chosen.cardId);
    const played = card?.identity?.name;
    if (chosen && (!played || card.isFaceDown)) return null;
    const label = ({ label: text, description, cost, cardId }, name = nameOf(cardId)) =>
      oneLine(text ? `${text}${cost ? ` for ${cost}` : ""}` : `${name}: ${description}`)
        .replaceAll("CARDNAME", name)
        .slice(0, 160);
    const others = real
      .filter((action) => action !== chosen && names.has(action.cardId))
      .sort((a, b) => command.has(b.cardId) - command.has(a.cardId));
    if (!chosen && !others.length) return null;
    return record(
      chosen ? label(chosen, played) : "passed",
      [...new Set(others.map((action) => label(action)))].slice(0, 4),
      [...(played ? [played] : []), ...others.map(({ cardId }) => nameOf(cardId))],
      played,
      chosen?.cardId,
    );
  }
  const { assignments = [] } = answer;
  if (input.type === "chooseAttackers") {
    const able = input.attackers.filter(({ validTargetIds }) => validTargetIds.length);
    if (!able.length) return null;
    const targets = [...new Set(assignments.map(({ targetId }) => targetId))];
    const did = targets.map((target) => {
      const with_ = assignments.filter(({ targetId }) => targetId === target);
      const name = view.players.find((player) => player.id === target)?.name ?? nameOf(target);
      return `attacked ${name} with ${list(with_.map(({ attackerId }) => attackerId))}`;
    });
    const stayed = able
      .map(({ attackerId }) => attackerId)
      .filter((attacker) => !assignments.some(({ attackerId }) => attackerId === attacker));
    return record(
      did.join("; ") || "did not attack",
      stayed.length ? [`attack also with ${list(stayed)}`] : [],
      able.map(({ attackerId }) => nameOf(attackerId)),
    );
  }
  if (input.type === "chooseBlockers") {
    const able = input.attackers.filter(({ validBlockerIds }) => validBlockerIds.length);
    if (!able.length) return null;
    const did = able.map(({ attackerId }) => {
      const blockers = assignments.filter((pair) => pair.attackerId === attackerId);
      return blockers.length
        ? `blocked ${nameOf(attackerId)} with ${list(blockers.map(({ blockerId }) => blockerId))}`
        : `did not block ${nameOf(attackerId)}`;
    });
    const stayed = able
      .flatMap(({ validBlockerIds }) => validBlockerIds)
      .filter((blocker) => !assignments.some(({ blockerId }) => blockerId === blocker));
    return record(
      did.join("; "),
      stayed.length ? [`block with ${list(stayed, " or ")}`] : [],
      able
        .flatMap(({ attackerId, validBlockerIds }) => [attackerId, ...validBlockerIds])
        .map(nameOf),
    );
  }
  return null;
}

const PLAYED = new Set(["cast", "land", "activate"]);

/** Adds what the public log says after the decision. A play counts only once the log shows it. */
function settleDecision({ log, card, slot, shown }, view, until = Infinity) {
  const lines = gameLog(view, log).entries.filter(({ id }) => id <= until);
  const isPlay = ({ kind, playerId, cards }) =>
    PLAYED.has(kind) && playerId === slot && cards?.some(({ id }) => id === card);
  if (card && !lines.some(isPlay)) return false;
  const result = lines
    .slice(0, 4)
    .map(({ text }) => withoutCardNumbers(oneLine(text)).slice(0, 120));
  if (result.length) shown.result = result;
  return true;
}

function noteDecision(game, decision) {
  if (!decision) return;
  const decisions = (game.decisions ??= []);
  const last = decisions.at(-1);
  const now = gameLog(game.view).entries.at(-1)?.id ?? 0;
  if (last && !last.settled) {
    last.settled = true;
    if (last.sent.outcome !== "accepted" || !settleDecision(last, game.view, now)) decisions.pop();
  }
  const { shown } = decisions.at(-1) ?? {};
  const { turn, did, instead } = decision.shown;
  const again = did === "passed" && shown?.did === did && shown.turn === turn;
  if (again && JSON.stringify(shown.instead) === JSON.stringify(instead)) return;
  decisions.push(decision);
  if (decisions.length > MAX_DECISIONS) decisions.shift();
}

/** Her confirmed decisions, those the question is about first, then the newest. */
function talkDecisions({ decisions = [], view }, line) {
  const asked = (line?.text ?? "").toLowerCase();
  const turns = [...asked.matchAll(/(?:zug|runde|turn)\s*(\d+)|(\d+)\.\s*(?:zug|runde)/g)].map(
    ([, after, before]) => Number(after ?? before),
  );
  const weight = ({ about, shown }) =>
    2 * turns.includes(shown.turn) + about.some((name) => asked.includes(name));
  return decisions
    .filter(
      (decision) =>
        decision.sent.outcome === "accepted" &&
        (decision.settled || settleDecision(decision, view)),
    )
    .reverse()
    .sort((a, b) => weight(b) - weight(a))
    .slice(0, TALK_DECISIONS_LIMIT);
}

/**
 * What everybody at the table can see: the latest events, each battlefield, and the rules of the
 * cards involved. No seat owns this view, so its hand and its own face-down cards are not in it.
 * When it gets too large it loses, in this order: rules of lands and of cards in graveyards, single
 * lands (counted together), rules of other permanents, older events and messages, rules of cards
 * which the events name, and single permanents, the least important first. What the question names
 * goes last. Each group keeps its number and says if it is tapped or attacking.
 */
function publicTable(view, info, slot, recorded = []) {
  const sheet = new CardSheet(new Map());
  const zones = view.zones.filter(({ zone }) => TALK_ZONES.has(zone));
  const board = compactView({ ...view, zones }, null, true, faceDownIds(view, null), sheet);
  const log = gameLog(view, 0, TALK_LOG_LIMIT).entries.map(({ turn, step, text }) => ({
    turn,
    ...(step ? { step } : {}),
    text: withoutCardNumbers(oneLine(text)),
  }));
  const players = info.players.map((player, index) => {
    const { id } = view.players[index];
    const permanents = new Map();
    for (const { ids = [0], ...card } of board.players[index].battlefield ?? []) {
      const shown = {
        name: card.name,
        ...(/^-?\d+\/-?\d+$/.test(card.pt) ? { pt: card.pt } : {}),
        ...(card.tapped ? { tapped: true } : {}),
        ...(card.isAttacking ? { attacking: true } : {}),
        ...(card.counters ? { counters: card.counters } : {}),
      };
      const key = JSON.stringify(shown);
      const count = (permanents.get(key)?.count ?? (permanents.has(key) ? 1 : 0)) + ids.length;
      permanents.set(key, { ...shown, ...(count > 1 ? { count } : {}) });
    }
    const hand = view.zones.find(({ zone, ownerId }) => zone === "hand" && ownerId === id);
    const command = (board.players[index].command ?? []).map(({ name, commanderTax: tax }) => ({
      name,
      ...(tax ? { tax } : {}),
    }));
    return {
      ...player,
      ...(id === slot ? { you: true } : player.name === info.line?.from ? { asks: true } : {}),
      hand: hand?.count ?? 0,
      ...(command.length ? { command } : {}),
      battlefield: [...permanents.values()],
    };
  });
  const asked = (info.line?.text ?? "").toLowerCase();
  const events = log.map(({ text }) => text.toLowerCase()).join("\n");
  const permanents = new Set(
    players.flatMap(({ battlefield }) => battlefield.map(({ name }) => name)),
  );
  const types = new Map(sheet.list().map((card) => [card.name, card.types]));
  const is = (type, { name, pt }) =>
    types.has(name) ? types.get(name).split(" - ")[0].includes(type) : type === "Creature" && !!pt;
  const rank = (card) => {
    if (asked.includes(shortName(card.name))) return 4;
    if (events.includes(shortName(card.name))) return 3;
    return !permanents.has(card.name) ? 0 : is("Land", card) ? 1 : 2;
  };
  const cards = sheet
    .list()
    .filter(({ name, text }) => name && text)
    .map(({ name, cost, types, keywords, text }) => ({
      name,
      ...(cost ? { cost } : {}),
      types,
      ...(keywords?.length ? { keywords } : {}),
      text: oneLine(text),
    }))
    .sort((a, b) => rank(b) - rank(a))
    .slice(0, TALK_CARDS_LIMIT);
  const decisions = [...recorded];
  const table = {
    ...info,
    players,
    cards,
    log,
    messages: [...info.messages],
    get decisions() {
      return [...decisions].sort((a, b) => a.promptId - b.promptId).map(({ shown }) => shown);
    },
  };
  const full = () => Buffer.byteLength(JSON.stringify(table)) > MAX_TALK_BYTES;
  const dropRules = (upTo) => {
    while (cards.length && rank(cards.at(-1)) <= upTo && full()) cards.pop();
  };
  const dropOldest = (entries, least) => {
    while (entries.length > least && full()) entries.shift();
  };
  const dropDecisions = (least) => {
    while (decisions.length > least && full()) decisions.pop();
  };
  const isLand = (card) => is("Land", card) && !card.pt;
  const weight = (card) => [
    rank(card) === 4,
    card.attacking ?? false,
    rank(card) === 3,
    Boolean(card.counters),
    Number(card.pt?.split("/")[0] ?? 2),
  ];
  const lighter = (a, b) => {
    const [left, right] = [weight(a), weight(b)];
    const at = left.findIndex((value, index) => value !== right[index]);
    return at < 0 ? 0 : left[at] - right[at];
  };
  const countTogether = (chosen) => {
    const singles = players
      .flatMap(({ battlefield }) => battlefield.map((card) => ({ battlefield, card })))
      .filter(({ card }) => chosen(card))
      .sort((a, b) => lighter(a.card, b.card));
    for (const { battlefield, card } of singles) {
      if (battlefield.length <= TALK_BATTLEFIELD_LIMIT && !full()) continue;
      battlefield.splice(battlefield.indexOf(card), 1);
      const { tapped, attacking, count = 1 } = card;
      const kind = isLand(card) ? "lands" : is("Creature", card) ? "creatures" : "permanents";
      const name = `other ${kind}`;
      const group = battlefield.find(
        (entry) => entry.name === name && entry.tapped === tapped && entry.attacking === attacking,
      );
      if (group) group.count = (group.count ?? 1) + count;
      else
        battlefield.push({
          name,
          ...(tapped ? { tapped } : {}),
          ...(attacking ? { attacking } : {}),
          ...(count > 1 ? { count } : {}),
        });
    }
  };
  dropRules(1);
  countTogether((card) => isLand(card) && rank(card) < 4);
  dropDecisions(TALK_KEPT_DECISIONS);
  dropRules(2);
  dropOldest(log, TALK_KEPT_LOG);
  dropOldest(table.messages, TALK_KEPT_MESSAGES);
  dropRules(3);
  countTogether((card) => !card.name.startsWith("other "));
  dropRules(4);
  dropDecisions(0);
  dropOldest(table.messages, 0);
  dropOldest(log, 0);
  return table;
}

function canonicalJson(value) {
  return JSON.stringify(value, (_key, item) =>
    isObject(item)
      ? Object.fromEntries(
          Object.keys(item)
            .sort()
            .map((key) => [key, item[key]]),
        )
      : item,
  );
}

function tableLog(game) {
  return {
    game: game.id,
    seat: game.slot,
    over: game.over,
    messages: game.tableLog ?? [],
    truncated: Boolean(game.chatTruncated),
  };
}

function journalPage(game, cursor = null, limit = 20) {
  integer(limit, 1, JOURNAL_LIMIT, "limit");
  const parsed = typeof cursor === "string" && /^(\d+):(\d+):([a-f0-9]{64})$/.exec(cursor);
  if (
    cursor !== null &&
    (!parsed ||
      !Number.isSafeInteger(Number(parsed[1])) ||
      !Number.isSafeInteger(Number(parsed[2])) ||
      Number(parsed[1]) < 1)
  )
    throw new SeatError("invalidCursor", "Use a cursor returned by context");
  const entries = [];
  const gaps = [];
  if (!game.view) return { ready: false, entries, cursor, hasMore: false, gaps };

  const rows = new Map();
  for (const { entries: lines, ...turn } of game.view.chronicle ?? [])
    for (const entry of lines) {
      const id = Number(entry.id);
      if (!Number.isSafeInteger(id) || id < 1)
        throw new SeatError("invalidJournal", "The Chronicle contains an invalid entry id");
      const record = { turn, entry };
      if (rows.has(id) && canonicalJson(rows.get(id)) !== canonicalJson(record))
        throw new SeatError("invalidJournal", "The Chronicle contains conflicting entries");
      rows.set(id, record);
    }
  const ids = [...rows.keys()].sort((a, b) => a - b);
  const hashPrefix = () => createHash("sha256").update(JSON.stringify([game.id, game.slot]));
  const append = (hash, row) => hash.update(row).update("\n");
  const encode = (id) => canonicalJson(rows.get(id));
  const oldest = ids[0] ?? null;
  const head = ids.at(-1) ?? null;
  let hash = hashPrefix();
  let at = 0;
  let offset = 0;
  let reset;
  if (parsed) {
    const position = Number(parsed[1]);
    const anchor = ids.indexOf(position);
    offset = Number(parsed[2]);
    for (; at <= anchor; at++) append(hash, encode(ids[at]));
    const size = anchor >= 0 && offset ? Buffer.byteLength(encode(position)) : 0;
    if (
      anchor < 0 ||
      hash.copy().digest("hex") !== parsed[3] ||
      (offset && (size <= JOURNAL_BYTES || offset >= size || offset % JOURNAL_FRAGMENT_BYTES))
    ) {
      reset = oldest !== null && position < oldest ? "retention" : "historyChanged";
      hash = hashPrefix();
      cursor = null;
      at = offset = 0;
    } else if (offset) at = anchor;
  }

  let previous = at ? ids[at - 1] : 0;
  let bytes = 0;
  let fragment;
  for (; at < ids.length && entries.length < limit; at++) {
    const id = ids[at];
    const encoded = encode(id);
    const size = Buffer.byteLength(encoded);
    if (entries.length && bytes + size + 1 > JOURNAL_BYTES) break;
    if (!offset && id > previous + 1) gaps.push({ from: previous + 1, to: id - 1 });
    if (!offset) append(hash, encoded);
    const digest = hash.copy().digest("hex");
    if (size > JOURNAL_BYTES) {
      const end = Math.min(offset + JOURNAL_FRAGMENT_BYTES, size);
      fragment = {
        id,
        offset,
        totalBytes: size,
        base64: Buffer.from(encoded).subarray(offset, end).toString("base64"),
      };
      cursor = `${id}:${end === size ? 0 : end}:${digest}`;
      if (end === size) at++;
      break;
    }
    entries.push(rows.get(id));
    cursor = `${id}:0:${digest}`;
    previous = id;
    bytes += size + 1;
  }
  return {
    ready: true,
    entries,
    oldest,
    head,
    gaps,
    cursor,
    hasMore: at < ids.length,
    ...(fragment ? { fragment } : {}),
    ...(reset ? { reset } : {}),
  };
}

/** The board state only. Whether a creature may block a given attacker is for Forge to say. */
function untappedCreatures(view, { id, kind }, show) {
  const battlefield = view.zones.filter((zone) => zone.zone === "battlefield");
  // Forge lists the cards below a mutated creature as well.
  const merged = new Set(
    battlefield.flatMap(({ cards }) => cards.flatMap((card) => card.mergedCardIds ?? [])),
  );
  const creatures = (owner) =>
    (battlefield.find((zone) => zone.ownerId === owner)?.cards ?? [])
      .filter((card) => card.types?.includes("Creature") && !card.tapped && !card.phasedOut)
      .filter((card) => !merged.has(card.id))
      .map((card) => {
        const { id: cardId, name, face: label, pt, grantedKeywords = [] } = show(card);
        const keywords = [
          ...(conceals(card) ? [] : (face(card).keywords ?? [])),
          ...grantedKeywords,
        ];
        return {
          id: cardId,
          name,
          ...(label ? { face: label } : {}),
          pt,
          ...(keywords.length ? { keywords } : {}),
        };
      });
  if (kind === "player") return { untappedCreatures: grouped(creatures(id)) };
  const card = view.zones.flatMap((zone) => zone.cards).find((entry) => entry.id === id);
  // Forge does not send who protects a battle.
  return card && !card.types?.includes("Battle") ? { defendingPlayerId: card.controllerId } : {};
}

/** What the untapped sources can still give: together, and how many of them can give each color. */
function openMana(actions) {
  const sources = new Map();
  let unknown = false;
  for (const { type, isManaAbility, cardId, cost, producedMana } of actions) {
    if (type !== "activateAbility" || !isManaAbility || cost !== "{T}") continue;
    const source = sources.get(cardId) ?? { most: 1, colors: new Set() };
    sources.set(cardId, source);
    // Forge leaves it out when one tap gives several mana in any combination.
    if (!producedMana?.length) {
      unknown = true;
      continue;
    }
    const amount = producedMana.reduce((sum, mana) => sum + mana.amount, 0);
    source.most = Math.max(source.most, amount);
    for (const { color } of producedMana) source.colors.add(color);
  }
  const result = { total: 0, ...(unknown ? { atLeast: true } : {}) };
  for (const { most, colors } of sources.values()) {
    result.total += most;
    for (const color of colors) result[color] = (result[color] ?? 0) + 1;
  }
  return result;
}

// Compare public combat numbers. Never change Forge's assignments or a submitted answer.
function combatFacts(view, slot, input) {
  const me = view.players.find((p) => p.id === slot);
  if (!me) return;
  const board = view.zones.filter((zone) => zone.zone === "battlefield").flatMap((zone) => zone.cards)
    .filter((c) => c.visibility === "visible" && !c.isFaceDown && !c.phasedOut);
  const byId = new Map(board.map((c) => [c.id, c]));
  const rules = (c) => [...keywordNames(c, c.keywords), ...keywordNames(c, c.grantedKeywords),
    c.abilityText ?? c.text ?? ""].join(" ");
  const damage = (c) => me.commanderDamage?.[c.id] ?? 0;
  if (input.type === "chooseBlockers" && input.attackers.length > 1) {
    const attackers = input.attackers.map((option) => {
      const card = byId.get(option.attackerId);
      const power = card?.power;
      return {
        id: option.attackerId,
        power: power != null && Number.isFinite(Number(power)) ? Math.max(0, Number(power)) : null,
        legalBlockerCount: Array.isArray(option.validBlockerIds) ? new Set(option.validBlockerIds).size : null,
        minBlockers: option.minBlockers ?? 1,
        ...(card ? { commanderDamageTaken: damage(card) } : {}),
      };
    });
    const sumPower = (options) => options.every((a) => a.power !== null)
      ? options.reduce((sum, a) => sum + a.power, 0) : null;
    const impossible = attackers.filter((a) => a.legalBlockerCount !== null && a.legalBlockerCount < a.minBlockers);
    return {
      blockingOverview: {
        attackers,
        defenderLife: me.life,
        attackerCount: attackers.length,
        availableBlockerCount: Array.isArray(input.availableBlockerIds) ? new Set(input.availableBlockerIds).size : null,
        totalCurrentPower: sumPower(attackers),
        noLegalBlockAtCurrentMinimum: impossible.map((a) => a.id),
        currentPowerWithoutLegalBlock: sumPower(impossible),
        qualification: "Current visible power only, not predicted damage. Forge's offered block assignments remain authoritative. Combat abilities, damage replacement, prevention, triggers and changes before damage are not simulated.",
      },
    };
  }
  if (input.type === "chooseBlockers" && input.attackers.length === 1) {
    const [option] = input.attackers;
    const threat = byId.get(option.attackerId);
    if (!threat || option.minBlockers !== 1 || !Array.isArray(option.validBlockerIds) ||
        option.validBlockerIds.length < 2 ||
        Math.min(option.maxBlockers ?? Infinity, input.maxTotalBlockers ?? Infinity) < option.validBlockerIds.length ||
        (threat.attackTargetId && threat.attackTargetId !== slot)) return;
    const blockers = option.validBlockerIds.map((id) => byId.get(id));
    if (blockers.some((c) => !c || c.power == null || !Number.isFinite(Number(c.power)))) return;
    const power = blockers.reduce((n, c) => n + Math.max(0, Number(c.power)), 0);
    const needed = Number(threat.toughness) - (threat.damage ?? 0);
    if (!(power < needed) || [threat, ...blockers].some((c) =>
      /trample|menace|first strike|double strike|deathtouch|as though .*blocked|whenever .*blocks?\b|assigns? combat damage/i.test(rules(c)))) return;
    return {
      attacker: threat.id, combinedBlockPower: power, damageNeededToTrade: needed,
      commanderDamageTaken: damage(threat),
      comparison: "One legal block stops normal player damage. Prefer the least costly effective blocker unless another block has a concrete benefit.",
    };
  }
  if (input.type !== "chooseAttackers") return;
  const attackOverview = input.attackers.length > 1 ? {
    targets: (input.attackTargets ?? []).map((target) => {
      const options = input.attackers.filter((a) => a.validTargetIds?.includes(target.id));
      const powers = options.map((a) => byId.get(a.attackerId)?.power);
      return {
        target: target.id,
        attackerIds: options.map((a) => a.attackerId),
        mustAttackIds: options.filter((a) => a.mustAttack).map((a) => a.attackerId),
        totalCurrentPower: powers.every((p) => p != null && Number.isFinite(Number(p)))
          ? powers.reduce((sum, p) => sum + Math.max(0, Number(p)), 0) : null,
        ...(target.kind === "player" && view.players.find((p) => p.id === target.id)
          ? { defenderLife: view.players.find((p) => p.id === target.id).life } : {}),
      };
    }),
    qualification: "Per-target visible current power, not predicted damage or a jointly legal attack. The same creature may have several legal target options but can only be assigned as Forge permits.",
  } : null;
  const threats = board.filter((c) => c.controllerId !== slot && c.types?.includes("Creature") &&
    (c.commanderTax != null || damage(c) > 0) && Number(c.power) > 0 &&
    (Number(c.power) >= me.life || Number(c.power) + damage(c) >= 21));
  if (!threats.length) return attackOverview ? { attackOverview } : undefined;
  const optional = input.attackers.filter((a) => !a.mustAttack && a.validTargetIds?.length);
  return {
    ...(attackOverview ? { attackOverview } : {}),
    possibleLethalOnReturn: threats.map((c) => ({
      from: c.controllerId, id: c.id, power: c.power, commanderDamageTaken: damage(c),
      moreCommanderDamageToLose: 21 - damage(c),
      ...(/\bmenace\b/i.test(rules(c)) ? { minimumBlockers: 2 } : {}),
    })),
    optionalAttackersThatTap: optional.filter((a) => {
      const c = byId.get(a.attackerId);
      return c && !/\bvigilance\b/i.test(rules(c));
    }).map((a) => a.attackerId),
    comparison: "Compare holding back, a smaller attack and removing the threat. An elimination leaves other players alive. Check legal blocks, trample and additional combats before tapping defenders.",
  };
}

function compactPrompt(game, sheet, faceDown) {
  const { prompt, view, slot } = game;
  const cards = visibleCards(view, prompt, faceDown ? slot : null);
  const hiddenStack = new Set();
  if (faceDown)
    for (const item of view?.stack ?? [])
      if (stackSourceHidden(item, faceDown, slot)) hiddenStack.add(item.id);
  const sourceHidden =
    prompt.sourceCard?.visibility === "hidden" ||
    (faceDown && isConcealed(prompt.sourceCard, faceDown, slot));
  const promptSourceHidden = faceDown && (sourceHidden || faceDown.has(prompt.input.cardId));
  const names = {};
  const referenced = (value) => {
    if (typeof value === "string") {
      if (faceDown?.has(value) || hiddenStack.has(value)) return;
      const name =
        cards.get(value)?.identity?.name ??
        view?.players.find((player) => player.id === value)?.name ??
        view?.stack.find((item) => item.id === value)?.identity?.name;
      if (name) names[value] = name;
    } else if (value && typeof value === "object") Object.values(value).forEach(referenced);
  };
  const compact = (value) => {
    if (Array.isArray(value)) return value.map(compact);
    if (!isObject(value)) return value;
    const concealedId = faceDown?.has(value.id);
    if (
      value.visibility === "hidden" ||
      (faceDown && conceals(value, slot)) ||
      (value.identity && concealedId)
    )
      return { id: value.id, visibility: "hidden" };
    if (value.identity && value.id) return compactCard(value, sheet);
    if (value.id && faceDown?.has(value.cardId))
      return { id: value.id, type: value.type, cardId: value.cardId };
    if (
      faceDown &&
      value.id &&
      value.card &&
      (value.card.visibility === "hidden" || isConcealed(value.card, faceDown, slot))
    )
      return { id: value.id, card: compact(value.card) };
    if (value.kind && (concealedId || hiddenStack.has(value.id)))
      return { id: value.id, kind: value.kind, ...(value.intent ? { intent: value.intent } : {}) };
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, compact(entry)]));
  };
  const input = compact(prompt.input);
  if (input.type === "chooseAttackers" && view)
    input.attackTargets = input.attackTargets?.map((target) => ({
      ...target,
      ...untappedCreatures(view, target, (card) =>
        faceDown && isConcealed(card, faceDown, slot) ? concealed(card) : compactCard(card, sheet),
      ),
    }));
  if (view && !input.error && Array.isArray(input.attackers) && ["chooseAttackers", "chooseBlockers"].includes(input.type)) {
    const facts = combatFacts(view, slot, input);
    if (facts) input.combat = facts;
  }
  if (input.type === "chooseAction") input.openMana = openMana(prompt.input.actions);
  if (promptSourceHidden) {
    if (input.presentation)
      input.presentation = { title: "Face-down card", targets: input.presentation.targets };
    if (input.type === "payManaCost") {
      delete input.cardName;
      delete input.manaCost;
    }
    if (input.type === "chooseBoolean") {
      input.confirmLabel = "Accept";
      input.denyLabel = "Decline";
    }
    if (input.type === "chooseFromSelection")
      input.options = input.options.map(({ weight, canRepeat }) => ({ weight, canRepeat }));
  }
  referenced(input);
  return {
    id: promptKey(game),
    type: prompt.input.type,
    ...(prompt.sourceCard && !sourceHidden
      ? { source: compactCard(prompt.sourceCard, sheet) }
      : {}),
    ...(prompt.sourceAbilityText && !promptSourceHidden
      ? { sourceAbilityText: prompt.sourceAbilityText }
      : {}),
    input,
    names,
    answer: PROMPTS[prompt.input.type]?.forms(faceDown ? input : prompt.input) ?? [],
  };
}

// A new seat process starts a new epoch, so that nobody compares its counts with older ones.
const revisionOf = (game) => `${game.epoch}-${game.revision}`;

const promptKey = (game, promptId = game.prompt.promptId) => `${game.id.slice(0, 8)}-${promptId}`;

const rememberingSummary = ({ key, answer, status, reason }) => ({
  key,
  ...answer,
  status,
  ...(reason ? { reason } : {}),
});

function unsignedToken(handle) {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const iat = Math.floor(Date.now() / 1000);
  return `${encode({ alg: "none", typ: "JWT" })}.${encode({
    sub: "self",
    handle,
    iss: "manabrew-client",
    aud: "manabrew-relay",
    iat,
    exp: iat + 600,
  })}.`;
}

const MAX_REPEATS = 16;
const MAX_ASKS = 3;
const TALK_GAP_MS = 4000;
const MISSED_QUESTION_MS = 120_000;

// The installed OpenAI transport does not prove a grant-only cutoff. Never
// substitute its subscription fallback, a key from the environment, or Realtime.
export function startPlayer(
  seat,
  {
    decide,
    converse,
    timeoutMs = 12000,
    settleMs = 1000,
    modelMode = "simulation",
    providerUsage,
    beginGame,
    resume,
    shared = false,
  } = {},
) {
  if (seat.player || seat.control || seat.name.toLowerCase() === "dot")
    throw new SeatError("controllerBusy", "Use a separate API identity");
  if (!decide || !(shared ? seat.base : /^ws:\/\/127\.0\.0\.1:\d+$/.test(seat.relay ?? "")))
    throw new SeatError(
      "grantUnavailable",
      "API players need the isolated loopback relay or an explicit shared table",
    );
  seat.setMode("auto");
  const live = (game) => seat.atTable(game) && seat.room.hosted && seat.room.engine === "Forge";
  const scope = (game) => ({ game: game.id, seat: game.slot });
  let active, speaking, question;
  const blocked = () => {
    const usage = providerUsage?.();
    return usage?.stopped ?? usage?.gameBlocked;
  };
  // The open prompt goes to this seat's operator, who can answer, resume, concede or leave.
  function release(game, reason) {
    game.sample.failed = true;
    player.released = { game: game.id, reason };
    game.handoff = { id: randomUUID(), promptId: game.prompt?.promptId ?? game.sent?.promptId };
    seat.attendedUntil = 0;
    seat.log(`API player released the seat: ${reason}`);
    queueMicrotask(() => seat.changed());
  }
  function update() {
    const game = seat.game;
    if (question?.game !== game) question = undefined;
    // A decision never waits for speech.
    if (speaking && (!live(speaking.game) || seat.ws !== speaking.ws || game?.prompt)) {
      speaking.interrupted = true;
      speaking.abort.abort();
    }
    if (active) {
      if (!active.current())
        active.abort.abort(new SeatError("reissued", "The table replaced this decision"));
      return;
    }
    if (player.released) {
      if (!game || game.id === player.released.game) return;
      player.released = null;
    }
    if (game?.view && !game.prompt && game.view.priorityPlayerId !== game.slot) {
      const { turn, activePlayerId } = game.view;
      if (question) answerQuestion(game);
      // On its own turn the next decision would only interrupt the comment.
      else if (
        turn > 0 &&
        turn % 5 === 0 &&
        game.commentTurn !== turn &&
        activePlayerId !== game.slot &&
        quiet(game)
      ) {
        game.commentTurn = turn;
        speak(game);
      }
    }
    if (!live(game) || !game.prompt || !game.view || game.attempted === game.opening) return;
    if (beginGame) {
      try {
        beginGame(scope(game));
      } catch (error) {
        return release(game, error.code ?? "playerFailed");
      }
      if (blocked()) return release(game, blocked());
    }
    const { promptId } = game.prompt;
    if (game.repeats?.promptId !== promptId) game.repeats = { promptId, rejected: 0, lost: 0 };
    if (game.sent?.promptId === promptId) {
      const rejected = game.sent.outcome === "rejected";
      game.repeats[rejected ? "rejected" : "lost"]++;
      if (game.repeats.rejected > 1) return release(game, "answerRefused");
      if (game.repeats.lost > MAX_REPEATS) return release(game, "answerNotDelivered");
    }
    const { opening, prompt, sample } = game;
    const original = JSON.stringify(prompt);
    const ws = seat.ws;
    const abort = new AbortController();
    const current = () =>
      live(game) &&
      seat.ws === ws &&
      game.opening === opening &&
      game.prompt?.promptId === prompt.promptId &&
      JSON.stringify(game.prompt) === original;
    active = { current, abort };
    game.attempted = opening;
    sample.mode = modelMode;
    let asked = false;
    function readback() {
      if (!current()) return;
      sample.failed = true;
      if (blocked()) return release(game, blocked());
      // The provider adapter bounds its own retries. Every other failure gets one readback.
      if (game.resyncs?.promptId !== prompt.promptId)
        game.resyncs = { promptId: prompt.promptId, count: 0 };
      if (game.resyncs.count >= (asked && providerUsage ? MAX_REPEATS : 1))
        return release(game, "decisionFailed");
      game.resyncs.count++;
      game.prompt = null;
      try {
        seat.send({ type: "RequestResync" });
      } catch {
        /* reconnect owns recovery */
      }
    }
    const timer = setTimeout(() => {
      abort.abort();
      readback();
    }, timeoutMs);
    // Keep ownership until even a slow cancellation settles. No concurrent retries.
    void (async () => {
      try {
        const { phase: _phase, over: _over, ...context } = seat.context(scope(game), false);
        const { prompt: choice } = context;
        const log = gameLog(game.view, 0, PLAYER_LOG_LIMIT).entries.map(({ turn, step, text }) => ({
          turn,
          step,
          text,
        }));
        const request = { ...context, log };
        sample.modelStart = Date.now();
        asked = true;
        const result = await decide(structuredClone(request), abort.signal);
        sample.modelEnd = Date.now();
        if (!current() || abort.signal.aborted) return;
        if (result?.prompt !== choice.id || !isObject(result.answer))
          throw new SeatError("invalidAnswer", "Mismatched model reply");
        let decision = null;
        try {
          decision = publicDecision(game, result);
        } catch {
          /* the record never stops a decision */
        }
        const sent = seat.submit(game, result.answer, { controller: player });
        noteDecision(game, decision && { ...decision, sent });
        if (!sent.shared) {
          const check = () => sent.outcome || !live(game) || seat.ws !== ws;
          const ok = await seat.until(check, COMMAND_TIMEOUT_MS);
          if (!ok && game.sent === sent && !game.prompt) seat.send({ type: "RequestResync" });
        }
        game.auto = { passes: 0, answers: [] };
      } catch (error) {
        sample.failed = true;
        clearTimeout(timer);
        // The seat stays owned meanwhile, so a reissued prompt cannot shorten the provider's wait.
        if (error?.retryAfterMs)
          await seat.until(() => seat.game !== game || game.over, error.retryAfterMs);
      } finally {
        clearTimeout(timer);
        active = null;
        game.decidedAt = Date.now();
        readback();
        queueMicrotask(update);
      }
    })();
  }
  const quiet = (game) =>
    converse &&
    live(game) &&
    game.view &&
    !game.prompt &&
    !active &&
    !speaking &&
    !player.released &&
    !blocked();
  function answerQuestion(game) {
    if (question && quiet(game)) speak(game, question);
  }
  function speak(game, asked) {
    const ws = seat.ws;
    const abort = new AbortController();
    const talk = { game, ws, abort };
    speaking = talk;
    setImmediate(async () => {
      let timer;
      try {
        // Her decisions come in bursts, and each one that cuts her off costs a chat request.
        const from = Math.max((game.talkedAt ?? 0) + TALK_GAP_MS, (game.decidedAt ?? 0) + settleMs);
        const gap = from - Date.now();
        if (gap > 0) await sleep(gap, null, { signal: abort.signal });
        abort.signal.throwIfAborted();
        if (asked !== question) return;
        if (asked) asked.asks++;
        timer = setTimeout(() => abort.abort(), 5000);
        // No hand, prompt, callbacks, or credentials cross this boundary. Read only now,
        // so that she speaks about the table as it is after the pause.
        const { turn, step, players } = game.view;
        const line = asked?.line ?? null;
        const publicInfo = publicTable(
          game.view,
          {
            name: seat.name,
            line,
            turn,
            step,
            players: players.map(({ name, life }) => ({ name, life })),
            messages: game.chat?.slice(-6) ?? [],
          },
          game.slot,
          talkDecisions(game, line),
        );
        const text = await converse(structuredClone(publicInfo), abort.signal, scope(game));
        if (text && !abort.signal.aborted && live(game) && ws === seat.ws) {
          seat.talk({ ...scope(game), text });
          game.talkedAt = Date.now();
        }
      } catch {
        /* optional conversation */
      } finally {
        clearTimeout(timer);
        speaking = null;
        // An interrupted question stays open, a newer one replaces it.
        if (asked === question && !(talk.interrupted && asked?.asks < MAX_ASKS))
          question = undefined;
        queueMicrotask(update);
      }
    });
  }
  const player = {
    modelMode,
    released: null,
    ...(providerUsage ? { usage: providerUsage } : {}),
    update,
    resume(game) {
      resume?.();
      if (blocked()) throw new SeatError("playerStopped", `The API player stopped: ${blocked()}`);
      player.released = null;
      game.attempted = game.resyncs = game.repeats = null;
      update();
    },
    hear(game, line) {
      const asked = converse && questionTo(line, seat.name);
      if (!asked) return;
      question = { game, line: asked, asks: 0 };
      answerQuestion(game);
    },
  };
  seat.player = player;
  update();
}

export class Seat {
  constructor({ name, url, relay, decksFile, identity, saveIdentity, log }) {
    Object.assign(this, { name, relay, decksFile, identity, saveIdentity, log });
    this.base = relay ? null : new URL(url);
    if (this.base && this.base.protocol !== "https:" && this.base.hostname !== "127.0.0.1")
      throw new SeatError("invalidUrl", "The site URL must use https");
    this.phase = "loggedOut";
    this.credential = null;
    this.room = null;
    this.game = null;
    this.rooms = null;
    this.relayError = null;
    this.misdelivered = 0;
    this.waiters = new Set();
    this.callers = new Set();
    this.attendedUntil = 0;
    this.commandAt = 0;
    this.returning = false;
    this.control = null;
    this.heldMs = 0;
    this.stranded = null;
    this.samples = [];
    this.history = null;
  }

  // A released player keeps its identity and usage, but no longer decides for the seat.
  get apiOwned() {
    return Boolean(this.player && !this.player.released);
  }

  changed() {
    this.player?.update();
    for (const wake of this.waiters) wake();
  }

  setPhase(phase, reason, stranded = null) {
    this.phase = phase;
    this.reason = reason;
    this.stranded = stranded;
    if (phase === "failed") this.clearRemembered(this.game, "seatLost");
    if (phase === "online") {
      this.answerTrivial();
      this.catchUp();
    }
    this.log(reason ? `${phase}: ${reason}` : phase);
    this.changed();
  }

  // No call waits for a failed reconnect, so a running game has to wake Dot.
  giveUp(reason) {
    this.setPhase("failed", reason, this.game && !this.game.over ? randomUUID() : null);
  }

  async until(check, timeoutMs) {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const value = check();
      if (value) return value;
      const left = deadline - Date.now();
      if (left <= 0) return null;
      await this.nextChange(left);
    }
  }

  nextChange(timeoutMs) {
    return new Promise((done) => {
      const wake = () => {
        clearTimeout(timer);
        this.waiters.delete(wake);
        done();
      };
      const timer = timeoutMs === undefined ? undefined : setTimeout(wake, timeoutMs);
      this.waiters.add(wake);
    });
  }

  async authenticate(secret) {
    if (this.relay) this.credential = { key: secret };
    else {
      const response = await fetch(new URL("/auth/manabrew-access", this.base), {
        headers: { Authorization: `Basic ${Buffer.from(`player:${secret}`).toString("base64")}` },
        redirect: "manual",
        signal: AbortSignal.timeout(COMMAND_TIMEOUT_MS),
      });
      const cookie = response.headers
        .getSetCookie()
        .map((entry) => entry.split(";")[0])
        .find((entry) => entry.startsWith(`${ACCESS_COOKIE}=`));
      if (this.managed && (response.status >= 500 || [408, 429].includes(response.status)))
        throw new SeatError("siteError", "Temporary access service failure");
      if (response.status !== 303 || !cookie)
        throw new SeatError("loginRefused", `The site refused the login (${response.status})`);
      this.credential = { cookie };
    }
  }

  async login(secret) {
    if (this.phase === "online" || this.phase === "reconnecting") return;
    await this.authenticate(secret);
    this.returning = true;
    await this.connect();
  }

  async siteFetch(path) {
    const response = await fetch(new URL(path, this.base), {
      headers: { Cookie: this.credential.cookie, Accept: "*/*" },
      redirect: "manual",
      signal: AbortSignal.timeout(COMMAND_TIMEOUT_MS),
    });
    if (response.status === 401)
      throw new SeatError("loginRequired", "The access session expired; log in again");
    if (!response.ok) throw new SeatError("siteError", `${path} returned ${response.status}`);
    return response;
  }

  async relayAccess() {
    if (this.relay) return { url: this.relay, key: this.credential.key, headers: {} };
    if (this.managed && !this.credential) await this.authenticate(this.managed());
    const config = await this.siteFetch("/config.js").catch(async (error) => {
      if (!this.managed || error.code !== "loginRequired") throw error;
      await this.authenticate(this.managed());
      return this.siteFetch("/config.js");
    }).then((response) => response.text());
    const url = new URL("/__relay", this.base);
    url.protocol = this.base.protocol === "https:" ? "wss:" : "ws:";
    return {
      url: url.href,
      key: relayKey(config),
      headers: { Cookie: this.credential.cookie, Origin: new URL(DEFAULT_URL).origin },
    };
  }

  async connect() {
    const phase = this.phase === "reconnecting" ? "reconnecting" : "connecting";
    this.setPhase(phase);
    let live = this.ws;
    const verify = () => {
      if (this.managed && this.phase === "failed")
        throw new SeatError("seatLost", "The held seat changed");
      if (this.ws !== live || this.phase !== phase)
        throw new SeatError("relayClosed", "The connection changed during login");
    };
    try {
      const { url, key, headers } = await this.relayAccess();
      verify();
      const ws = new WebSocket(url, { headers });
      live = ws;
      this.ws = ws;
      this.lastMessageAt = Date.now();
      if (this.managed) this.checkingSeat = ws;
      const auth = await new Promise((done, fail) => {
        const timer = setTimeout(
          () => fail(new SeatError("relayTimeout", "The relay did not answer")),
          COMMAND_TIMEOUT_MS,
        );
        ws.addEventListener("open", () =>
          ws.send(
            JSON.stringify({
              type: "Authenticate",
              username: this.name,
              password: key,
              identity: { token: unsignedToken(this.name), device: this.identity.device },
            }),
          ),
        );
        ws.addEventListener("message", (event) => {
          if (this.ws !== ws) return;
          this.lastMessageAt = Date.now();
          const message = JSON.parse(event.data);
          if (message.type === "AuthResult") {
            clearTimeout(timer);
            done(message);
          } else this.receive(message, this.lastMessageAt);
        });
        ws.addEventListener("close", () => {
          clearTimeout(timer);
          fail(new SeatError("relayClosed", "The relay closed the connection"));
          this.closed(ws);
        });
        ws.addEventListener("error", () => {});
      });
      verify();
      if (!auth.success)
        throw new SeatError("relayRefused", auth.error ?? "The relay refused the seat");
      if (this.managed) {
        await this.restoreManaged(auth, verify);
        verify();
      } else {
        const { roomId } = this.identity;
        const running = Boolean(this.game && !this.game.over);
        // A fresh login always asks. So does a reconnect that still has a local
        // game: the relay may have released the seat, and this process cannot
        // see a finished table's shorter hold while it is offline.
        let kept = !this.returning || !roomId;
        if (!kept || (running && roomId)) {
          kept = await this.keepsSeat(roomId);
          verify();
          this.setRoom(this.rooms.find((room) => this.sitsIn(room)) ?? null);
        }
        if (running && roomId && !kept) {
          const listed = (this.rooms ?? []).find((room) => room.room_id === roomId);
          if (listed && this.sitsIn(listed)) this.send({ type: "LeaveRoom" });
          this.setRoom(null);
          this.ws = null;
          ws.close();
          this.giveUp("the relay no longer holds this seat");
          this.returning = false;
          return;
        }
        if (auth.reconnected) {
          if (!kept && this.room?.status === "Lobby") {
            this.send({ type: "LeaveRoom" });
            this.setRoom(null);
          } else this.send({ type: "RequestResync" });
        } else if (roomId) {
          this.room = null;
          if (kept) {
            this.send({ type: "JoinRoom", room_id: roomId, as_bot: false });
            this.send({ type: "RequestResync" });
          } else this.setRoom(null);
        }
        this.send({ type: "ListRooms" });
      }
      this.returning = false;
      verify();
      this.keepalive = setInterval(() => {
        if (Date.now() - this.lastMessageAt > SILENCE_LIMIT_MS) {
          ws.close();
          this.closed(ws);
        } else if (ws.readyState === WebSocket.OPEN) this.send({ type: "Ping" });
      }, KEEPALIVE_MS);
      this.setPhase("online");
    } catch (error) {
      if (this.managed && this.phase === "failed")
        throw new SeatError("seatLost", "The held seat changed");
      if (this.ws !== live && this.ws != null) throw error;
      if (this.phase !== phase) throw error;
      const ws = this.ws;
      this.ws = null;
      ws?.close();
      if (this.phase !== "reconnecting") this.setPhase("failed", error.message);
      else if (["relayRefused", "loginRequired", "seatLost", "loginRefused"].includes(error.code)) this.giveUp(error.message);
      throw error;
    }
  }

  // Authentication alone does not establish that our old game still exists.
  // Never synthesize a join, ready or start from a remembered room id.
  async restoreManaged(auth, verify) {
    const rooms = await this.listRooms(this.phase);
    verify();
    const room = rooms.find((item) => this.sitsIn(item));
    const { roomId, binding } = this.identity;
    if (room && (auth.reconnected !== true || room.room_id !== roomId))
      throw new SeatError("seatLost", "No matching relay session");
    this.checkingSeat = null;
    const replay = ["InGame", "Finished"].includes(room?.status);
    if (binding && !replay) {
      this.setRoom(null);
      throw new SeatError("seatLost", "The held game ended or expired");
    }
    this.setRoom(room ?? null);
    if (!replay) return;
    if (!binding || (binding.finished && room.status === "InGame"))
      throw new SeatError("seatLost", "No matching game binding");
    this.awaitingGame = true;
    this.send({ type: "RequestResync" });
    if (!(await this.until(() => !this.awaitingGame || !this.ws || this.phase === "failed", COMMAND_TIMEOUT_MS)))
      throw new SeatError("relayTimeout", "Missing game resync");
  }

  // A table that went back to the lobby during the pause is another session.
  async keepsSeat(roomId) {
    const ws = this.ws;
    this.checkingSeat = ws;
    try {
      const room = (await this.listRooms(this.phase)).find((entry) => entry.room_id === roomId);
      return Boolean(room && room.status !== "Lobby" && this.sitsIn(room));
    } finally {
      if (this.checkingSeat === ws) this.checkingSeat = null;
    }
  }

  closed(ws) {
    if (this.ws !== ws) return;
    clearInterval(this.keepalive);
    this.ws = null;
    this.discardRemembering(this.game, "disconnected");
    this.changed();
    if (this.phase !== "online") return;
    this.releaseController(this.control?.id);
    if (this.game) this.game.prompt = null;
    this.setPhase("reconnecting", "connection lost");
    void this.reconnect();
  }

  async reconnect() {
    const held = (this.game && !this.game.over) || (this.managed && this.identity.binding && !this.identity.binding.finished)
      ? this.heldMs : 0;
    const deadline = Date.now() + Math.max(RECONNECT_WINDOW_MS, held);
    for (let attempt = 0; this.phase === "reconnecting" && Date.now() < deadline; attempt++) {
      await new Promise((done) =>
        setTimeout(done, RECONNECT_DELAYS_MS[Math.min(attempt, RECONNECT_DELAYS_MS.length - 1)]),
      );
      if (this.phase !== "reconnecting") return;
      try {
        return await this.connect();
      } catch {
        continue;
      }
    }
    if (this.phase === "reconnecting") this.giveUp("the relay stayed unreachable");
  }

  send(message) {
    if (this.ws?.readyState !== WebSocket.OPEN)
      throw new SeatError("notConnected", `The seat is ${this.phase}`);
    this.ws.send(JSON.stringify(message));
  }

  setRoom(room) {
    if (this.managed && this.identity.binding && room && room.room_id !== this.identity.roomId)
      return this.giveUp("the relay changed rooms");
    this.room = room;
    if (this.game && (room?.room_id !== this.game.roomId || room?.status !== "InGame"))
      this.clearRemembered(this.game, "seatLost");
    if (room) this.heldMs = (room.reconnect_timeout_s ?? 0) * 1_000;
    if (this.control && !this.unrankedHostedGame(this.control.game))
      this.releaseController(this.control.id);
    const roomId = room?.room_id ?? null;
    if (this.managed && this.identity.binding && (!room || room.status === "Lobby")) {
      delete this.identity.binding;
      this.identity.roomId = roomId;
      this.saveIdentity(this.identity);
    } else if (this.identity.roomId !== roomId) {
      this.identity.roomId = roomId;
      this.saveIdentity(this.identity);
    }
  }

  canRemember(game) {
    return this.holdsSeat(game) && game.view.restoreVote?.status.type !== "pending";
  }

  holdsSeat(game) {
    return (
      !this.control &&
      !this.apiOwned &&
      this.atTable(game) &&
      this.room.hosted === true &&
      this.room.engine === "Forge" &&
      this.me()?.connected === true &&
      game.view?.gameId === game.id &&
      game.view.players?.some(({ id, status }) => id === game.slot && status === "playing") &&
      !game.view.decisionHistory?.rewinding
    );
  }

  rememberKey(game) {
    const { prompt, slot, view } = game;
    if (prompt?.decidingPlayerId !== slot) return null;
    const key = rememberedAnswerKey(prompt);
    if (
      !key ||
      !this.canRemember(game) ||
      prompt.sourceCard.visibility === "hidden" ||
      isConcealed(prompt.sourceCard, faceDownIds(view, slot, prompt), slot) ||
      prompt.input.presentation.targets.some(({ id }) => !view?.players?.some((p) => p.id === id))
    )
      return null;
    return key;
  }

  remembered(input) {
    const game = this.scopedGame(input);
    if (!this.holdsSeat(game)) throw new SeatError("staleScope", "No live operator seat");
    const saved = Object.entries(game.remembered).map(([key, answer]) => ({
      key,
      ...answer,
      status: "saved",
    }));
    const { remembering } = game;
    if (remembering?.status !== "pending") return saved;
    return [...saved, { key: remembering.key, ...remembering.answer, status: "pending" }];
  }

  forget(input) {
    const game = this.scopedGame(input);
    if (!this.holdsSeat(game)) throw new SeatError("staleScope", "No live operator seat");
    const { key } = input;
    if (typeof key !== "string") throw new SeatError("usage", "forget needs a remembered key");
    const pending = game.remembering?.key === key && game.remembering.status === "pending";
    if (pending) this.discardRemembering(game, "forgotten");
    const forgotten = Object.hasOwn(game.remembered, key);
    delete game.remembered[key];
    if (pending) this.changed();
    return { forgotten: pending || forgotten };
  }

  discardRemembering(game, reason) {
    if (game?.remembering?.status === "pending")
      Object.assign(game.remembering, { status: "discarded", reason });
  }

  // Forge refused the choice itself, so it must not answer the next identical prompt.
  refuseRemembered(game, key) {
    delete game.remembered[key];
    if (game.remembering?.key === key)
      Object.assign(game.remembering, { status: "discarded", reason: "rejected" });
  }

  // Only a later prompt for this seat can prove that Forge took the answer. It has no deadline,
  // because an opponent may think for minutes first. The host names the answer it took last: a
  // restore or a concession reissues an open decision under a new id. From a host that names none,
  // the same question again proves nothing.
  settleRemembering(game, prompt, shared) {
    const { remembering } = game;
    if (remembering?.status !== "pending") return;
    const { promptId, key, answer, ws } = remembering;
    if (prompt.promptId <= promptId) return this.discardRemembering(game, "replayed");
    if (ws !== this.ws || !this.holdsSeat(game)) return this.discardRemembering(game, "seatLost");
    if (shared || prompt.decidingPlayerId !== game.slot || !Number.isSafeInteger(prompt.promptId))
      return;
    const taken = prompt.lastTakenPromptId;
    if (taken < promptId) return this.discardRemembering(game, "notTaken");
    if (!this.canRemember(game)) return;
    if (taken === undefined && rememberedAnswerKey(prompt) === key) return;
    game.remembered[key] = answer;
    remembering.status = "saved";
  }

  clearRemembered(game, reason) {
    if (!game) return;
    this.discardRemembering(game, reason);
    game.remembered = {};
  }

  presentPrompt(game, sheet, faceDown) {
    const prompt = compactPrompt(game, sheet, faceDown);
    if (this.rememberKey(game)) prompt.canRemember = true;
    return prompt;
  }

  // Talk never owns a prompt. Only project authenticated Room events, never the game context.
  atTable(game = this.game) {
    return Boolean(
      game &&
      game === this.game &&
      !game.over &&
      this.phase === "online" &&
      this.room?.room_id === game.roomId &&
      this.room.status === "InGame" &&
      this.sitsIn(this.room) &&
      this.ws?.readyState === WebSocket.OPEN,
    );
  }

  recordChat(game, lines, delayed = false) {
    const chat = (game.tableLog ??= []);
    for (const line of lines)
      if (!chat.some((item) => item.at === line.at && item.from === line.from))
        chat.push(delayed ? { ...line, delayed: true } : {
          ...line, turn: game.view?.turn, step: game.view?.step,
          afterEntry: game.view?.chronicle?.at(-1)?.entries.at(-1)?.id,
        });
    chat.sort((a, b) => a.at - b.at);
    if (chat.length > TABLE_LOG_LIMIT) {
      game.chatTruncated = true;
      chat.splice(0, chat.length - TABLE_LOG_LIMIT);
    }
  }

  tableLine(message) {
    const game = this.game;
    if (
      !this.atTable(game) ||
      message.scope !== "Room" ||
      message.room_id !== game.roomId ||
      !this.room.players.some((p) => p.username === message.from) ||
      typeof message.text !== "string" ||
      message.text.length > 1000 ||
      !Number.isSafeInteger(message.sent_at_ms) ||
      // A room outlives its games, so a line may belong to an earlier one.
      (message.session && message.session !== this.room.chat_session)
    )
      return null;
    const text = message.text.replace(/\p{Cc}+/gu, " ");
    const line = { from: message.from, text, at: message.sent_at_ms };
    return game.chat?.some((x) => x.from === line.from && x.at === line.at) ? null : line;
  }

  roomMessage(message) {
    const game = this.game;
    const line = this.tableLine(message);
    if (!line) return;
    this.recordChat(game, [line]);
    const lines = (game.chat ??= []);
    lines.push(line);
    if (lines.length > 32) lines.shift();
    game.lastTalk = Date.now();
    if (line.from !== this.name) this.player?.hear(game, line);
    else game.chatError = undefined;
    if (this.mention(game) === line) this.changed();
  }

  // The relay repeats the table's lines after a reconnect, before the seat is online again.
  catchUp() {
    const { game, history } = this;
    if (!history || !this.atTable(game)) return;
    this.history = null;
    const missed = history.flatMap((message) => (message.session && this.tableLine(message)) || []);
    if (!missed.length) return;
    this.recordChat(game, missed, true);
    game.chat = [...(game.chat ?? []), ...missed].sort((a, b) => a.at - b.at).slice(-32);
    const said = game.chat.findLast((line) => line.from === this.name);
    if (game.chat.indexOf(said) > game.chat.indexOf(game.chatRead)) game.chatRead = said;
    const expired = Date.now() - MISSED_QUESTION_MS;
    game.expired = new Set([...(game.expired ?? []), ...missed.filter(({ at }) => at < expired)]);
    const asked = missed.findLast((line) => questionTo(line, this.name));
    if (asked && asked.at > (said?.at ?? 0) && !game.expired.has(asked))
      this.player?.hear(game, asked);
  }

  talk(input) {
    const game = this.scopedGame(input);
    if (game.over && input.text === undefined) return tableLog(game);
    if (!this.atTable(game)) throw new SeatError("staleScope", "No live table");
    if (input.text !== undefined) {
      const text = typeof input.text === "string" ? input.text.trim() : "";
      if (!text || [...text].length > 500 || /[\x00-\x1f\x7f]/u.test(text))
        throw new SeatError("invalidChat", "Expected one line of 1–500 characters");
      this.send({ type: "SendChat", scope: "Room", text });
      if (!this.apiOwned) game.chatRead = game.chat?.at(-1);
      return { queued: true }; // only a received echo establishes delivery
    }
    return { game: game.id, seat: game.slot, messages: game.chat ?? [], error: game.chatError };
  }

  timings(gameId) {
    const groups = {};
    let first;
    for (const row of this.samples) {
      // Reopening a failed prompt does not restart the player's wait.
      if (gameId !== undefined && row.game === gameId) {
        if (!first || first.prompt !== row.prompt) first = row;
        if (row.accepted && !row.retracted) {
          (groups[row.mode + "EndToEndMs"] ??= []).push(row.accepted - first.received);
          first = undefined;
        }
      }
      if (gameId !== undefined && row.game === gameId && row.sent != null) {
        (groups[row.mode + "ToSendMs"] ??= []).push(row.sent - row.received);
        if (row.seen != null) (groups.seenToSendMs ??= []).push(row.sent - row.seen);
        if (row.woken && row.seen >= row.woken) (groups.wakeToSeenMs ??= []).push(row.seen - row.woken);
        if (row.accepted && !row.retracted) (groups[row.mode + "AckMs"] ??= []).push(row.accepted - row.sent);
      }
      if (!row.accepted || row.retracted || row.mode === "auto") continue;
      if (gameId !== undefined) {
        if (row.game !== gameId || row.mode !== "responses") continue;
        if (row.sent != null) (groups.sendMs ??= []).push(row.sent - row.received);
        if (row.modelEnd != null && row.modelStart != null)
          (groups.modelMs ??= []).push(row.modelEnd - row.modelStart);
      }
      const key = row.mode + (row.talk ? "+chat" : "+quiet");
      (groups[key] ??= []).push(row.accepted - row.received);
    }
    const summary = {};
    for (const [key, values] of Object.entries(groups)) {
      values.sort((a, b) => a - b);
      const n = values.length;
      summary[key] = {
        n,
        median: (values[(n - 1) >> 1] + values[n >> 1]) / 2,
        p95: values[Math.ceil(0.95 * n) - 1],
        max: values.at(-1),
        over10s: values.filter((ms) => ms > 10000).length,
      };
    }
    return { summary, samples: this.samples };
  }

  receive(message, received = Date.now()) {
    if (this.managed && (this.checkingSeat || this.phase === "failed") &&
        ["StateUpdate", "GameStarted", "GameAborted"].includes(message.type)) return;
    switch (message.type) {
      case "ChatMessage":
        this.roomMessage(message);
        return;
      case "ChatHistory":
        if (message.scope !== "Room" || !Array.isArray(message.messages)) return;
        this.history = message.messages;
        this.catchUp();
        break;
      case "RoomList": {
        this.rooms = message.rooms;
        // Only connect may commit the seat once the socket is verified.
        if (this.checkingSeat) break;
        const previous = this.room?.room_id;
        const seated = message.rooms.find((room) => this.sitsIn(room));
        if (seated || this.room) this.setRoom(seated ?? null);
        if (this.room?.status === "Lobby" && this.game && !this.game.over) this.endGame("aborted");
        else if (previous && !seated && this.phase === "online" && this.game && !this.game.over)
          this.giveUp("the relay no longer holds this seat");
        else if (this.game?.prompt && this.canRemember(this.game)) this.answerTrivial();
        break;
      }
      case "RankedRecord":
        this.record = message.record;
        break;
      case "RoomUpdate": {
        if (this.checkingSeat) break;
        const same = message.room.room_id === this.room?.room_id;
        const sits = this.sitsIn(message.room);
        if (sits) this.setRoom(message.room);
        else if (same) this.setRoom(null);
        if (this.room?.status === "Lobby" && this.game && !this.game.over) this.endGame("aborted");
        else if (same && !sits && this.phase === "online" && this.game && !this.game.over)
          this.giveUp("the relay no longer holds this seat");
        else if (this.game?.prompt && this.canRemember(this.game)) this.answerTrivial();
        break;
      }
      case "GameStarted":
        this.gameStarted(message);
        if (this.managed && this.phase !== "failed" && this.room?.status === "Finished" &&
            this.game && !this.game.over) this.endGame("finished");
        this.catchUp();
        break;
      case "GameAborted":
        if (this.game?.roomId === message.room_id && !this.game.over) this.endGame("aborted");
        this.send({ type: "ListRooms" });
        break;
      case "StateUpdate":
        this.engineMessage(message.state, received);
        break;
      case "SessionTakenOver":
        clearInterval(this.keepalive);
        this.ws = null;
        this.discardRemembering(this.game, "seatLost");
        if (this.game) this.game.prompt = null;
        this.releaseController(this.control?.id);
        this.setPhase("failed", "another connection took over this seat");
        break;
      case "Error":
        if (["chat_rate_limited", "invalid_chat_message"].includes(message.code)) {
          if (this.game) this.game.chatError = message.code;
          return;
        }
        this.relayError = { code: message.code, message: message.message };
        if (this.game?.remembering?.sent.outcome === null)
          this.discardRemembering(this.game, "relayError");
        break;
      default:
        return;
    }
    this.changed();
  }

  sitsIn(room) {
    return room.players.some((player) => player.username === this.name);
  }

  endGame(over) {
    this.game.over = over;
    if (this.managed && this.identity.binding) {
      this.identity.binding.finished = true;
      this.saveIdentity(this.identity);
    }
    this.game.prompt = null;
    const { id, view } = this.game;
    const players = view?.players.map(({ name, status, life }) => ({ name, status, life }));
    const winner = view?.players.find((player) => player.id === view.winnerId)?.name;
    const modelUsage = this.player?.usage?.();
    const result = { game: id, over, winner, turn: view?.turn, players, modelUsage };
    this.clearRemembered(this.game, "gameOver");
    this.releaseController(this.control?.id);
    if (this.game.sent && !this.game.sent.outcome) {
      this.confirm(this.game, "gameOver");
      if (over !== "finished" && this.game.sent.sample) this.game.sent.sample.retracted = true;
    }
    result.timings = this.timings(id).summary;
    if (!this.managed) {
      result.slow = this.samples.filter((row) => row.game === id &&
        ((row.sent ?? row.received) - row.received > 5000 ||
         row.accepted - row.sent > 5000 || row.rescued || row.retracted)).slice(-40)
        .map(({ prompt, mode, received, woken, rescued, seen, sent, accepted, retracted }) =>
          ({ prompt, mode, received, woken, rescued, seen, sent, accepted, retracted }));
    }
    try {
      this.saveTableLog?.(tableLog(this.game));
    } catch {
      this.log("Could not save the public table chat");
    }
    this.log(`game over: ${JSON.stringify(result)}`);
  }

  gameStarted(message) {
    const index = message.player_order.indexOf(this.name);
    const slot = `player-${index}`;
    if (this.managed) {
      const rematch = this.phase === "online" && this.room?.status === "InGame" &&
        this.game?.over && this.game.id !== message.game_id;
      const binding = rematch ? null : this.identity.binding;
      if (index < 0 || !message.game_id || message.room_id !== this.identity.roomId ||
          (binding && (binding.game !== message.game_id || binding.slot !== slot)) ||
          (this.awaitingGame && !binding)) {
        this.giveUp("game or slot changed during recovery");
        return;
      }
      this.awaitingGame = false;
      if (!binding) {
        this.identity.binding = { game: message.game_id, slot, heldMs: this.heldMs };
        this.saveIdentity(this.identity);
      }
    }
    if (index < 0) return;
    this.discardRemembering(this.game, "disconnected");
    if (
      this.game?.id === message.game_id &&
      this.game.roomId === message.room_id &&
      this.game.slot === slot
    ) {
      this.game.prompt = null;
      // Only a new relay replay (or an explicit rejection) can reopen a submitted choice.
      if (this.managed) this.game.answeredPrompt = null;
      this.game.replies.clear();
      this.releaseController(this.control?.id);
      return;
    }
    this.game = {
      id: message.game_id,
      roomId: message.room_id,
      slot,
      view: null,
      viewText: null,
      epoch: randomBytes(4).toString("hex"),
      revision: 0,
      faces: new Map(),
      replies: new Map(),
      prompt: null,
      sent: null,
      error: null,
      over: null,
      remembered: {},
      remembering: null,
      auto: { passes: 0, answers: [] },
    };
    // A managed restart may replay GameStarted and Finished back to back.
    // Restore only the review log, never the active conversation or model input.
    try {
      const prior = this.readTableLog?.();
      if (prior?.game === this.game.id && prior.seat === slot && Array.isArray(prior.messages)) {
        this.game.tableLog = prior.messages.slice(-TABLE_LOG_LIMIT);
        this.game.chatTruncated = prior.truncated || prior.messages.length > TABLE_LOG_LIMIT;
      }
    } catch {
      this.log("Could not read the public table chat");
    }
    this.releaseController(this.control?.id);
  }

  engineMessage(state, received) {
    if (this.awaitingGame || (this.managed && !this.identity.binding)) return;
    const game = this.game;
    if (!game || !["state", "prompt", "error", "fatal"].includes(state?.kind)) return;
    if (state.kind === "fatal") {
      if (!game.over) this.endGame("engineFailure");
      return;
    }
    if (!state.forPlayer) return;
    if (state.forPlayer !== game.slot) {
      this.misdelivered++;
      this.log("discarded a message for another seat");
      return;
    }
    if (state.kind !== "prompt") game.echo = null;
    state = this.withBotNames(game, state);
    if (state.kind === "state") this.stateArrived(game, state.state.gameView);
    else if (state.kind === "prompt") this.promptArrived(game, state.prompt, received);
    else this.errorArrived(game, state.error);
  }

  // A bot keeps its relay username through every reroll, so the table shows its deck instead.
  withBotNames(game, state) {
    const shown = (game.botNames ??= new Map());
    for (const { username, is_bot, selected_deck_name } of this.room?.players ?? []) {
      const deck =
        is_bot &&
        selected_deck_name
          ?.replace(/\p{Cc}+/gu, " ")
          .trim()
          .slice(0, 80);
      if (!deck || shown.has(username)) continue;
      const taken = [...shown.values(), ...this.room.players.map((player) => player.username)];
      shown.set(username, taken.includes(deck) ? `${deck} (${username})` : deck);
    }
    if (!shown.size) return state;
    const rename = (value) => {
      if (typeof value === "string") {
        return [...shown].reduce(
          (text, [username, deck]) => text.replaceAll(username, () => deck),
          value,
        );
      }
      if (Array.isArray(value)) return value.map(rename);
      if (!isObject(value)) return value;
      return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, rename(entry)]));
    };
    return rename(state);
  }

  stateArrived(game, view) {
    if (view.gameId && view.gameId !== game.id) return;
    const text = JSON.stringify(view);
    if (text === game.viewText) return;
    const voteBefore = game.view?.restoreVote;
    game.view = view;
    game.viewText = text;
    game.revision++;
    const vote = view.restoreVote;
    const restored =
      vote?.status.type === "approved" &&
      (vote.voteId !== voteBefore?.voteId || voteBefore.status.type !== "approved");
    if (restored || view.decisionHistory?.rewinding) {
      this.discardRemembering(game, "rewound");
      game.decisions = [];
    }
    if (!view.gameOver && !this.holdsSeat(game)) this.discardRemembering(game, "seatLost");
    // A prompt that opened during a restore vote is proof once the vote was declined.
    if (game.prompt)
      this.settleRemembering(game, game.prompt, game.prompt.input.type === "diceRolled");
    this.confirm(game, "state");
    if (view.gameOver && !game.over) this.endGame("finished");
    // Forge keeps the open prompt when a vote ends without a restore, so no new one follows.
    if (voteBefore?.status.type === "pending" && vote?.status.type !== "pending" && !restored)
      this.answerTrivial();
  }

  promptArrived(game, prompt, received = Date.now()) {
    if (game.over) return;
    if (prompt.input.type === "gameOver") {
      if (!game.over) this.endGame("finished");
      return;
    }
    // Every seat acknowledges the opening roll, whoever it names as the decider.
    const shared = prompt.input.type === "diceRolled";
    if (!shared && prompt.decidingPlayerId && prompt.decidingPlayerId !== game.slot) {
      this.misdelivered++;
      this.log("discarded a prompt for another seat");
      return;
    }
    const { sent, echo } = game;
    game.echo = null;
    if (echo === prompt.promptId) return;
    if (this.managed && game.answeredPrompt === prompt.promptId && sent?.outcome !== "rejected")
      return;
    const open =
      game.prompt?.promptId === prompt.promptId &&
      (!this.player || JSON.stringify(game.prompt) === JSON.stringify(prompt));
    this.settleRemembering(game, prompt, shared);
    if (sent?.promptId === prompt.promptId) {
      if (sent.sample) sent.sample.retracted = true;
      // The node repeats only prompts it holds no answer for. It sends the state first, which can
      // have confirmed a lost answer by mistake.
      if (sent.outcome !== "rejected")
        Object.assign(sent, { outcome: "notDelivered", confirmedBy: undefined });
      // Dot may have been woken for this prompt already, so its return needs its own delivery id.
      if (!open && !this.control) game.handoff = { id: randomUUID(), promptId: prompt.promptId };
    } else {
      if (sent && !sent.outcome) sent.noEffect = JSON.stringify(prompt.input) === sent.input;
      this.confirm(game, "prompt");
    }
    if (game.handoff?.promptId !== prompt.promptId) game.handoff = null;
    game.prompt = prompt;
    if (!open) {
      game.opening = (game.opening ?? 0) + 1;
      game.sample = {
        game: game.id,
        seat: game.slot,
        prompt: promptKey(game),
        opening: game.opening,
        received,
        talk: received - (game.lastTalk ?? 0) < 15000,
        mode: "operator",
      };
      this.samples.push(game.sample);
      if (this.samples.length > 2048) this.samples.shift();
    }
    this.answerTrivial();
  }

  setMode(mode) {
    if (this.apiOwned) throw new SeatError("controllerBusy", "API player owns this seat");
    if (!["full", "auto"].includes(mode)) throw new SeatError("usage", "mode is full or auto");
    this.identity.mode = mode;
    this.saveIdentity(this.identity);
    this.answerTrivial();
    this.changed();
  }

  answerTrivial() {
    const { game } = this;
    if (this.control || !game?.prompt || this.ws?.readyState !== WebSocket.OPEN) return;
    const last = game.sent;
    if (last?.outcome === "rejected" && (last.auto || last.promptId === game.prompt.promptId))
      return;
    if (last?.auto === "answer" && last.noEffect) return;
    if (last?.readback && last.promptId === game.prompt.promptId) return;
    const { promptId } = game.prompt;
    const key = this.rememberKey(game);
    const remembered =
      key && promptId > (game.lastRememberedPrompt ?? 0) && promptId > (last?.promptId ?? 0)
        ? game.remembered[key]
        : null;
    const answer = remembered
      ? trivial("answer remembered for this game", { type: "decision", value: remembered.value })
      : this.identity.mode === "auto" && (trivialAnswer(game.prompt) || poolPayment(game) || emptyCombat(game.prompt));
    if (!answer) return;
    const sheet = new CardSheet(game.faces);
    const prompt = compactPrompt(game, sheet);
    const passing = prompt.type === "chooseAction";
    try {
      const auto = remembered ? "remembered" : passing ? "pass" : "answer";
      const sent = this.submit(game, answer.output, { auto });
      if (remembered) {
        sent.rememberedKey = key;
        game.lastRememberedPrompt = promptId;
      }
      if (!sent.shared) this.checkAutoDelivery(game, sent, this.ws);
    } catch (error) {
      this.log(`left ${prompt.id} open: ${error.message}`);
      return;
    }
    if (passing) {
      game.auto.passes++;
      return;
    }
    const { id, type, source, input, names } = prompt;
    game.auto.answers.push({
      id,
      type,
      reason: answer.reason,
      ...(source ? { source: source.name } : {}),
      ...(type === "revealCards" || type === "diceRolled"
        ? { input, names, cards: sheet.list() }
        : { answer: answer.output, names }),
    });
    if (game.auto.answers.length > MAX_AUTO_ANSWERS) {
      game.auto.answers.shift();
      game.auto.dropped = (game.auto.dropped ?? 0) + 1;
    }
  }

  checkAutoDelivery(game, sent, ws) {
    setTimeout(() => {
      if (
        sent.outcome ||
        game.prompt ||
        game.sent !== sent ||
        this.ws !== ws ||
        !this.atTable(game) || this.control ||
        (sent.auto === "remembered" && !this.canRemember(game))
      )
        return;
      sent.readback = true;
      if (sent.auto === "remembered") sent.outcome = "unconfirmed";
      try {
        this.send({ type: "RequestResync" });
      } catch {
        // The socket's reconnect path owns recovery if it closed during readback.
      }
    }, COMMAND_TIMEOUT_MS).unref();
  }

  submit(game, output, { auto, controller, remember } = {}) {
    if (this.apiOwned && (!this.atTable(game) || !this.room.hosted || this.room.engine !== "Forge"))
      throw new SeatError("staleScope", "No live hosted table");
    if (this.apiOwned && !auto && controller !== this.player)
      throw new SeatError("controllerBusy", "API player owns this seat");
    if (this.control && (auto || controller !== this.control.id))
      throw new SeatError("controllerBusy", "Realtime controls this seat");
    const { promptId, input } = game.prompt;
    const action = promptAction(game.prompt, output, game.view, game.slot);
    this.send({
      type: "BroadcastState",
      state: { kind: "response", fromPlayer: game.slot, promptId, action },
    });
    const shared = input.type === "diceRolled";
    const sent = { promptId, at: Date.now(), shared, input: JSON.stringify(input), outcome: null };
    if (remember)
      game.remembering = { ...remember, promptId, sent, ws: this.ws, status: "pending" };
    if (auto) sent.auto = auto;
    else if (action.output.type === "pay" && action.output.auto) sent.payingFor = input.cardId;
    if (game.sample) {
      sent.sample = game.sample;
      sent.sample.sent = sent.at;
      if (auto) sent.sample.mode = "auto";
      if (this.control) sent.sample.mode = "realtime";
      else if (this.player?.released && !auto) sent.sample.mode = "operator";
    }
    game.sent = sent;
    if (this.managed) game.answeredPrompt = promptId;
    game.prompt = null;
    game.error = null;
    this.changed();
    return sent;
  }

  errorArrived(game, error) {
    game.error = { code: error?.code, message: error?.message };
    const { sent } = game;
    if (!sent) return;
    const { outcome } = sent;
    // The refused answer need not be the latest one: a shared roll may have been acknowledged since.
    const { remembering } = game;
    const optIn = remembering?.promptId;
    if (
      (remembering?.status === "pending" || remembering?.status === "saved") &&
      error?.code !== "stalePrompt" &&
      (error?.promptId ?? (remembering.status === "pending" && optIn)) === optIn
    ) {
      Object.assign(remembering.sent, { outcome: "rejected", error: game.error });
      this.refuseRemembered(game, remembering.key);
    }
    // Forge names the prompt that is open now. A stale answer is an earlier one than that.
    const named = error?.promptId === sent.promptId;
    if (named && error.code !== "stalePrompt" && sent.rememberedKey)
      this.refuseRemembered(game, sent.rememberedKey);
    if (error?.code === "stalePrompt") {
      if (named) {
        // The answer to the open prompt is still on its way; only the repeat of that prompt follows.
        if (!game.prompt) game.echo = sent.promptId;
        return;
      }
      this.discardRemembering(game, "rejected");
    } else if (!named && (error?.promptId != null || outcome)) return;
    const wasCleared = named && outcome && outcome !== "rejected";
    if (sent.sample) sent.sample.retracted = true;
    Object.assign(sent, { outcome: "rejected", error: game.error });
    // Voice has cleared an accepted prompt. The refusal must hand it back to Dot.
    if (wasCleared && this.control?.game === game) this.releaseController(this.control.id);
  }

  confirm(game, confirmedBy) {
    const { sent } = game;
    if (sent && !sent.outcome) {
      const acceptedAt = Date.now();
      Object.assign(sent, { outcome: "accepted", confirmedBy, acceptedAt });
      if (sent.sample) Object.assign(sent.sample, { accepted: acceptedAt, confirmedBy });
    }
  }

  status() {
    const { room, game } = this;
    const sample = game?.sample;
    // A resync deliberately clears the prompt. A lost resync response must
    // still be visible until a fresh opening or native confirmation arrives.
    const needsReadback =
      this.player && !game?.over && sample?.failed && (!sample.accepted || sample.retracted);
    return {
      name: this.name,
      phase: this.phase,
      mode: this.identity.mode,
      ...(needsReadback ? { needsReadback: true } : {}),
      ...(this.player ? { player: "API (" + (this.player.modelMode ?? "simulation") + ")" } : {}),
      ...(game && this.player?.released?.game === game.id
        ? { playerReleased: this.player.released.reason }
        : {}),
      ...(this.player?.usage ? { modelUsage: this.player.usage() } : {}),
      ...(this.reason ? { reason: this.reason } : {}),
      ...(this.misdelivered ? { misdelivered: this.misdelivered } : {}),
      room: room && roomSummary(room),
      game: game && {
        id: game.id,
        you: game.slot,
        ...(this.control ? { controller: "realtime" } : {}),
        ...(game.over ? { over: game.over, winnerId: game.view?.winnerId ?? null } : {}),
        ...(game.prompt ? { openPrompt: promptKey(game) } : {}),
        ...(game.sent ? { lastAnswer: answerSummary(game) } : {}),
        ...(game.remembering ? { remembering: rememberingSummary(game.remembering) } : {}),
      },
    };
  }

  snapshot(brief, showPrompt = true, since) {
    const { game } = this;
    const { room: _room, name: _name, ...status } = this.status();
    const auto = game?.auto;
    const sheet = new CardSheet(game?.faces);
    const prompt = showPrompt && game?.prompt ? this.presentPrompt(game, sheet) : null;
    if (prompt) game.sample.seen ??= Date.now();
    const view =
      brief || !game?.view ? null : compactView(game.view, game.slot, false, undefined, sheet);
    const base = view && game.replies.get(since);
    const cards = sheet.list();
    if (view) this.rememberReply(game, view, cards, base);
    return {
      ...status,
      ...(auto?.passes || auto?.answers.length ? { auto } : {}),
      ...(game?.view ? { revision: revisionOf(game) } : {}),
      ...(base ? { since } : {}),
      ...(game
        ? { cards: base ? cards.filter((card) => !base.faces.has(faceName(card))) : cards }
        : {}),
      prompt,
      ...(base ? { changes: viewChanges(base.view, view) } : view ? { view } : {}),
    };
  }

  rememberReply({ replies, ...game }, view, cards, base) {
    const revision = revisionOf(game);
    const earlier = replies.get(revision);
    const faces = [...(base?.faces ?? []), ...cards.map(faceName)];
    // Prompts bring faces of their own, so of several replies with one revision only common faces count.
    replies.set(revision, {
      view,
      faces: new Set(earlier ? faces.filter((name) => earlier.faces.has(name)) : faces),
    });
    if (replies.size > REPLIES_KEPT) replies.delete(replies.keys().next().value);
  }

  async command(message, check, label, phase = "online") {
    const ws = this.ws;
    const interrupted = () => this.ws !== ws || this.phase !== phase;
    this.relayError = null;
    this.send(message);
    const done = await this.until(
      () => this.relayError || interrupted() || check(),
      COMMAND_TIMEOUT_MS,
    );
    if (this.relayError) throw new SeatError(this.relayError.code, this.relayError.message);
    if (interrupted() || !done || !check())
      throw new SeatError("unconfirmed", `The relay did not confirm ${label}`);
  }

  me() {
    return this.room?.players.find((player) => player.username === this.name);
  }

  requireRoom() {
    if (!this.room) throw new SeatError("noRoom", "The seat is at no table");
    return this.room;
  }

  requireGame(id) {
    if (!this.game) throw new SeatError("noGame", "No game is running at this seat");
    if (id !== undefined && id !== this.game.id)
      throw new SeatError("staleGame", `The current game is ${this.game.id}`);
    return this.game;
  }

  scopedGame({ game: id, seat }) {
    const game = this.game;
    if (
      !game ||
      id !== game.id ||
      seat !== game.slot ||
      this.room?.room_id !== game.roomId ||
      this.phase === "failed" ||
      this.phase === "loggedOut"
    )
      throw new SeatError("staleScope", "This game and seat are not bound to the connection");
    return game;
  }

  context(input, includeJournal = true) {
    const game = this.scopedGame(input);
    const { view } = game;
    const live = this.phase === "online" && !game.over;
    const faceDown = faceDownIds(view, game.slot, live ? game.prompt : null);
    const clean = withoutConcealedNames(view, game.slot, live ? game.prompt : null, faceDown);
    const sheet = new CardSheet(game.faces);
    const board = view ? compactView(view, game.slot, true, faceDown, sheet) : null;
    if (board) board.stack = clean(board.stack);
    const readable = (zone) =>
      zone.cards
        .filter((card) => card.visibility === "visible" && !isConcealed(card, faceDown, game.slot))
        .map((card) => compactCard(card, sheet));
    const zones = live ? (view?.zones ?? []) : [];
    const own = (zone) => zone.ownerId === game.slot && zone.zone === "hand";
    const hand = zones.filter(own).flatMap(readable);
    // Forge alone decides what this seat may still know of a hidden zone. It forgets a revealed
    // hand card once the card could have changed places unseen.
    const known = zones
      .filter((zone) => ["hand", "library"].includes(zone.zone) && !own(zone))
      .flatMap((zone) =>
        readable(zone).map((card) => ({ zone: zone.zone, ...card, ownerId: zone.ownerId })),
      );
    const prompt = live && game.prompt ? clean(this.presentPrompt(game, sheet, faceDown)) : null;
    return {
      game: game.id,
      seat: game.slot,
      phase: this.phase,
      over: game.over,
      ...(view ? { revision: revisionOf(game) } : {}),
      cards: sheet.list(),
      view: board,
      hand,
      ...(known.length ? { known } : {}),
      prompt,
      ...(includeJournal ? { journal: {
        ...journalPage(game, input.cursor, input.limit),
        ...(game.over && !input.cursor ? { chat: tableLog(game) } : {}),
      } } : {}),
    };
  }

  unrankedHostedGame(game) {
    return (
      this.room?.room_id === game.roomId &&
      this.room.status === "InGame" &&
      this.room.hosted === true &&
      this.room.engine === "Forge" &&
      this.room.ranked?.enabled === false
    );
  }

  availableController(input) {
    if (this.apiOwned) throw new SeatError("controllerBusy", "API player owns this seat");
    const game = this.scopedGame(input);
    if (this.phase !== "online" || game.over || !this.unrankedHostedGame(game))
      throw new SeatError(
        "controllerUnavailable",
        "Realtime requires a live unranked hosted Forge seat",
      );
    if (this.control) throw new SeatError("controllerBusy", "Realtime already controls this seat");
    return game;
  }

  claimController(input) {
    const game = this.availableController(input);
    const expiresAt = Math.min(input.expiresAt, Date.now() + MAX_CONTROL_MS);
    if (!Number.isSafeInteger(expiresAt) || expiresAt <= Date.now())
      throw new SeatError("controllerUnavailable", "The controller reservation has expired");
    const id = randomUUID();
    this.discardRemembering(game, "seatLost");
    const timer = setTimeout(() => this.releaseController(id), expiresAt - Date.now()).unref();
    this.control = { game, id, timer, expiresAt };
    this.changed();
    return { id, expiresAt };
  }

  releaseController(id) {
    if (!this.control || this.control.id !== id) return;
    const { game, timer } = this.control;
    clearTimeout(timer);
    this.control = null;
    game.handoff = { id: randomUUID(), promptId: game.prompt?.promptId ?? game.sent?.promptId };
    this.attendedUntil = 0;
    if (this.game === game && this.phase === "online" && this.unrankedHostedGame(game))
      this.answerTrivial();
    this.changed();
  }

  controlledGame(input) {
    const game = this.scopedGame(input);
    if (
      !this.control ||
      this.control.id !== input.controller ||
      this.control.game !== game ||
      this.control.expiresAt <= Date.now()
    )
      throw new SeatError("staleController", "This controller no longer owns the seat");
    return game;
  }

  async controllerDecision(input, caller) {
    while (!caller.gone) {
      const game = this.controlledGame(input);
      const prompt = game.prompt ? promptKey(game) : null;
      if (prompt && game.opening !== input.after) return { prompt, opening: game.opening };
      await this.nextChange();
    }
    return null;
  }

  async listRooms(phase) {
    this.rooms = null;
    await this.command({ type: "ListRooms" }, () => this.rooms, "the table list", phase);
    return this.rooms;
  }

  async decks() {
    const data = this.relay
      ? JSON.parse(readFileSync(this.decksFile, "utf8"))
      : await (await this.siteFetch("/personal-decks.json")).json();
    return data.decks.map((entry) => entry.deck);
  }

  async join(wanted, password) {
    let roomId = this.rooms?.find((room) => room.room_id === wanted)?.room_id;
    if (!roomId) {
      const rooms = await this.listRooms();
      const matches = rooms.filter((room) => room.room_id === wanted || room.room_name === wanted);
      if (matches.length !== 1)
        throw new SeatError(
          matches.length ? "ambiguousRoom" : "unknownRoom",
          "Name one table by its id",
          rooms.map(roomSummary),
        );
      roomId = matches[0].room_id;
    }
    if (this.room?.room_id === roomId) return;
    if (this.room) throw new SeatError("alreadySeated", `Leave ${this.room.room_name} first`);
    await this.command(
      { type: "JoinRoom", room_id: roomId, as_bot: false, ...(password ? { password } : {}) },
      () => this.room?.room_id === roomId,
      "the seat",
    );
  }

  async findDecks(names) {
    const decks = await this.decks();
    return names.map((name) => {
      const matches = decks.filter((deck) => deck.name.toLowerCase() === name.toLowerCase());
      if (matches.length !== 1)
        throw new SeatError("unknownDeck", `Use a name from the deck list, not ${name}`);
      return matches[0];
    });
  }

  async selectDeck(wanted) {
    this.requireRoom();
    const [deck] = await this.findDecks([wanted]);
    return this.applyDeck(deck);
  }

  async applyDeck(deck) {
    await this.command(
      {
        type: "SetDeckSelection",
        deck_name: deck.name,
        deck,
        commander_name: deck.commanders?.[0]?.identity.name ?? null,
      },
      () => this.me()?.selected_deck_name === deck.name,
      "the deck",
    );
  }

  // A seat that says it is ready while its player cannot decide would hold up the next game.
  requirePlayer() {
    const stopped = this.player?.usage?.().stopped;
    if (stopped)
      throw new SeatError(
        "playerStopped",
        `The API player stopped: ${stopped}. Leave the table, or serve this seat again`,
      );
  }

  resumePlayer(input) {
    const game = this.scopedGame(input);
    if (this.player?.released?.game !== game.id)
      throw new SeatError("notReleased", "No API player has released this game");
    if (this.control) throw new SeatError("controllerBusy", "Realtime controls this seat");
    if (!this.atTable(game)) throw new SeatError("staleScope", "No live table");
    this.player.resume(game);
  }

  async setReady(ready) {
    const room = this.requireRoom();
    if (ready) this.requirePlayer();
    if (ready && this.player && room.status === "Lobby" && !this.me()?.selected_deck_name) {
      const ws = this.ws;
      const name = "Hakbal of the Surging Soul";
      const [deck] = await this.findDecks([name]);
      if (
        this.ws !== ws ||
        this.room?.room_id !== room.room_id ||
        this.room.status !== "Lobby" ||
        !this.me() ||
        this.me().selected_deck_name
      )
        throw new SeatError("staleScope", "Lobby changed while selecting the deck");
      await this.applyDeck(deck);
      if (
        this.room?.room_id !== room.room_id ||
        this.room.status !== "Lobby" ||
        this.me()?.selected_deck_name !== name
      )
        throw new SeatError("staleScope", "Check this seat's deck before readying");
    }
    await this.command(
      { type: "SetReady", ready },
      () => this.me()?.ready === ready || this.room?.status === "InGame",
      "readiness",
    );
  }

  async setFormat(format) {
    this.requireRoom();
    await this.command(
      { type: "SetFormat", format },
      () => this.room?.format === format,
      "the format",
    );
  }

  // The table's own server plays these bots, so they do not depend on any player's device.
  async setBots(names, provider = "forge") {
    const { players, max_players: limit, status, format, room_id: roomId } = this.requireRoom();
    if (!["forge", "manabot"].includes(provider))
      throw new SeatError("usage", "Bot provider is forge or manabot");
    if (
      provider === "manabot" &&
      (this.room.hosted !== true ||
        this.room.engine !== "Forge" ||
        this.room.ranked?.enabled !== false)
    )
      throw new SeatError(
        "controllerUnavailable",
        "ManaBot selection requires an unranked hosted Forge lobby",
      );
    const humans = players.filter((player) => !player.is_bot);
    const controller = humans.find((player) => player.connected);
    if (controller?.username !== this.name)
      throw new SeatError("notHost", `${controller?.username ?? "Nobody"} runs this table`);
    if (status !== "Lobby") throw new SeatError("notInLobby", "The game has started");
    if (names.length && format === "Any")
      throw new SeatError("formatNotChosen", "Set the format first");
    if (names.length > limit - humans.length)
      throw new SeatError("tableFull", `Only ${limit - humans.length} seats are free`);
    const decks = (await this.findDecks(names)).map((deck) => ({
      deckName: deck.name,
      deck,
      commanderName: deck.commanders?.[0]?.identity.name ?? null,
    }));
    const earlier = new Set(players.filter((player) => player.is_bot).map((bot) => bot.username));
    await this.command(
      {
        type: "BroadcastState",
        state: {
          kind: "roomRelay",
          protocol: "self-hosted-node",
          version: 1,
          messageId: randomUUID(),
          roomId,
          payload: decks.length
            ? { type: "spawnBot", decks, forgeAi: provider === "forge" }
            : { type: "removeBot" },
        },
      },
      () => {
        const bots = this.room?.players.filter((player) => player.is_bot) ?? [];
        return (
          bots.length === decks.length &&
          bots.every((bot) => bot.ready && bot.selected_deck_name && !earlier.has(bot.username))
        );
      },
      "the bots",
    );
    this.manabots =
      provider === "manabot"
        ? this.room.players.filter((player) => player.is_bot).map((bot) => bot.username)
        : [];
  }

  async setRanked(enabled) {
    if (!this.requireRoom().ranked)
      throw new SeatError("unsupported", "This table keeps no ranked record");
    if (enabled && this.room.players.some(({ username }) => this.manabots?.includes(username)))
      throw new SeatError("controllerUnavailable", "Remove the ManaBots before a ranked game");
    await this.command(
      { type: "SetRanked", enabled },
      () => this.room?.ranked?.enabled === enabled,
      "the ranked setting",
    );
  }

  async rankedRecord() {
    this.record = null;
    await this.command({ type: "GetRankedRecord" }, () => this.record, "the ranked record");
    return this.record;
  }

  async start() {
    this.requireRoom();
    this.requirePlayer();
    const before = this.game?.id;
    await this.command(
      { type: "StartGame" },
      () => this.game && this.game.id !== before,
      "the start",
    );
  }

  async leave() {
    this.requireRoom();
    this.relayError = null;
    this.send({ type: "LeaveRoom" });
    this.setRoom(null);
    this.game = null;
    const rooms = await this.listRooms();
    if (rooms.some((room) => this.sitsIn(room)))
      throw new SeatError("unconfirmed", "The relay still lists the seat");
  }

  rematch(gameId) {
    this.requirePlayer();
    const game = this.requireGame(gameId);
    if (this.room?.status !== "Finished")
      throw new SeatError("notFinished", "The table offers no rematch now");
    return this.command(
      { type: "SetRematchIntent", game_id: game.id, intent: "Ready" },
      () =>
        this.game.id !== game.id ||
        this.room?.rematch?.players?.some(
          (player) => player.username === this.name && player.intent === "Ready",
        ),
      "the rematch",
    );
  }

  async concede(gameId) {
    const game = this.requireGame(gameId);
    if (game.over) throw new SeatError("gameOver", "The game is over");
    this.send({
      type: "BroadcastState",
      state: { kind: "directive", fromPlayer: game.slot, directive: { type: "concede" } },
    });
    const conceded = () =>
      game.over ||
      game.view?.players.find((player) => player.id === game.slot)?.status === "conceded";
    if (!(await this.until(conceded, COMMAND_TIMEOUT_MS)))
      throw new SeatError("unconfirmed", "The engine did not confirm the concession");
  }

  // Resolves when no game has run and no command has come for idleMs.
  async sessionEnd(idleMs) {
    let since = Date.now();
    for (;;) {
      if (this.managed && this.phase === "failed") return;
      if ((this.room?.status === "InGame" && !(this.managed && this.game?.over)) || this.callers.size) {
        await this.nextChange();
        since = Date.now();
        continue;
      }
      const left = Math.max(since, this.commandAt) + idleMs - Date.now();
      if (left <= 0) return;
      await this.nextChange(left);
    }
  }

  // What the other players said since the last wait or answer reply.
  unreadTalk(game = this.game) {
    const lines = game?.chat ?? [];
    return lines.slice(lines.indexOf(game?.chatRead) + 1).filter(({ from }) => from !== this.name);
  }

  mention(game = this.game) {
    if (!this.atTable(game) || this.apiOwned) return null;
    const open = this.unreadTalk(game).filter((line) => !game.expired?.has(line));
    return open.findLast((line) => addresses(line, this.name)) ?? null;
  }

  // What happened since the last wait or answer reply that carried a log.
  news(brief) {
    const { game } = this;
    const chat = this.unreadTalk();
    if (chat.length) game.chatRead = game.chat.at(-1);
    return { ...(chat.length ? { chat } : {}), ...this.newLog(brief) };
  }

  newLog(brief) {
    const { game } = this;
    if (brief || !game?.view) return {};
    const total = Number(game.view.chronicle?.at(-1)?.entries.at(-1)?.id ?? 0);
    const log = gameLog(game.view, Math.min(game.logRead ?? 0, total), NEWS_LIMIT);
    game.logRead = total;
    return log.entries.length ? { log } : {};
  }

  async wait({ timeoutMs, change, brief, since }) {
    const started = performance.now();
    const before = change && JSON.stringify([this.status(), this.game?.viewText]);
    const ready = () =>
      (this.game?.prompt && !this.control) ||
      this.mention() ||
      this.phase === "failed" ||
      this.phase === "loggedOut" ||
      this.game?.over ||
      (change && JSON.stringify([this.status(), this.game?.viewText]) !== before);
    const reached = await this.until(ready, timeoutMs);
    return {
      timedOut: !reached,
      timing: { waitMs: Math.round(performance.now() - started) },
      ...this.snapshot(brief, !this.control, since),
      ...this.news(brief),
    };
  }

  attended(caller, prompt) {
    if (!this.callers.delete(caller)) return;
    this.attendedUntil = Date.now() + (prompt ? DECIDING_MS : BETWEEN_CALLS_MS);
    this.changed();
  }

  // The open decision that nobody attends to: no wait or answer call is pending or has just ended.
  // Without one, a player's line to this seat counts instead.
  // The decision `after` was reported before; it counts again only if it is still open in againInMs.
  async unattended({ after, afterScope, againInMs }, caller) {
    const againAt = againInMs === undefined ? Infinity : Date.now() + againInMs;
    while (!caller.gone) {
      const { game, stranded } = this;
      const open = game?.prompt ? promptKey(game) : null;
      const mention = open ? null : this.mention(game);
      const prompt = stranded
        ? promptKey(game, "offline")
        : (open ?? (mention && promptKey(game, `chat-${mention.at}`)));
      const handoff =
        stranded ??
        (open && game.handoff?.promptId === game.prompt.promptId ? game.handoff.id : null);
      let left;
      const repeat =
        prompt === after &&
        (afterScope
          ? afterScope.game === game?.id &&
            afterScope.seat === game?.slot &&
            (!handoff || afterScope.handoff === handoff)
          : !handoff);
      const from = repeat ? againAt : 0;
      if (
        prompt &&
        (stranded || this.phase === "online") &&
        !this.control &&
        !this.apiOwned &&
        from < Infinity &&
        !this.callers.size
      ) {
        left = Math.max(this.attendedUntil, from) - Date.now();
        if (left <= 0) {
          if (open) game.sample[repeat ? "rescued" : "woken"] ??= Date.now();
          return { game: game.id, seat: game.slot, prompt, ...(handoff ? { handoff } : {}) };
        }
      }
      await this.nextChange(left);
    }
    return null;
  }

  async answer(input) {
    const { prompt: key, output, waitMs, brief, since, controller, remember } = input;
    if (remember !== undefined && typeof remember !== "boolean")
      throw new SeatError("invalidAnswer", "remember must be a boolean");
    const game = controller
      ? this.controlledGame(input)
      : remember
        ? this.scopedGame(input)
        : this.requireGame();
    if (!controller && this.control)
      throw new SeatError("controllerBusy", "Realtime controls this seat");
    if (game.over) throw new SeatError("gameOver", "The game is over");
    const open = game.prompt ? promptKey(game) : null;
    if (!open || key !== open) {
      const repeated = game.sent && key === promptKey(game, game.sent.promptId);
      throw new SeatError(
        repeated ? "duplicateAnswer" : "stalePrompt",
        repeated ? "This prompt is already answered" : "This prompt is not open",
        { openPrompt: open },
      );
    }
    const choice =
      remember &&
      this.rememberKey(game) &&
      output?.type === "decision" &&
      typeof output.value === "boolean" &&
      makeRememberedAnswer(game.prompt, output.value);
    if (remember && !choice)
      throw new SeatError("cannotRemember", "This decision cannot be remembered");
    const ws = this.ws;
    const interrupted = () => this.ws !== ws || this.game !== game || this.phase !== "online";
    const answeredKey = rememberedAnswerKey(game.prompt);
    const sent = this.submit(game, output, { controller, remember: choice });
    const { remembering } = game;
    if (!remember) {
      if (answeredKey === remembering?.key && output.value !== remembering.answer.value)
        this.discardRemembering(game, "superseded");
      else if (remembering?.status !== "pending") game.remembering = null;
    }
    const { shared } = sent;
    game.auto = { passes: 0, answers: [] };
    if (!shared && !(await this.until(() => sent.outcome || interrupted(), COMMAND_TIMEOUT_MS)) &&
        !sent.outcome && !controller && !interrupted() && game.sent === sent && !game.prompt && !game.over) {
      // Only a native replay can reopen a lost answer. Never send it twice on a timeout.
      this.send({ type: "RequestResync" });
    }
    const elapsedMs = Date.now() - sent.at;
    if (controller) {
      const { prompt, outcome } = answerSummary(game, sent);
      return { answer: { prompt, outcome } };
    }
    const waitStarted = performance.now();
    if (!interrupted() && (shared || sent.outcome === "accepted") && waitMs > elapsedMs)
      await this.until(() => game.prompt || game.over || interrupted(), waitMs - elapsedMs);
    const result = { ...answerSummary(game, sent), elapsedMs };
    if (remember)
      Object.assign(result, {
        remembered: remembering.status === "saved",
        rememberStatus: remembering.status,
      });
    const timing = {
      nativeAckMs: sent.outcome === "accepted" ? sent.acceptedAt - sent.at : null,
      waitMs: Math.round(performance.now() - waitStarted),
    };
    return {
      answer: result,
      timing,
      ...this.snapshot(brief, !this.control, since),
      ...this.news(brief),
    };
  }

  card(id) {
    const game = this.requireGame();
    const card = visibleCards(game.view, game.prompt).get(id);
    if (!card) throw new SeatError("unknownCard", "No visible card has this id");
    const { cosmetics: _cosmetics, visibility: _visibility, ...data } = card;
    return data;
  }
}

function answerSummary(game, sent = game.sent) {
  return {
    prompt: promptKey(game, sent.promptId),
    outcome: sent.outcome ?? (sent.shared ? "awaitingOtherSeats" : "unconfirmed"),
    ...(sent.confirmedBy ? { confirmedBy: sent.confirmedBy } : {}),
    ...(sent.noEffect ? { noEffect: true } : {}),
    ...(sent.error ? { error: sent.error } : {}),
  };
}

function roomSummary(room) {
  return {
    id: room.room_id,
    name: room.room_name,
    status: room.status,
    format: room.format,
    passwordProtected: room.password_protected,
    ...(room.ranked ? { ranked: rankedSummary(room.ranked) } : {}),
    seats: `${room.players.length}/${room.max_players}`,
    players: room.players.map((player) => ({
      name: player.username,
      ready: player.ready,
      connected: player.connected,
      bot: player.is_bot,
      deckSelected: Boolean(player.selected_deck_name),
    })),
  };
}

// "off" by choice, "counts", or the reason why the game would not count.
function rankedSummary({ enabled, blocked }) {
  return enabled ? (blocked ?? "counts") : "off";
}

const COMMANDS = {
  timings: (seat) => seat.timings(),
  talk: (seat, input) => seat.talk(input),
  status: (seat) => seat.status(),
  login: async (seat, { secret }) => {
    if (typeof secret !== "string" || !secret) throw new SeatError("noSecret", "Empty secret");
    await seat.login(secret);
    await seat.until(() => seat.rooms, COMMAND_TIMEOUT_MS);
    return { ...seat.status(), rooms: seat.rooms?.map(roomSummary) ?? [] };
  },
  rooms: async (seat) => (await seat.listRooms()).map(roomSummary),
  decks: async (seat) => (await seat.decks()).map((deck) => deck.name),
  join: async (seat, { room, password }) => {
    await seat.join(room, password);
    return seat.status();
  },
  deck: async (seat, { deck }) => {
    await seat.selectDeck(deck);
    return seat.status();
  },
  ready: async (seat) => {
    await seat.setReady(true);
    return seat.status();
  },
  unready: async (seat) => {
    await seat.setReady(false);
    return seat.status();
  },
  format: async (seat, { format }) => {
    await seat.setFormat(format);
    return seat.status();
  },
  bots: async (seat, { decks, provider }) => {
    await seat.setBots(decks, provider);
    return seat.status();
  },
  start: async (seat) => {
    await seat.start();
    return seat.status();
  },
  ranked: async (seat, { ranked }) => {
    if (!["on", "off"].includes(ranked)) throw new SeatError("usage", "ranked is on or off");
    await seat.setRanked(ranked === "on");
    return seat.status();
  },
  record: (seat) => seat.rankedRecord(),
  mode: (seat, { mode }) => {
    seat.setMode(mode);
    return seat.status();
  },
  leave: async (seat) => {
    await seat.leave();
    return seat.status();
  },
  rematch: async (seat, { game }) => {
    await seat.rematch(game);
    return seat.status();
  },
  resume: (seat, input) => {
    seat.resumePlayer(input);
    return seat.status();
  },
  concede: async (seat, { game }) => {
    await seat.concede(game);
    return seat.status();
  },
  view: (seat) => seat.snapshot(false),
  log: (seat, { since }) => gameLog(seat.requireGame().view, since),
  context: (seat, input) => seat.context(input),
  controllerCheck: (seat, input) => Boolean(seat.availableController(input)),
  controllerClaim: (seat, input) => seat.claimController(input),
  controllerRelease: (seat, { controller }) => seat.releaseController(controller),
  controllerDecision: (seat, input, caller) => seat.controllerDecision(input, caller),
  controllerContext: (seat, input) => {
    const game = seat.controlledGame(input);
    if (input.publicOnly) {
      const view = game.view;
      if (!view) return { public: null };
      return { public: publicTable(view, {
        name: seat.name, line: null, turn: view.turn, step: view.step,
        players: view.players.map(({ name, life }) => ({ name, life })), messages: [],
      }, game.slot) };
    }
    return seat.context(input);
  },
  card: (seat, { card }) => seat.card(card),
  wait: (seat, request) => seat.wait(request),
  answer: (seat, request) => seat.answer(request),
  remembered: (seat, request) => seat.remembered(request),
  forget: (seat, request) => seat.forget(request),
  unattended: (seat, request, caller) => seat.unattended(request, caller),
};

export function stateDirectory(path) {
  mkdirSync(path, { recursive: true, mode: 0o700 });
  const info = lstatSync(path);
  if (!info.isDirectory() || info.uid !== process.getuid())
    throw new SeatError("stateDirectory", `${path} is not a private directory of this user`);
  chmodSync(path, 0o700);
  return {
    socket: join(path, "seat.sock"),
    identity: join(path, "identity.json"),
    chat: join(path, "last-table-chat.json"),
  };
}

function savePrivate(path, value) {
  const temporary = `${path}.${randomUUID()}`;
  writeFileSync(temporary, JSON.stringify(value), { mode: 0o600, flag: "wx" });
  renameSync(temporary, path);
}

function loadIdentity(path, name) {
  const identity = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : {};
  if (identity.name && name && identity.name !== name)
    throw new SeatError("identityMismatch", `This state directory belongs to ${identity.name}`);
  const result = {
    name: identity.name ?? name,
    device: identity.device ?? randomBytes(24).toString("base64url"),
    roomId: identity.roomId ?? null,
    mode: identity.mode ?? "full",
    ...(identity.binding ? { binding: identity.binding } : {}),
  };
  if (!result.name) throw new SeatError("usage", "serve needs --name the first time");
  if (!identity.device) savePrivate(path, result);
  return result;
}

export function request(socketPath, payload, signal) {
  const started = performance.now();
  return new Promise((done, fail) => {
    const socket = createConnection({ path: socketPath, signal });
    let text = "";
    socket.setEncoding("utf8");
    socket.on("connect", () => socket.write(`${JSON.stringify(payload)}\n`));
    socket.on("data", (chunk) => (text += chunk));
    socket.on("end", () => {
      try {
        const reply = JSON.parse(text);
        if (reply.result?.timing)
          reply.result.timing.ipcMs = Math.round(performance.now() - started);
        done(reply);
      } catch {
        fail(new SeatError("noAnswer", "The seat process ended without an answer"));
      }
    });
    socket.on("error", (error) =>
      fail(
        ["ENOENT", "ECONNREFUSED"].includes(error.code)
          ? new SeatError("notServing", "The seat process is not running; use serve")
          : error,
      ),
    );
  });
}

const failure = (error) => ({
  ok: false,
  error: {
    code: error.code ?? "internal",
    message: error instanceof SeatError ? error.message : "Unexpected failure",
    ...(error.detail ? { detail: error.detail } : {}),
  },
});

async function serve(paths, options) {
  process.umask(0o077);
  if (existsSync(paths.socket)) {
    const running = await request(paths.socket, { command: "status" }).then(
      () => true,
      (error) => error.code !== "notServing",
    );
    if (running) throw new SeatError("alreadyServing", "This seat already has a process");
    unlinkSync(paths.socket);
  }
  const idleMs = Number(options["idle-exit"]) * 60_000;
  if (options["idle-exit"] !== undefined && !(idleMs > 0))
    throw new SeatError("usage", "--idle-exit needs minutes");
  if (options.relay && !options.decks) throw new SeatError("usage", "--relay needs --decks FILE");
  const identity = loadIdentity(paths.identity, options.name);
  const seat = new Seat({
    name: identity.name,
    url: options.url ?? DEFAULT_URL,
    relay: options.relay,
    decksFile: options.decks,
    identity,
    saveIdentity: (value) => savePrivate(paths.identity, value),
    log: (line) => process.stderr.write(`${new Date().toISOString()} ${line}\n`),
  });
  if (options["managed-session"]) {
    if (!options["shared-table"] || options.url || !process.env.CREDENTIALS_DIRECTORY || !idleMs)
      throw new SeatError("usage", "Start Ada via manabrew-ada-seat.service");
    seat.readTableLog = () => existsSync(paths.chat) && JSON.parse(readFileSync(paths.chat, "utf8"));
    seat.saveTableLog = (value) => savePrivate(paths.chat, value);
    seat.managed = () => readSecret(join(process.env.CREDENTIALS_DIRECTORY, "manabrew-access"));
  }
  if (options.player === "responses") {
    const { createNativeResponsesDecider } = await import("./seat-openai.mjs");
    const provider = await createNativeResponsesDecider({
      maxRequests:
        options["model-requests"] === undefined ? undefined : Number(options["model-requests"]),
      maxRequestsPerGame:
        options["model-requests-per-game"] === undefined
          ? undefined
          : Number(options["model-requests-per-game"]),
    });
    startPlayer(seat, {
      decide: provider.decide,
      converse: provider.converse,
      modelMode: "responses",
      providerUsage: provider.usage,
      beginGame: provider.beginGame,
      resume: provider.resume,
      timeoutMs: 50_000,
      shared: options["shared-table"] === true,
    });
  }
  if (options.player === "simulation") {
    // Loopback fixture only. Do not invent actions for prompts without a fixture answer.
    startPlayer(seat, {
      decide({ prompt }) {
        const { id, input } = prompt;
        if (input.type === "chooseAction") return { prompt: id, answer: { type: "pass" } };
        if (input.type === "mulligan")
          return { prompt: id, answer: { type: "mulliganDecision", keep: true } };
        if (input.type === "chooseStartingPlayer")
          return {
            prompt: id,
            answer: { type: "chooseStartingPlayerDecision", playerId: input.playerIds[0] },
          };
        throw new SeatError("noFixture", "Unsupported simulated prompt");
      },
      converse({ line, turn, players }) {
        if (line) return "@" + line.from + " Wir sind in Zug " + turn + ".";
        const alive = players.filter((p) => p.life > 0);
        return alive.length
          ? "Zug " + turn + ": Noch " + alive.length + " Spieler mit Lebenspunkten."
          : null;
      },
    });
  }
  const server = createServer({ allowHalfOpen: true }, (socket) => {
    let text = "";
    let handled = false;
    socket.setEncoding("utf8");
    const caller = { gone: false };
    const left = () => {
      caller.gone = true;
      seat.attended(caller);
      seat.changed();
    };
    socket.on("error", () => {});
    socket.on("end", left);
    socket.on("close", left);
    socket.on("data", async (chunk) => {
      text += chunk;
      if (handled || !text.includes("\n")) return;
      handled = true;
      const started = performance.now();
      let reply;
      let stop = false;
      try {
        const { command, ...payload } = JSON.parse(text);
        stop = command === "stop";
        if (seat.managed && command === "login")
          throw new SeatError("managed", "Login belongs to the service");
        if (!stop && !Object.hasOwn(COMMANDS, command))
          throw new SeatError("unknownCommand", "Unknown command");
        if (command === "wait" || (command === "answer" && !payload.controller))
          seat.callers.add(caller);
        if (
          !["unattended", "context", "talk", "timings"].includes(command) &&
          !(seat.managed && ["status", "rooms"].includes(command)) &&
          !command.startsWith("controller")
        )
          seat.commandAt = Date.now();
        const result = stop ? "stopped" : await COMMANDS[command](seat, payload, caller);
        if (result?.timing) result.timing.seatMs = Math.round(performance.now() - started);
        reply = { ok: true, result };
      } catch (error) {
        reply = failure(error);
      }
      seat.attended(caller, reply.result?.prompt);
      socket.end(`${JSON.stringify(reply)}\n`, () => stop && shutdown());
    });
  });
  function shutdown(code = 0) {
    server.close();
    process.exit(code);
  }
  if (!seat.managed) {
    for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, () => shutdown());
  }
  await new Promise((done, fail) => server.once("error", fail).listen(paths.socket, done));
  chmodSync(paths.socket, 0o600);
  if (seat.managed) {
    try {
      try {
        await seat.login(seat.managed());
      } catch (error) {
        const binding = identity.binding;
        if (!binding || binding.finished ||
            ["relayRefused", "loginRefused", "loginRequired", "seatLost"].includes(error.code)) throw error;
        // Hold one process through an outage even when the previous process died offline.
        seat.heldMs = binding.heldMs ?? 0;
        seat.setPhase("reconnecting");
        await seat.reconnect();
        if (seat.phase !== "online") throw new SeatError("seatLost", "Recovery ended");
      }
      execFileSync("/run/current-system/sw/bin/systemd-notify", ["--ready"]);
    } catch (error) {
      seat.log("managed login failed: " + (error instanceof SeatError ? error.code : "transport"));
      shutdown(["relayRefused", "loginRefused", "loginRequired", "seatLost"].includes(error.code) ? 78 : 1);
    }
  }
  seat.log(`serving ${identity.name}`);
  if (options["idle-exit"] === undefined) return;
  await seat.sessionEnd(idleMs);
  if (seat.phase === "online" && seat.room && seat.room.status !== "InGame")
    await seat.leave().catch(() => {});
  seat.log("session over");
  shutdown();
}

const FLAGS = { "managed-session": false, change: false, brief: false, remember: false, "shared-table": false };

function parseArguments(argv) {
  const options = {};
  const words = [];
  for (let index = 0; index < argv.length; index++) {
    const word = argv[index];
    if (!word.startsWith("--")) words.push(word);
    else {
      const name = word.slice(2);
      if (name in FLAGS) options[name] = true;
      else if (index + 1 < argv.length) options[name] = argv[++index];
      else throw new SeatError("usage", `${word} needs a value`);
    }
  }
  return { options, words };
}

function seconds(value, fallback) {
  const number = value === undefined ? fallback : Number(value);
  if (!Number.isFinite(number) || number < 0 || number > 3600)
    throw new SeatError("usage", "Seconds must be from 0 to 3600");
  return number * 1000;
}

const readSecret = (path) => readFileSync(path, "utf8").replace(/\r?\n$/, "");

function commandPayload(command, words, options) {
  const [first, second] = words;
  const need = (value, label) => {
    if (value === undefined) throw new SeatError("usage", `${command} needs ${label}`);
    return value;
  };
  const { brief = false, change = false, since } = options;
  switch (command) {
    case "talk":
      return { game: need(first, "game"), seat: need(second, "seat"), text: words[2] };
    case "login":
      return { secret: readSecret(need(first, "a file")) };
    case "join": {
      const file = options["password-file"];
      return { room: need(first, "a table"), ...(file ? { password: readSecret(file) } : {}) };
    }
    case "deck":
      return { deck: need(first, "a deck name") };
    case "format":
      return { format: need(first, "a format") };
    case "bots":
      return { decks: words, provider: options.provider };
    case "ranked":
      return { ranked: need(first, "on or off") };
    case "mode":
      return { mode: need(first, "full or auto") };
    case "card":
      return { card: need(first, "a card id") };
    case "log":
      return { since: integer(Number(options.since ?? 0), 0, Number.MAX_SAFE_INTEGER, "--since") };
    case "context":
      return {
        game: need(first, "the game id"),
        seat: need(second, "the seat id"),
        cursor: options.cursor,
        limit: options.limit === undefined ? undefined : Number(options.limit),
      };
    case "remembered":
    case "forget":
      return {
        game: need(first, "the game id"),
        seat: need(second, "the seat id"),
        ...(command === "forget" ? { key: need(words[2], "the remembered key") } : {}),
      };
    case "resume":
      return { game: need(first, "the game id"), seat: need(second, "the seat id") };
    case "rematch":
    case "concede":
      return { game: need(first, "the game id") };
    case "wait":
      return { timeoutMs: seconds(options.timeout, 25), change, brief, since };
    case "answer": {
      if (words.length !== 2) throw new SeatError("usage", "answer needs a prompt id and JSON");
      let output;
      try {
        output = JSON.parse(need(second, "a prompt id and a JSON answer"));
      } catch (error) {
        throw error instanceof SeatError
          ? error
          : new SeatError("invalidAnswer", "The answer is not valid JSON");
      }
      const remembered = options.remember
        ? { remember: true, game: need(options.game, "--game"), seat: need(options.seat, "--seat") }
        : {};
      return {
        prompt: first,
        output,
        waitMs: seconds(options.wait, 20),
        brief,
        since,
        ...remembered,
      };
    }
    default:
      return {};
  }
}

async function main() {
  const { options, words } = parseArguments(process.argv.slice(2));
  const [command, ...rest] = words;
  if (!command || command === "help") return process.stderr.write(`${USAGE}\n`);
  if (
    command === "serve" &&
    options.player !== undefined &&
    (!["simulation", "responses"].includes(options.player) ||
      !options.state ||
      options.name !== "Ada" ||
      !(options["shared-table"]
        ? options.player === "responses" && options.relay === undefined
        : /^ws:\/\/127\.0\.0\.1:\d+$/.test(options.relay ?? "")))
  )
    throw new SeatError("grantUnavailable", "No proven grant-only API route");
  if (options["shared-table"] && (command !== "serve" || !options.player))
    throw new SeatError("usage", "--shared-table belongs to serve --player responses");
  const paths = stateDirectory(
    resolve(options.state ?? join(homedir(), ".local", "state", "manabrew-seat")),
  );
  if (command === "serve") return serve(paths, options);
  if (command === "log" && (options.game !== undefined || options.seat !== undefined)) {
    const chat = existsSync(paths.chat) && JSON.parse(readFileSync(paths.chat, "utf8"));
    if (!options.game || !options.seat || chat?.game !== options.game || chat?.seat !== options.seat)
      throw new SeatError("staleScope", "No completed table chat for this game and seat");
    return process.stdout.write(`${JSON.stringify({ ok: true, result: chat })}\n`);
  }
  const reply = await request(paths.socket, {
    command,
    ...commandPayload(command, rest, options),
  });
  process.stdout.write(`${JSON.stringify(reply)}\n`);
  if (!reply.ok) process.exitCode = 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href)
  main().catch((error) => {
    process.stdout.write(`${JSON.stringify(failure(error))}\n`);
    if (process.argv.includes("--managed-session")) process.exit(78);
    process.exitCode = 1;
  });
