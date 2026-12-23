#!/usr/bin/env node
import { randomBytes } from "node:crypto";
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
import { pathToFileURL } from "node:url";

const USAGE = `Usage: seat-client.mjs [--state DIR] COMMAND

  serve --name NAME [--url https://magic.commonthing.net]
        [--relay ws://127.0.0.1:PORT --decks FILE]   hold the seat connection
  login FILE            read the access password (with --relay: the relay key) from FILE
  status | rooms | decks | view | stop
  join ROOM [--password-file FILE]
  deck NAME | ready | unready | leave
  format Commander | start                           only for the longest-seated player
  wait [--timeout S] [--change] [--brief]            until a decision is open
  card ID                                            full visible card data
  answer PROMPT JSON [--wait S] [--brief]            JSON is one of the forms in prompt.answer
  rematch GAME | concede GAME`;

const DEFAULT_URL = "https://magic.commonthing.net";
const ACCESS_COOKIE = "__Host-manabrew_access";
const COMMAND_TIMEOUT_MS = 15_000;
const KEEPALIVE_MS = 25_000;
const SILENCE_LIMIT_MS = 70_000;
const RECONNECT_DELAYS_MS = [500, 1_000, 2_000, 4_000, 8_000];
const RECONNECT_WINDOW_MS = 10 * 60_000;
const STEPS = [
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
    ],
    act: action,
    pass: (out, _input, view) => {
      const result = {};
      if (out.exhaustStack !== undefined)
        result.exhaustStack = boolean(out.exhaustStack, "exhaustStack");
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
      integer(chosenCardIds.length, input.min, input.max, "number of cards");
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

export function promptAction(prompt, output, view) {
  const rules = PROMPTS[prompt.input.type];
  if (!rules) throw invalid(`unsupported prompt type ${prompt.input.type}`);
  if (!isObject(output) || typeof output.type !== "string" || output.type === "forms")
    throw invalid("the answer must be an object with a type");
  const build = Object.hasOwn(rules, output.type) ? rules[output.type] : null;
  if (!build) throw invalid(`${output.type} does not answer ${prompt.input.type}`);
  return {
    type: prompt.input.type,
    output: { type: output.type, ...build(output, prompt.input, view) },
  };
}

function compactCard(card, withText = false) {
  const types = [...(card.supertypes ?? []), ...(card.types ?? [])].join(" ");
  const result = {
    id: card.id,
    name: card.identity?.name || (card.isFaceDown ? "Face-down card" : ""),
    ...(card.manaCost && card.manaCost !== "no cost" ? { cost: card.manaCost } : {}),
    types: card.subtypes?.length ? `${types} - ${card.subtypes.join(" ")}` : types,
  };
  if (card.power != null && card.toughness != null) result.pt = `${card.power}/${card.toughness}`;
  if (withText) result.text = card.text;
  for (const key of [
    "tapped",
    "isAttacking",
    "isFaceDown",
    "isTransformed",
    "isCopy",
    "phasedOut",
    "isPlotted",
    "isRingBearer",
  ])
    if (card[key]) result[key] = true;
  if (card.zone === "battlefield" && card.summoningSick && card.types?.includes("Creature"))
    result.summoningSick = true;
  for (const key of [
    "damage",
    "attachedTo",
    "attackTargetId",
    "attackingPlayerId",
    "effectiveManaCost",
    "commanderTax",
    "classLevel",
    "unlockedDoors",
  ])
    if (card[key]) result[key] = card[key];
  if (Object.keys(card.counters ?? {}).length) result.counters = card.counters;
  if (card.grantedKeywords?.length) result.grantedKeywords = card.grantedKeywords;
  if (card.choices?.length) result.choices = card.choices;
  if (card.identity?.isToken) result.token = true;
  if (card.ownerId !== card.controllerId) {
    result.ownerId = card.ownerId;
    result.controllerId = card.controllerId;
  }
  return result;
}

function visibleCards(view, prompt) {
  const cards = new Map();
  const walk = (value) => {
    if (Array.isArray(value)) return value.forEach(walk);
    if (!isObject(value) || value.visibility === "hidden") return;
    if (value.identity && value.id && !cards.has(value.id)) cards.set(value.id, value);
    Object.values(value).forEach(walk);
  };
  walk(view?.zones);
  walk(view?.stack?.map((item) => item.sourceCard));
  walk(prompt?.input);
  walk(prompt?.sourceCard);
  return cards;
}

export function compactView(view, slot) {
  const zonesOf = (id) => {
    const zones = {};
    for (const zone of view.zones.filter((entry) => entry.ownerId === id)) {
      const cards = zone.cards.filter((card) => card.visibility === "visible");
      const withText = zone.zone === "hand" || zone.zone === "command";
      const shown = cards.map((card) => compactCard(card, withText));
      if (zone.zone === "hand" || zone.zone === "library") {
        zones[`${zone.zone}Count`] = zone.count;
        if (shown.length) zones[zone.zone] = shown;
      } else if (zone.count) {
        zones[zone.zone] = shown;
        if (shown.length !== zone.count) zones[`${zone.zone}Count`] = zone.count;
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
    ...(view.combatAssignments?.length ? { blocks: view.combatAssignments } : {}),
    stack: view.stack.map((item) => ({
      id: item.id,
      name: item.identity?.name ?? item.sourceCard?.identity?.name,
      controllerId: item.controllerId,
      text: item.text,
      targets: item.targets,
      ...(item.isCasting ? { isCasting: true } : {}),
    })),
    players: view.players.map((player) => ({
      id: player.id,
      name: player.name,
      ...(player.id === slot ? { you: true } : {}),
      status: player.status,
      life: player.life,
      landsPlayed: `${player.landsPlayedThisTurn}/${player.maxLandPlaysPerTurn}`,
      ...(Object.keys(player.counters ?? {}).length ? { counters: player.counters } : {}),
      ...(Object.values(player.manaPool ?? {}).some(Boolean) ? { manaPool: player.manaPool } : {}),
      ...(Object.keys(player.commanderDamage ?? {}).length
        ? { commanderDamage: player.commanderDamage }
        : {}),
      ...zonesOf(player.id),
    })),
  };
}

function compactPrompt(game) {
  const { prompt, view } = game;
  const cards = visibleCards(view, prompt);
  const names = {};
  const referenced = (value) => {
    if (typeof value === "string") {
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
    if (value.identity && value.id) return compactCard(value, true);
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, compact(entry)]));
  };
  const input = compact(prompt.input);
  referenced(input);
  return {
    id: promptKey(game),
    type: prompt.input.type,
    ...(prompt.sourceCard ? { source: compactCard(prompt.sourceCard, true) } : {}),
    ...(prompt.sourceAbilityText ? { sourceAbilityText: prompt.sourceAbilityText } : {}),
    input,
    names,
    answer: PROMPTS[prompt.input.type]?.forms(prompt.input) ?? [],
  };
}

const promptKey = (game, promptId = game.prompt.promptId) => `${game.id.slice(0, 8)}-${promptId}`;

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

class Seat {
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
  }

  changed() {
    for (const wake of this.waiters) wake();
  }

  setPhase(phase, reason) {
    this.phase = phase;
    this.reason = reason;
    this.log(reason ? `${phase}: ${reason}` : phase);
    this.changed();
  }

  async until(check, timeoutMs) {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const value = check();
      if (value) return value;
      const left = deadline - Date.now();
      if (left <= 0) return null;
      await new Promise((done) => {
        const wake = () => {
          clearTimeout(timer);
          this.waiters.delete(wake);
          done();
        };
        const timer = setTimeout(wake, left);
        this.waiters.add(wake);
      });
    }
  }

  async login(secret) {
    if (this.phase === "online" || this.phase === "reconnecting") return;
    if (this.relay) this.credential = { key: secret };
    else {
      const response = await fetch(new URL("/auth/manabrew-access", this.base), {
        headers: { Authorization: `Basic ${Buffer.from(`player:${secret}`).toString("base64")}` },
        redirect: "manual",
      });
      const cookie = response.headers
        .getSetCookie()
        .map((entry) => entry.split(";")[0])
        .find((entry) => entry.startsWith(`${ACCESS_COOKIE}=`));
      if (response.status !== 303 || !cookie)
        throw new SeatError("loginRefused", `The site refused the login (${response.status})`);
      this.credential = { cookie };
    }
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
    const config = await (await this.siteFetch("/config.js")).text();
    const url = new URL("/__relay", this.base);
    url.protocol = this.base.protocol === "https:" ? "wss:" : "ws:";
    return {
      url: url.href,
      key: relayKey(config),
      headers: { Cookie: this.credential.cookie, Origin: new URL(DEFAULT_URL).origin },
    };
  }

  async connect() {
    this.setPhase(this.phase === "reconnecting" ? "reconnecting" : "connecting");
    try {
      const { url, key, headers } = await this.relayAccess();
      const ws = new WebSocket(url, { headers });
      this.ws = ws;
      this.lastMessageAt = Date.now();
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
          } else this.receive(message);
        });
        ws.addEventListener("close", () => {
          clearTimeout(timer);
          fail(new SeatError("relayClosed", "The relay closed the connection"));
          this.closed(ws);
        });
        ws.addEventListener("error", () => {});
      });
      if (!auth.success)
        throw new SeatError("relayRefused", auth.error ?? "The relay refused the seat");
      this.keepalive = setInterval(() => {
        if (Date.now() - this.lastMessageAt > SILENCE_LIMIT_MS) {
          ws.close();
          this.closed(ws);
        } else if (ws.readyState === WebSocket.OPEN) this.send({ type: "Ping" });
      }, KEEPALIVE_MS);
      this.setPhase("online");
      if (auth.reconnected) this.send({ type: "RequestResync" });
      else if (this.identity.roomId) {
        this.room = null;
        this.send({ type: "JoinRoom", room_id: this.identity.roomId, as_bot: false });
        this.send({ type: "RequestResync" });
      }
      this.send({ type: "ListRooms" });
    } catch (error) {
      const ws = this.ws;
      this.ws = null;
      ws?.close();
      if (this.phase !== "reconnecting" || ["relayRefused", "loginRequired"].includes(error.code))
        this.setPhase("failed", error.message);
      throw error;
    }
  }

  closed(ws) {
    if (this.ws !== ws) return;
    clearInterval(this.keepalive);
    this.ws = null;
    if (this.phase !== "online") return;
    if (this.game) this.game.prompt = null;
    this.setPhase("reconnecting", "connection lost");
    void this.reconnect();
  }

  async reconnect() {
    const deadline = Date.now() + RECONNECT_WINDOW_MS;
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
    if (this.phase === "reconnecting") this.setPhase("failed", "the relay stayed unreachable");
  }

  send(message) {
    if (this.ws?.readyState !== WebSocket.OPEN)
      throw new SeatError("notConnected", `The seat is ${this.phase}`);
    this.ws.send(JSON.stringify(message));
  }

  setRoom(room) {
    this.room = room;
    const roomId = room?.room_id ?? null;
    if (this.identity.roomId !== roomId) {
      this.identity.roomId = roomId;
      this.saveIdentity(this.identity);
    }
  }

  receive(message) {
    switch (message.type) {
      case "RoomList": {
        this.rooms = message.rooms;
        const seated = message.rooms.find((room) => this.sitsIn(room));
        if (seated || this.room) this.setRoom(seated ?? null);
        break;
      }
      case "RoomUpdate":
        if (this.sitsIn(message.room)) this.setRoom(message.room);
        else if (message.room.room_id === this.room?.room_id) this.setRoom(null);
        if (this.room?.status === "Lobby" && this.game && !this.game.over) this.endGame("aborted");
        break;
      case "GameStarted":
        this.gameStarted(message);
        break;
      case "GameAborted":
        if (this.game?.roomId === message.room_id && !this.game.over) this.endGame("aborted");
        this.send({ type: "ListRooms" });
        break;
      case "StateUpdate":
        this.engineMessage(message.state);
        break;
      case "SessionTakenOver":
        clearInterval(this.keepalive);
        this.ws = null;
        this.setPhase("failed", "another connection took over this seat");
        break;
      case "Error":
        this.relayError = { code: message.code, message: message.message };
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
    this.game.prompt = null;
    if (this.game.sent && !this.game.sent.outcome)
      Object.assign(this.game.sent, { outcome: "accepted", confirmedBy: "gameOver" });
  }

  gameStarted(message) {
    const index = message.player_order.indexOf(this.name);
    if (index < 0) return;
    if (this.game?.id === message.game_id) {
      this.game.prompt = null;
      return;
    }
    this.game = {
      id: message.game_id,
      roomId: message.room_id,
      slot: `player-${index}`,
      view: null,
      viewText: null,
      prompt: null,
      sent: null,
      error: null,
      over: null,
    };
  }

  engineMessage(state) {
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
    if (state.kind === "state") this.stateArrived(game, state.state.gameView);
    else if (state.kind === "prompt") this.promptArrived(game, state.prompt);
    else this.errorArrived(game, state.error);
  }

  stateArrived(game, view) {
    if (view.gameId && view.gameId !== game.id) return;
    const text = JSON.stringify(view);
    if (text === game.viewText) return;
    game.view = view;
    game.viewText = text;
    this.confirm(game, "state");
    if (view.gameOver && !game.over) this.endGame("finished");
  }

  promptArrived(game, prompt) {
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
    const sent = game.sent;
    if (sent?.promptId === prompt.promptId) {
      if (!sent.outcome) sent.outcome = "notDelivered";
    } else {
      if (sent && !sent.outcome) sent.noEffect = JSON.stringify(prompt.input) === sent.input;
      this.confirm(game, "prompt");
    }
    game.prompt = prompt;
  }

  errorArrived(game, error) {
    game.error = { code: error?.code, message: error?.message };
    if (game.sent && !game.sent.outcome)
      Object.assign(game.sent, { outcome: "rejected", error: game.error });
  }

  confirm(game, confirmedBy) {
    if (game.sent && !game.sent.outcome)
      Object.assign(game.sent, { outcome: "accepted", confirmedBy });
  }

  status() {
    const { room, game } = this;
    return {
      name: this.name,
      phase: this.phase,
      ...(this.reason ? { reason: this.reason } : {}),
      ...(this.misdelivered ? { misdelivered: this.misdelivered } : {}),
      room: room && roomSummary(room),
      game: game && {
        id: game.id,
        you: game.slot,
        ...(game.over ? { over: game.over, winnerId: game.view?.winnerId ?? null } : {}),
        ...(game.prompt ? { openPrompt: promptKey(game) } : {}),
        ...(game.sent ? { lastAnswer: answerSummary(game) } : {}),
      },
    };
  }

  snapshot(brief) {
    const { game } = this;
    const { room: _room, name: _name, ...status } = this.status();
    return {
      ...status,
      prompt: game?.prompt ? compactPrompt(game) : null,
      ...(brief || !game?.view ? {} : { view: compactView(game.view, game.slot) }),
    };
  }

  async command(message, check, label) {
    this.relayError = null;
    this.send(message);
    const done = await this.until(
      () => this.relayError || this.phase !== "online" || check(),
      COMMAND_TIMEOUT_MS,
    );
    if (this.relayError) throw new SeatError(this.relayError.code, this.relayError.message);
    if (!done || !check()) throw new SeatError("unconfirmed", `The relay did not confirm ${label}`);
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

  async listRooms() {
    this.rooms = null;
    await this.command({ type: "ListRooms" }, () => this.rooms, "the table list");
    return this.rooms;
  }

  async decks() {
    const data = this.relay
      ? JSON.parse(readFileSync(this.decksFile, "utf8"))
      : await (await this.siteFetch("/personal-decks.json")).json();
    return data.decks.map((entry) => entry.deck);
  }

  async join(wanted, password) {
    const rooms = await this.listRooms();
    const matches = rooms.filter((room) => room.room_id === wanted || room.room_name === wanted);
    if (matches.length !== 1)
      throw new SeatError(
        matches.length ? "ambiguousRoom" : "unknownRoom",
        "Name one table by its id",
        rooms.map(roomSummary),
      );
    const roomId = matches[0].room_id;
    if (this.room?.room_id === roomId) return;
    if (this.room) throw new SeatError("alreadySeated", `Leave ${this.room.room_name} first`);
    await this.command(
      { type: "JoinRoom", room_id: roomId, as_bot: false, ...(password ? { password } : {}) },
      () => this.room?.room_id === roomId,
      "the seat",
    );
  }

  async selectDeck(wanted) {
    this.requireRoom();
    const decks = (await this.decks()).filter(
      (deck) => deck.name.toLowerCase() === wanted.toLowerCase(),
    );
    if (decks.length !== 1) throw new SeatError("unknownDeck", "Use a name from the deck list");
    const [deck] = decks;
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

  async setReady(ready) {
    this.requireRoom();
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

  async start() {
    this.requireRoom();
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

  async wait({ timeoutMs, change, brief }) {
    const before = JSON.stringify([this.status(), this.game?.viewText]);
    const ready = () =>
      this.game?.prompt ||
      this.phase === "failed" ||
      this.phase === "loggedOut" ||
      this.game?.over ||
      (change && JSON.stringify([this.status(), this.game?.viewText]) !== before);
    const reached = await this.until(ready, timeoutMs);
    return { timedOut: !reached, ...this.snapshot(brief) };
  }

  async answer({ prompt: key, output, waitMs, brief }) {
    const game = this.requireGame();
    if (game.over) throw new SeatError("gameOver", "The game is over");
    const open = game.prompt ? promptKey(game) : null;
    if (key !== open) {
      const repeated = game.sent && key === promptKey(game, game.sent.promptId);
      throw new SeatError(
        repeated ? "duplicateAnswer" : "stalePrompt",
        repeated ? "This prompt is already answered" : "This prompt is not open",
        { openPrompt: open },
      );
    }
    const { promptId, input } = game.prompt;
    const shared = input.type === "diceRolled";
    const action = promptAction(game.prompt, output, game.view);
    this.send({
      type: "BroadcastState",
      state: { kind: "response", fromPlayer: game.slot, promptId, action },
    });
    const sent = { promptId, at: Date.now(), shared, input: JSON.stringify(input), outcome: null };
    game.sent = sent;
    game.prompt = null;
    game.error = null;
    if (!shared) await this.until(() => sent.outcome, COMMAND_TIMEOUT_MS);
    const elapsedMs = Date.now() - sent.at;
    const result = { ...answerSummary(game, sent), elapsedMs };
    if ((shared || sent.outcome === "accepted") && waitMs)
      await this.until(
        () => game.prompt || game.over || this.game !== game || this.phase === "failed",
        waitMs,
      );
    return { answer: result, ...this.snapshot(brief) };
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

const COMMANDS = {
  status: (seat) => seat.status(),
  login: async (seat, { secret }) => {
    if (typeof secret !== "string" || !secret) throw new SeatError("noSecret", "Empty secret");
    await seat.login(secret);
    await seat.until(() => seat.rooms, COMMAND_TIMEOUT_MS);
    return seat.status();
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
  start: async (seat) => {
    await seat.start();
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
  concede: async (seat, { game }) => {
    await seat.concede(game);
    return seat.status();
  },
  view: (seat) => seat.snapshot(false),
  card: (seat, { card }) => seat.card(card),
  wait: (seat, request) => seat.wait(request),
  answer: (seat, request) => seat.answer(request),
};

function stateDirectory(path) {
  mkdirSync(path, { recursive: true, mode: 0o700 });
  const info = lstatSync(path);
  if (!info.isDirectory() || info.uid !== process.getuid())
    throw new SeatError("stateDirectory", `${path} is not a private directory of this user`);
  chmodSync(path, 0o700);
  return { socket: join(path, "seat.sock"), identity: join(path, "identity.json") };
}

function saveIdentity(path, identity) {
  const temporary = `${path}.${process.pid}`;
  writeFileSync(temporary, JSON.stringify(identity), { mode: 0o600 });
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
  };
  if (!result.name) throw new SeatError("usage", "serve needs --name the first time");
  if (!identity.device) saveIdentity(path, result);
  return result;
}

function request(socketPath, payload) {
  return new Promise((done, fail) => {
    const socket = createConnection(socketPath);
    let text = "";
    socket.setEncoding("utf8");
    socket.on("connect", () => socket.write(`${JSON.stringify(payload)}\n`));
    socket.on("data", (chunk) => (text += chunk));
    socket.on("end", () => {
      try {
        done(JSON.parse(text));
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
  if (options.relay && !options.decks) throw new SeatError("usage", "--relay needs --decks FILE");
  const identity = loadIdentity(paths.identity, options.name);
  const seat = new Seat({
    name: identity.name,
    url: options.url ?? DEFAULT_URL,
    relay: options.relay,
    decksFile: options.decks,
    identity,
    saveIdentity: (value) => saveIdentity(paths.identity, value),
    log: (line) => process.stderr.write(`${new Date().toISOString()} ${line}\n`),
  });
  const server = createServer({ allowHalfOpen: true }, (socket) => {
    let text = "";
    let handled = false;
    socket.setEncoding("utf8");
    socket.on("error", () => {});
    socket.on("data", async (chunk) => {
      text += chunk;
      if (handled || !text.includes("\n")) return;
      handled = true;
      let reply;
      let stop = false;
      try {
        const { command, ...payload } = JSON.parse(text);
        stop = command === "stop";
        if (!stop && !Object.hasOwn(COMMANDS, command))
          throw new SeatError("unknownCommand", "Unknown command");
        reply = { ok: true, result: stop ? "stopped" : await COMMANDS[command](seat, payload) };
      } catch (error) {
        reply = failure(error);
      }
      socket.end(`${JSON.stringify(reply)}\n`, () => stop && process.kill(process.pid, "SIGTERM"));
    });
  });
  for (const signal of ["SIGTERM", "SIGINT"])
    process.on(signal, () => {
      server.close();
      process.exit(0);
    });
  await new Promise((done, fail) => server.once("error", fail).listen(paths.socket, done));
  chmodSync(paths.socket, 0o600);
  seat.log(`serving ${identity.name}`);
}

const FLAGS = { change: false, brief: false };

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
  const { brief = false, change = false } = options;
  switch (command) {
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
    case "card":
      return { card: need(first, "a card id") };
    case "rematch":
    case "concede":
      return { game: need(first, "the game id") };
    case "wait":
      return { timeoutMs: seconds(options.timeout, 50), change, brief };
    case "answer": {
      let output;
      try {
        output = JSON.parse(need(second, "a prompt id and a JSON answer"));
      } catch (error) {
        throw error instanceof SeatError
          ? error
          : new SeatError("invalidAnswer", "The answer is not valid JSON");
      }
      return { prompt: first, output, waitMs: seconds(options.wait, 20), brief };
    }
    default:
      return {};
  }
}

async function main() {
  const { options, words } = parseArguments(process.argv.slice(2));
  const [command, ...rest] = words;
  if (!command || command === "help") return process.stderr.write(`${USAGE}\n`);
  const paths = stateDirectory(
    resolve(options.state ?? join(homedir(), ".local", "state", "manabrew-seat")),
  );
  if (command === "serve") return serve(paths, options);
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
    process.exitCode = 1;
  });
