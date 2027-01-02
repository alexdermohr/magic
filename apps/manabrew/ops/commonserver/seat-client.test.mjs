import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import {
  chmodSync,
  lstatSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readlinkSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { createServer, get } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { Seat, startPlayer, passTo, promptAction, relayKey, request } from "./seat-client.mjs";
import { SeatVoice } from "./seat-voice.mjs";
import { createResponsesDecider, createNativeResponsesDecider, invokeNativeSeat } from "./seat-openai.mjs";

// The file as Commonserver serves it: the source comment, then one assignment per setting.
const COMMONSERVER = `// Shape: { relay?: { host, port, password }, designSystem?: boolean }.
window.__MANABREW_RUNTIME__ = {};

window.__MANABREW_RUNTIME__.featureFlags = { ...window.__MANABREW_RUNTIME__.featureFlags, forgeWasm: true };

window.__MANABREW_RUNTIME__.hubApiUrl = "/";

window.__MANABREW_RUNTIME__.relay = {"host":"wss://example.test/__relay","port":443,"password":"assigned"};
`;
// The file as ops/web-entrypoint.sh writes it.
const ENTRYPOINT = `window.__MANABREW_RUNTIME__ = {
  relay: { host: "example.test", port: 443, password: "with \\"quote\\" and \\\\" },
  observability: { enabled: false, collectorUrl: "", environment: "" },
};
`;

test("reads the relay key from an assigned configuration", () => {
  assert.equal(relayKey(COMMONSERVER), "assigned");
});

test("reads the relay key from an object configuration", () => {
  assert.equal(relayKey(ENTRYPOINT), 'with "quote" and \\');
});

test("a later assignment replaces the object, as in the browser", () => {
  assert.equal(relayKey(ENTRYPOINT + COMMONSERVER), "assigned");
});

test("refuses a configuration without a relay", () => {
  const withoutRelay = COMMONSERVER.split("\n").slice(0, 7).join("\n");
  for (const config of ["", withoutRelay])
    assert.throws(() => relayKey(config), { code: "siteError" });
});

const VIEW = {
  gameId: "game",
  turn: 3,
  step: "main1",
  activePlayerId: "player-0",
  priorityPlayerId: "player-0",
  players: [
    { id: "player-0", name: "Dot", status: "playing" },
    { id: "player-1", name: "Bot", status: "lost" },
    { id: "player-2", name: "Alex", status: "playing" },
  ],
  zones: [],
  stack: [],
};
const MANA = { type: "activateAbility", isManaAbility: true, id: "tap", label: "Tap for mana" };
const CAST = { type: "playCard", id: "cast", label: "Cast" };

function table(mode) {
  const sent = [];
  const commands = [];
  const saved = [];
  const seat = new Seat({
    name: "Dot",
    relay: "ws://127.0.0.1:1",
    identity: { name: "Dot", device: "device", roomId: null, mode },
    saveIdentity: (identity) => saved.push({ ...identity }),
    log: () => {},
  });
  seat.ws = {
    readyState: WebSocket.OPEN,
    send(text) {
      const message = JSON.parse(text);
      commands.push(message.type);
      sent.push(message.state);
    },
  };
  seat.phase = "online";
  seat.receive({ type: "GameStarted", game_id: "game", room_id: "room", player_order: ["Dot"] });
  const engine = (message) => seat.receive({ type: "StateUpdate", state: message });
  engine({ kind: "state", forPlayer: "player-0", state: { gameView: VIEW } });
  return {
    seat,
    sent,
    commands,
    saved,
    engine,
    refuse: (promptId, code = "unknownActionId") =>
      engine({ kind: "error", forPlayer: "player-0", error: { code, message: "no", promptId } }),
    prompt: (promptId, input, decidingPlayerId = "player-0") =>
      engine({
        kind: "prompt",
        forPlayer: "player-0",
        prompt: { promptId, decidingPlayerId, input },
      }),
  };
}

test("full control leaves every decision to the operator", () => {
  const { seat, sent, prompt } = table("full");
  prompt(1, { type: "chooseAction", actions: [MANA] });
  assert.deepEqual(sent, []);
  assert.equal(seat.snapshot(true).prompt.type, "chooseAction");
  assert.equal(seat.snapshot(true).auto, undefined);
});

test("automatic mode passes only when nothing but mana is on offer, once per prompt", () => {
  const { seat, sent, prompt } = table("auto");
  prompt(1, { type: "chooseAction", actions: [MANA] });
  prompt(2, { type: "chooseAction", actions: [] });
  assert.deepEqual(
    sent.map(({ promptId }) => promptId),
    [1, 2],
  );
  assert.match(JSON.stringify(sent[0].action), /"type":"pass".*"exhaustStack":false/);
  assert.equal(seat.game.prompt, null);
  prompt(3, { type: "chooseAction", actions: [MANA, CAST] });
  assert.equal(sent.length, 2);
  assert.equal(seat.snapshot(true).auto.passes, 2);
  assert.equal(seat.snapshot(true).prompt.type, "chooseAction");
  prompt(4, { type: "chooseAttackers", attackers: [], attackTargets: [] });
  prompt(5, { type: "chooseBlockers", attackers: [{ attackerId: "a", validBlockerIds: [] }] });
  assert.deepEqual(sent.slice(2).map((s) => s.action.type), ["chooseAttackers", "chooseBlockers"]);
  prompt(6, { type: "chooseBlockers", attackers: [{ attackerId: "a", validBlockerIds: ["b"] }] });
  assert.equal(seat.snapshot(true).prompt.type, "chooseBlockers");
  prompt(7, { type: "chooseBlockers", attackers: [{ attackerId: "a", validBlockerIds: ["b"], minBlockers: 2 }] });
  assert.equal(sent.at(-1).promptId, 7);
  prompt(8, { type: "chooseBlockers", attackers: [{ attackerId: "a", validBlockerIds: ["b", "c"], minBlockers: 2 }] });
  assert.equal(seat.snapshot(true).prompt.type, "chooseBlockers");
});

test("reports what automatic mode answered and showed until the operator answers", async () => {
  const { seat, sent, prompt } = table("auto");
  prompt(1, { type: "diceRolled", rolls: [{ playerId: "player-2", value: 20 }] }, "player-2");
  prompt(2, { type: "chooseNumber", min: 2, max: 2 });
  prompt(3, { type: "chooseNumber", min: 0, max: 2 });
  const { auto, prompt: open } = seat.snapshot(true);
  assert.deepEqual(
    auto.answers.map(({ type, reason }) => [type, reason]),
    [
      ["diceRolled", "acknowledged"],
      ["chooseNumber", "only legal number"],
    ],
  );
  assert.equal(auto.answers[0].names["player-2"], "Alex");
  const answered = seat.answer({
    prompt: open.id,
    output: { type: "numberDecision", chosenNumber: 1 },
    waitMs: 0,
    brief: true,
  });
  prompt(4, { type: "chooseNumber", min: 0, max: 5 });
  assert.equal((await answered).auto, undefined);
  assert.deepEqual(
    sent.map(({ promptId }) => promptId),
    [1, 2, 3],
  );
});

test("answers a redelivered prompt again and leaves a refused one to the operator", () => {
  const { seat, sent, prompt, engine } = table("auto");
  const forced = { type: "chooseNumber", min: 2, max: 2 };
  prompt(1, forced);
  seat.receive({ type: "GameStarted", game_id: "game", room_id: "room", player_order: ["Dot"] });
  prompt(1, forced);
  assert.equal(sent.length, 2, "the first answer never reached the engine");
  engine({ kind: "error", forPlayer: "player-0", error: { code: "invalid", message: "no" } });
  prompt(2, forced);
  assert.equal(sent.length, 2);
  assert.equal(seat.snapshot(true).prompt.type, "chooseNumber");
  assert.equal(seat.status().game.lastAnswer.outcome, "rejected");
});

test("a refusal reopens the prompt although a state already confirmed the answer", async () => {
  const { seat, engine, prompt } = table("full");
  const choice = { type: "chooseAction", actions: [CAST] };
  prompt(1, choice);
  const answer = seat.answer({ prompt: "game-1", output: { type: "act", actionId: CAST.id } });
  engine({ kind: "state", forPlayer: "player-0", state: { gameView: { ...VIEW, turn: 4 } } });
  await answer;
  engine({
    kind: "error",
    forPlayer: "player-0",
    error: { code: "unknownActionId", message: "no", promptId: 1 },
  });
  prompt(1, choice);
  assert.equal(seat.status().game.openPrompt, "game-1");
  assert.equal(seat.status().game.lastAnswer.outcome, "rejected");
});

test("the voice controller hears again about an immediately refused prompt", async (t) => {
  const { seat, prompt, engine } = contextTable();
  const choice = { type: "chooseAction", actions: [CAST] };
  prompt(11, choice);
  const { id } = seat.claimController({ ...SCOPE, expiresAt: Date.now() + 10_000 });
  t.after(() => seat.releaseController(id));
  const controller = { ...SCOPE, controller: id };
  const first = await seat.controllerDecision(controller, { gone: false });
  const answer = seat.answer({
    ...controller,
    prompt: first.prompt,
    output: { type: "act", actionId: CAST.id },
  });
  const next = seat.controllerDecision({ ...controller, after: first.opening }, { gone: false });
  engine({
    kind: "error",
    forPlayer: SCOPE.seat,
    error: { code: "unknownActionId", message: "no", promptId: 11 },
  });
  assert.equal((await answer).answer.outcome, "rejected");
  prompt(11, choice);
  const reopened = await next;
  assert.equal(reopened.prompt, first.prompt);
  assert.notEqual(reopened.opening, first.opening);
});

test("does not repeat an automatic answer without effect", () => {
  const { seat, sent, prompt } = table("auto");
  const forced = { type: "chooseNumber", min: 2, max: 2 };
  prompt(1, forced);
  prompt(2, forced);
  assert.equal(sent.length, 1);
  assert.ok(seat.snapshot(true).prompt);
});

test("automatic mode confirms only the payment which the operator let the engine make", () => {
  const cost = (cardId, canConfirmFromPool) => ({
    type: "payManaCost",
    cardId,
    manaCost: "{1}",
    cancellable: true,
    canConfirmFromPool,
    actions: [{ type: "undoMana", id: "untap:land", cardId: "land" }],
  });
  const pay = (seat, output) =>
    seat.answer({ prompt: seat.snapshot(true).prompt.id, output, waitMs: 0, brief: true });
  const outputs = (sent) => sent.map(({ action }) => action.output);
  const auto = { type: "pay", auto: true };
  const confirmed = [auto, { type: "pay", auto: false }];

  const chosen = table("auto");
  chosen.prompt(1, cost("spell", false));
  pay(chosen.seat, auto);
  chosen.prompt(2, cost("spell", true));
  assert.deepEqual(outputs(chosen.sent), confirmed);
  chosen.prompt(3, { type: "chooseAction", actions: [CAST] });
  assert.equal(chosen.seat.snapshot(true).auto.answers[0].reason, "payment already chosen");

  for (const [mode, first, second] of [
    ["full", auto, cost("spell", true)],
    ["auto", auto, cost("other", true)],
    ["auto", auto, cost("spell", false)],
    ["auto", { type: "act", actionId: "untap:land" }, cost("spell", true)],
  ]) {
    const { seat, sent, prompt } = table(mode);
    prompt(1, cost("spell", false));
    pay(seat, first);
    prompt(2, second);
    assert.equal(sent.length, 1);
    assert.equal(seat.snapshot(true).prompt.type, "payManaCost");
  }

  const lost = table("auto");
  lost.prompt(1, cost("spell", true));
  pay(lost.seat, auto);
  lost.prompt(1, cost("spell", true));
  assert.equal(lost.sent.length, 1, "the engine never took the first answer");
});

test("switching the mode is remembered and resolves an open trivial prompt", () => {
  const { seat, sent, saved, prompt } = table("full");
  prompt(1, { type: "chooseAction", actions: [] });
  seat.setMode("auto");
  assert.equal(sent.length, 1);
  assert.equal(saved.at(-1).mode, "auto");
  assert.throws(() => seat.setMode("fast"), { code: "usage" });
});

test("never answers for another seat", () => {
  const { sent, prompt } = table("auto");
  prompt(1, { type: "chooseNumber", min: 2, max: 2 }, "player-2");
  assert.equal(sent.length, 0);
});

test("passes to the next stop and to the end of the turn like the web buttons", () => {
  assert.deepEqual(passTo("nextStop", VIEW, "player-0"), {
    until: { playerId: "player-0", phase: "combatDeclareAttackers", throughCombat: false },
  });
  assert.deepEqual(passTo("endTurn", VIEW, "player-0"), {
    until: { playerId: "player-2", phase: "endOfTurn", throughCombat: true },
  });
  const responding = { ...VIEW, stack: [{ id: "spell" }] };
  assert.deepEqual(passTo("nextStop", responding, "player-0"), {});
  assert.deepEqual(passTo("endTurn", responding, "player-0"), { exhaustStack: true });
});

test("one pass lets the known stack resolve and goes on to the next stop", () => {
  const answer = (view, output) =>
    promptAction({ input: { type: "chooseAction", actions: [] } }, output, view, "player-0").output;
  const pass = { type: "pass", to: "nextStop", exhaustStack: true };
  const stack = [{ id: "spell" }];
  const until = (playerId, phase) => ({ playerId, phase, throughCombat: false });
  const theirs = { ...VIEW, activePlayerId: "player-2", stack };
  assert.deepEqual(answer(theirs, pass), {
    type: "pass",
    until: until("player-2", "endOfTurn"),
    exhaustStack: true,
  });
  // The own main phase and their end step are stops: their window after the stack stays open.
  assert.deepEqual(answer({ ...VIEW, stack }, pass).until, until("player-0", "main1"));
  assert.deepEqual(
    answer({ ...theirs, step: "endOfTurn" }, pass).until,
    until("player-2", "endOfTurn"),
  );
  assert.deepEqual(answer({ ...theirs, stack: [] }, pass), {
    type: "pass",
    until: until("player-2", "endOfTurn"),
  });
  assert.deepEqual(answer(theirs, { type: "pass", to: "nextStop" }), { type: "pass" });
  assert.throws(() => answer(theirs, { ...pass, exhaustStack: "yes" }), { code: "invalidAnswer" });
});

test("accepts every remaining card when fewer are left than required", () => {
  const prompt = { input: { type: "chooseCards", cards: [{ id: "a" }], min: 2, max: 2 } };
  assert.ok(promptAction(prompt, { type: "chooseCardsDecision", chosenCardIds: ["a"] }));
});

test("only the player who runs the table seats server bots, one per deck", async () => {
  const { seat, sent } = table();
  const person = (username, connected) => ({ username, connected, is_bot: false });
  const bot = (username) => ({ username, is_bot: true, ready: true, selected_deck_name: "Elves" });
  const lobby = (players, format = "Commander", ranked = false) =>
    seat.receive({
      type: "RoomUpdate",
      room: {
        room_id: "room",
        status: "Lobby",
        format,
        max_players: 4,
        players,
        hosted: true,
        engine: "Forge",
        ranked: { enabled: ranked },
      },
    });
  seat.decks = async () => [{ name: "Elves", commanders: [{ identity: { name: "Marwyn" } }] }];
  const refused = (names, code) => assert.rejects(seat.setBots(names), { code });
  lobby([person("Alex", true), person("Dot", true)]);
  await refused(["Elves"], "notHost");
  // Alex is away for a moment, so Dot runs the table.
  const people = [person("Alex", false), person("Dot", true)];
  lobby(people, "Any");
  await refused(["Elves"], "formatNotChosen");
  lobby([...people, bot("old")]);
  await refused(["Elves", "Elves", "Elves"], "tableFull");
  await refused(["Unknown"], "unknownDeck");
  assert.equal(sent.length, 0);

  const added = seat.setBots(["elves", "Elves"]);
  await new Promise(setImmediate);
  const { protocol, roomId, payload } = sent.at(-1);
  assert.deepEqual([protocol, roomId, payload.type], ["self-hosted-node", "room", "spawnBot"]);
  assert.deepEqual(
    payload.decks.map((deck) => deck.commanderName),
    ["Marwyn", "Marwyn"],
  );
  assert.equal(payload.forgeAi, true);
  lobby([...people, bot("old"), bot("new1")]);
  assert.equal(
    await Promise.race([added, new Promise((done) => setTimeout(done, 20, "open"))]),
    "open",
  );
  lobby([...people, bot("new1"), bot("new2")]);
  await added;

  const removed = seat.setBots([]);
  await new Promise(setImmediate);
  assert.equal(sent.at(-1).payload.type, "removeBot");
  lobby(people);
  await removed;

  lobby(people, "Commander", true);
  await assert.rejects(seat.setBots(["Elves"], "manabot"), { code: "controllerUnavailable" });
  lobby(people);
  const manabot = seat.setBots(["Elves"], "manabot");
  await new Promise(setImmediate);
  assert.equal(sent.at(-1).payload.forgeAi, false);
  lobby([...people, bot("local")]);
  await manabot;
  await assert.rejects(seat.setRanked(true), { code: "controllerUnavailable" });
  lobby(people);
  const ranked = seat.setRanked(true);
  lobby(people, "Commander", true);
  await ranked;
});

test("reports an open decision only while no call attends to it", async () => {
  const { seat, prompt } = table("auto");
  const caller = { gone: false };
  const next = (after) => seat.unattended({ after }, caller);
  const within = (promise) =>
    Promise.race([promise, new Promise((done) => setTimeout(done, 20, "pending"))]);
  const choice = { type: "chooseAction", actions: [CAST] };

  const first = next(null);
  prompt(1, { type: "chooseAction", actions: [MANA] });
  assert.equal(await within(first), "pending");
  prompt(2, choice);
  assert.deepEqual(await first, { game: "game", seat: "player-0", prompt: "game-2" });

  const call = {};
  seat.callers.add(call);
  const second = next("game-2");
  prompt(3, choice);
  assert.equal(await within(second), "pending");
  seat.attended(call, { id: "game-3" });
  assert.equal(await within(second), "pending");
  assert.ok(seat.attendedUntil > Date.now() + 12_000 && seat.attendedUntil <= Date.now() + 15_000);
  seat.attendedUntil = 0;
  seat.changed();
  assert.equal((await second).prompt, "game-3");

  const third = next("game-3");
  prompt(3, choice);
  assert.equal(await within(third), "pending");
  caller.gone = true;
  seat.changed();
  assert.equal(await third, null);
});

test("reports the same decision again only when asked to and still unattended", async () => {
  const { seat, prompt } = table("auto");
  const choice = { type: "chooseAction", actions: [CAST] };
  const again = (againInMs) => seat.unattended({ after: "game-1", againInMs }, { gone: false });
  const within = (promise) =>
    Promise.race([promise, new Promise((done) => setTimeout(done, 20, "pending"))]);
  prompt(1, choice);
  const started = Date.now();
  assert.equal((await again(40)).prompt, "game-1");
  assert.ok(Date.now() - started >= 35);

  const call = {};
  seat.callers.add(call);
  const attended = again(0);
  assert.equal(await within(attended), "pending");
  seat.attended(call, { id: "game-1" });
  assert.equal(await within(attended), "pending");
  seat.game.prompt = null;
  seat.attendedUntil = 0;
  seat.changed();
  assert.equal(await within(attended), "pending");
  prompt(1, choice);
  assert.equal((await attended).prompt, "game-1");

  const late = again(20);
  prompt(2, choice);
  assert.equal((await late).prompt, "game-2");
});

test("table talk reaches the operator with the replies and wakes it only between decisions", async () => {
  const { seat, prompt } = table("auto");
  const people = ["Dot", "Alex"].map((username) => ({ username }));
  seat.room = { room_id: "room", status: "InGame", players: people };
  const say = (text, at, from = "Alex") =>
    seat.receive({ type: "ChatMessage", scope: "Room", room_id: "room", from, text, sent_at_ms: at });
  const within = (promise) =>
    Promise.race([promise, new Promise((done) => setTimeout(done, 20, "pending"))]);
  const next = (after) => seat.unattended({ after }, { gone: false });
  const choice = { type: "chooseAction", actions: [CAST] };

  const wake = next(null);
  say("Schöner Zug", 1);
  say("@Dot Selbstgespräch", 2, "Dot");
  assert.equal(await within(wake), "pending");
  say("@dot Wie geht es dir?", 3);
  assert.deepEqual(await wake, { game: "game", seat: "player-0", prompt: "game-chat-3" });
  assert.equal(await within(next("game-chat-3")), "pending");
  const heard = await seat.wait({ timeoutMs: 1000, brief: true });
  assert.equal(heard.timedOut, false);
  assert.equal(heard.prompt, null);
  assert.deepEqual(
    heard.chat.map(({ at }) => at),
    [1, 3],
  );
  assert.equal((await seat.wait({ timeoutMs: 1 })).chat, undefined);

  prompt(1, choice);
  say("@Dot Noch da?", 4);
  assert.equal((await next(null)).prompt, "game-1");
  assert.equal(await within(next("game-1")), "pending");
  seat.talk({ game: "game", seat: "player-0" });
  assert.deepEqual((await seat.wait({ timeoutMs: 1 })).chat[0].at, 4);
  const [sample] = seat.timings().samples;
  assert.ok(sample.received <= sample.woken && sample.woken <= sample.seen);

  seat.receive({ type: "GameStarted", game_id: "next", room_id: "room", player_order: ["Dot"] });
  say("@Dot Hallo", 5);
  seat.talk({ game: "next", seat: "player-0", text: "Hallo!" });
  assert.equal(await within(next(null)), "pending");
});

test("a seat calls a bot by its confirmed deck, not by the deck it was added with", async () => {
  const { seat, engine, prompt } = table("auto");
  const bot = (username, selected_deck_name) => ({ username, is_bot: true, selected_deck_name });
  const people = [{ username: "Dot" }, { username: "Alex", selected_deck_name: "Jetmir" }];
  const bots = [bot("Trazyn@2104", "Miirym $&"), bot("Bot@1111", "Talrand"), bot("Bot@2222", "Talrand")];
  seat.room = { room_id: "room", status: "InGame", players: [...people, ...bots] };
  const names = ["Dot", "Alex", ...bots.map(({ username }) => username)];
  const players = names.map((name, index) => ({ ...VIEW.players[0], id: `player-${index}`, name }));
  const text = "Trazyn@2104 attacks Alex, Bot@2222 blocks for Bot@1111";
  const entry = { id: "1", kind: "combat", text };
  engine({
    kind: "state",
    forPlayer: "player-0",
    state: { gameView: { ...VIEW, players, chronicle: [{ id: "t", turn: 1, entries: [entry] }] } },
  });
  const shown = ["Dot", "Alex", "Miirym $&", "Talrand", "Talrand (Bot@2222)"];
  assert.deepEqual(seat.game.view.players.map(({ name }) => name), shown);
  assert.equal(
    seat.game.view.chronicle[0].entries[0].text,
    "Miirym $& attacks Alex, Talrand (Bot@2222) blocks for Talrand",
  );
  seat.room.players = people; // a bot which left keeps its name in this game
  prompt(1, { type: "chooseBoolean", presentation: { title: "Trazyn@2104 asks" } });
  assert.equal(seat.game.prompt.input.presentation.title, "Miirym $& asks");
});

const said = (session, from, text, at) =>
  ({ type: "ChatMessage", scope: "Room", room_id: "room", session, from, text, sent_at_ms: at });
const history = (...messages) => ({ type: "ChatHistory", scope: "Room", room_id: "room", messages });

test("a seat only hears the conversation of its own game and catches up after a reconnect", async () => {
  const { seat } = table("auto");
  const players = ["Dot", "Alex"].map((username) => ({ username }));
  seat.room = { room_id: "room", status: "InGame", players, chat_session: "now" };
  const now = Date.now();
  const heard = () => (seat.game.chat ?? []).map(({ text }) => text);

  seat.receive(said("before", "Alex", "@Dot Alte Partie", 1));
  seat.receive(said("now", "Alex", "Hallo", 2));
  seat.receive(said(undefined, "Alex", "Älteres Relay", 3));
  assert.deepEqual(heard(), ["Hallo", "Älteres Relay"]);

  seat.phase = "reconnecting";
  seat.receive(
    history(
      said("before", "Alex", "@Dot Alte Partie", 1),
      said("now", "Alex", "Hallo", 2),
      said(undefined, "Alex", "Unbekannte Partie", 4),
      said("now", "Alex", "@Dot Lange her", now - 600_000),
      said("now", "Alex", "@Dot Verpasst", now),
    ),
  );
  assert.deepEqual(heard(), ["Hallo", "Älteres Relay"], "not before the seat is online");
  seat.setPhase("online");
  assert.deepEqual(heard(), ["Hallo", "Älteres Relay", "@Dot Lange her", "@Dot Verpasst"]);
  assert.equal(seat.mention().at, now);
  await seat.wait({ timeoutMs: 1 });
  seat.receive(history(said("now", "Alex", "@Dot Auch lange her", now - 500_000)));
  assert.equal(heard().length, 5);
  assert.equal(seat.mention(), null, "an old question stays readable, but wakes nobody");
  seat.receive(
    history(said("now", "Alex", "@Dot Noch da?", now + 1), said("now", "Dot", "Bin da", now + 2)),
  );
  assert.equal(heard().length, 7);
  assert.equal(seat.mention(), null, "a line it already answered stays answered");
  await seat.wait({ timeoutMs: 1 });

  seat.receive({ type: "GameStarted", game_id: "next", room_id: "room", player_order: ["Dot"] });
  assert.deepEqual(heard(), []);
});

test("a session ends after idle time, never during a game", async () => {
  const { seat } = table("auto");
  const within = (promise) =>
    Promise.race([
      promise.then(() => "ended"),
      new Promise((done) => setTimeout(done, 60, "running")),
    ]);
  seat.room = { room_id: "room", status: "InGame", players: [] };
  const end = seat.sessionEnd(100);
  assert.equal(await within(end), "running");
  assert.equal(await within(end), "running");
  seat.room = { ...seat.room, status: "Finished" };
  seat.changed();
  assert.equal(await within(end), "running");
  seat.commandAt = Date.now();
  assert.equal(await within(end), "running");
  assert.equal(await within(end), "ended");
});

test("a login after a pause returns only to a game that still holds the seat", async (t) => {
  const { WebSocket } = globalThis;
  t.after(() => (globalThis.WebSocket = WebSocket));
  const seated = [{ username: "Dot" }];
  const room = (status, players = seated) => ({ room_id: "room", status, players });
  const outcome = async (rooms, { login = true, reconnected = false } = {}) => {
    const sent = [];
    let stored = "room";
    globalThis.WebSocket = class extends EventTarget {
      static OPEN = 1;
      readyState = 1;
      constructor() {
        super();
        setTimeout(() => this.dispatchEvent(new Event("open")));
      }
      send(text) {
        const message = JSON.parse(text);
        sent.push(message.type);
        const reply = { Authenticate: { type: "AuthResult", success: true, reconnected } };
        reply.ListRooms = { type: "RoomList", rooms };
        const data = JSON.stringify(reply[message.type] ?? { type: "None" });
        setTimeout(() => this.dispatchEvent(new MessageEvent("message", { data })));
      }
      close() {}
    };
    const seat = new Seat({
      name: "Dot",
      relay: "ws://127.0.0.1:1",
      identity: { name: "Dot", device: "device", roomId: "room" },
      saveIdentity: ({ roomId }) => (stored = roomId),
      log: () => {},
    });
    if (login) await seat.login("key");
    else {
      seat.credential = { key: "key" };
      seat.phase = "reconnecting";
      await seat.connect();
    }
    clearInterval(seat.keepalive);
    if (sent.includes("LeaveRoom")) assert.equal(stored, null);
    if (!reconnected) assert.equal(stored, sent.includes("JoinRoom") ? "room" : null);
    return sent.includes(reconnected ? "LeaveRoom" : "JoinRoom");
  };
  assert.equal(await outcome([room("InGame")]), true);
  assert.equal(await outcome([room("Lobby", [])]), false);
  assert.equal(await outcome([room("InGame", [{ username: "Alex" }])]), false);
  assert.equal(await outcome([]), false);
  assert.equal(await outcome([room("Lobby", [])], { login: false }), true);

  const held = { reconnected: true };
  const other = { ...room("InGame"), room_id: "other" };
  assert.equal(await outcome([room("Lobby")], held), true);
  assert.equal(await outcome([room("InGame")], held), false);
  assert.equal(await outcome([room("Finished")], held), false);
  assert.equal(await outcome([other], held), false);
  assert.equal(await outcome([room("Lobby")], { ...held, login: false }), false);
});

// A seat in a running game whose relay is gone; `reply` answers later connections.
function outage(t, { over = null } = {}) {
  const { WebSocket } = globalThis;
  t.after(() => (globalThis.WebSocket = WebSocket));
  t.mock.timers.enable({ apis: ["Date", "setInterval", "setTimeout"] });
  const relay = { reply: null, attempts: 0 };
  globalThis.WebSocket = class extends EventTarget {
    static OPEN = 1;
    readyState = 1;
    constructor() {
      super();
      relay.attempts++;
      relay.socket = this;
      queueMicrotask(() => this.dispatchEvent(new Event(relay.reply ? "open" : "close")));
    }
    send(text) {
      const message = JSON.parse(text);
      if (message.type === "JoinRoom") relay.joined = true;
      if (message.type === "ListRooms" && relay.reply?.success) {
        if (relay.silent) return;
        const data = JSON.stringify({
          type: "RoomList",
          rooms: [
            {
              room_id: "room",
              status: "InGame",
              players: [{ username: "Dot" }],
              reconnect_timeout_s: 86_400,
            },
          ],
        });
        queueMicrotask(() => this.dispatchEvent(new MessageEvent("message", { data })));
        return;
      }
      if (message.type !== "Authenticate") return;
      const data = JSON.stringify({ type: "AuthResult", ...relay.reply });
      queueMicrotask(() => this.dispatchEvent(new MessageEvent("message", { data })));
    }
    close() {}
  };
  const { seat, prompt } = table("full");
  const players = [{ username: "Dot" }];
  const room = { room_id: "room", status: "InGame", players, reconnect_timeout_s: 86_400 };
  seat.receive({ type: "RoomUpdate", room });
  seat.credential = { key: "key" };
  seat.game.over = over;
  seat.closed(seat.ws);
  const pass = async (seconds) => {
    for (let second = 0; second < seconds; second++) {
      t.mock.timers.tick(1_000);
      for (let turn = 0; turn < 10; turn++) await Promise.resolve();
    }
  };
  return { seat, relay, prompt, pass };
}

test("a missing table list after auth retries on a new socket", async (t) => {
  const { seat, relay, pass } = outage(t);
  relay.reply = { success: true, reconnected: true };
  relay.silent = true;
  await pass(16);
  const old = relay.socket;
  assert.equal(relay.attempts, 1);
  assert.equal(seat.phase, "reconnecting");
  relay.silent = false;
  await pass(2);
  old.dispatchEvent(new MessageEvent("message", { data: '{"type":"RoomList","rooms":[]}' }));
  assert.equal(relay.attempts, 2);
  assert.equal(seat.phase, "online");
  assert.equal(seat.identity.roomId, "room");
  assert.equal(seat.stranded, null);
  assert.ok(!relay.joined);
  clearInterval(seat.keepalive);
});

test("a socket closing with the list cannot erase the seat or start a second retry", async (t) => {
  const { seat, relay, pass } = outage(t);
  relay.reply = { success: true, reconnected: true };
  relay.silent = true;
  await pass(1);
  relay.socket.dispatchEvent(
    new MessageEvent("message", { data: '{"type":"RoomList","rooms":[]}' }),
  );
  relay.socket.dispatchEvent(new Event("close"));
  await pass(1);
  assert.equal(seat.phase, "reconnecting");
  assert.equal(seat.identity.roomId, "room");
  relay.silent = false;
  await pass(3);
  assert.equal(relay.attempts, 2);
  assert.equal(seat.phase, "online");
  assert.equal(seat.stranded, null);
  clearInterval(seat.keepalive);
});

test("the seat of a running game reconnects as long as the relay holds it", async (t) => {
  const { seat, relay, pass } = outage(t);
  await pass(23 * 3_600);
  assert.equal(seat.phase, "reconnecting");
  assert.ok(relay.attempts > 10_000);
  relay.reply = { success: true, reconnected: true };
  await pass(10);
  assert.equal(seat.phase, "online");
  clearInterval(seat.keepalive);
});

test("a seat gives up once the relay no longer holds it, after ten minutes without a game", async (t) => {
  const running = outage(t);
  await running.pass(24 * 3_600 + 10);
  assert.equal(running.seat.phase, "failed");
  t.mock.timers.reset();
  const finished = outage(t, { over: "finished" });
  await finished.pass(610);
  assert.equal(finished.seat.phase, "failed");
  assert.equal(finished.seat.stranded, null);
});

test("a seat that stops reconnecting to a running game wakes Dot, once per loss", async (t) => {
  const { seat, relay, prompt, pass } = outage(t);
  const caller = { gone: false };
  let wake;
  const next = (after) => {
    wake = null;
    const asked = after
      ? { after: after.prompt, afterScope: { handoff: null, ...after } }
      : { after: null };
    void seat.unattended(asked, caller).then((event) => (wake = event));
  };
  next();
  await pass(60);
  assert.equal(wake, null);
  relay.reply = { success: false, error: "Invalid server key" };
  await pass(10);
  const first = wake;
  assert.deepEqual(first, {
    game: "game",
    seat: "player-0",
    prompt: "game-offline",
    handoff: first.handoff,
  });
  assert.deepEqual(
    [seat.snapshot(true).phase, seat.snapshot(true).reason],
    ["failed", "Invalid server key"],
  );

  next(first);
  await assert.rejects(seat.login("key"), { code: "relayRefused" });
  await pass(60);
  assert.equal(wake, null);

  relay.reply = { success: true, reconnected: true };
  seat.identity.roomId = null;
  await seat.login("key");
  prompt(1, { type: "chooseAction", actions: [CAST] });
  await pass(1);
  assert.equal(wake.prompt, "game-1");

  next(wake);
  relay.reply = { success: false, error: "Invalid server key" };
  seat.closed(seat.ws);
  await pass(10);
  assert.equal(wake.prompt, "game-offline");
  assert.notEqual(wake.handoff, first.handoff);
  caller.gone = true;
});

test("a seat taken over by another connection does not wake Dot", async (t) => {
  const { seat } = table("full");
  const caller = { gone: false };
  const wake = seat.unattended({ after: null }, caller);
  seat.receive({ type: "SessionTakenOver" });
  assert.equal(seat.phase, "failed");
  await new Promise((done) => setTimeout(done, 20));
  caller.gone = true;
  seat.changed();
  assert.equal(await wake, null);
});

// Auth succeeds. `rooms` is the list the relay returns for the saved table.
function accepted(t, rooms, { reconnected = true } = {}) {
  const { WebSocket } = globalThis;
  t.after(() => (globalThis.WebSocket = WebSocket));
  const sent = [];
  globalThis.WebSocket = class extends EventTarget {
    static OPEN = 1;
    readyState = 1;
    constructor() {
      super();
      queueMicrotask(() => this.dispatchEvent(new Event("open")));
    }
    send(text) {
      const message = JSON.parse(text);
      sent.push(message.type);
      const reply = {
        Authenticate: { type: "AuthResult", success: true, reconnected },
        ListRooms: { type: "RoomList", rooms },
      };
      const data = JSON.stringify(reply[message.type] ?? { type: "None" });
      queueMicrotask(() => this.dispatchEvent(new MessageEvent("message", { data })));
    }
    close() {}
  };
  const { seat } = table("full");
  seat.receive({
    type: "RoomUpdate",
    room: {
      room_id: "room",
      status: "InGame",
      players: [{ username: "Dot" }],
      reconnect_timeout_s: 86_400,
    },
  });
  seat.credential = { key: "key" };
  seat.phase = "reconnecting";
  return { seat, sent };
}

async function oneWake(seat) {
  const caller = { gone: false };
  let wake;
  void seat.unattended({ after: null }, caller).then((event) => (wake = event));
  await seat.connect();
  for (let turn = 0; turn < 20 && !wake; turn++) await Promise.resolve();
  assert.equal(seat.phase, "failed");
  assert.equal(seat.game.over, null);
  assert.equal(wake.prompt, "game-offline");
  assert.equal(typeof wake.handoff, "string");
  const first = wake;
  wake = null;
  void seat
    .unattended(
      {
        after: first.prompt,
        afterScope: { handoff: first.handoff, game: first.game, seat: first.seat },
      },
      caller,
    )
    .then((event) => (wake = event));
  await new Promise((done) => setTimeout(done, 30));
  assert.equal(wake, null);
  caller.gone = true;
  seat.changed();
  clearInterval(seat.keepalive);
  return first;
}

test("auth success after the seat is gone wakes Dot once and does not take another seat", async (t) => {
  const gone = [
    {
      room_id: "room",
      status: "InGame",
      players: [{ username: "Alex" }],
      reconnect_timeout_s: 86_400,
    },
  ];
  for (const reconnected of [true, false]) {
    const { seat, sent } = accepted(t, gone, { reconnected });
    await oneWake(seat);
    assert.equal(sent.includes("JoinRoom"), false);
  }
  const lobby = [{ room_id: "room", status: "Lobby", players: [{ username: "Dot" }] }];
  const { seat, sent } = accepted(t, lobby, { reconnected: true });
  await oneWake(seat);
  assert.equal(sent.includes("LeaveRoom"), true);
  assert.equal(sent.includes("JoinRoom"), false);
});

test("a seat the relay still holds rejoins without a wake", async (t) => {
  const held = (status) => [
    { room_id: "room", status, players: [{ username: "Dot" }], reconnect_timeout_s: 86_400 },
  ];
  for (const status of ["InGame", "Finished"]) {
    for (const reconnected of [true, false]) {
      const { seat, sent } = accepted(t, held(status), { reconnected });
      const caller = { gone: false };
      let wake;
      void seat.unattended({ after: null }, caller).then((event) => (wake = event));
      await seat.connect();
      await new Promise((done) => setTimeout(done, 30));
      assert.equal(wake, undefined, status);
      assert.equal(seat.phase, "online");
      assert.equal(seat.stranded, null);
      assert.equal(seat.game.over, null);
      assert.equal(sent.includes(reconnected ? "RequestResync" : "JoinRoom"), true);
      caller.gone = true;
      seat.changed();
      clearInterval(seat.keepalive);
    }
  }
});

test("a room list that drops a running seat wakes Dot once", async () => {
  const { seat } = table("full");
  seat.receive({
    type: "RoomUpdate",
    room: { room_id: "room", status: "InGame", players: [{ username: "Dot" }] },
  });
  seat.phase = "online";
  const caller = { gone: false };
  let wake;
  void seat.unattended({ after: null }, caller).then((event) => (wake = event));
  seat.receive({ type: "RoomList", rooms: [{ room_id: "room", status: "InGame", players: [] }] });
  for (let turn = 0; turn < 20 && !wake; turn++) await Promise.resolve();
  assert.equal(wake.prompt, "game-offline");
  assert.equal(seat.phase, "failed");
  assert.equal(seat.game.over, null);
  const first = wake;
  wake = null;
  void seat
    .unattended(
      {
        after: first.prompt,
        afterScope: { handoff: first.handoff, game: first.game, seat: first.seat },
      },
      caller,
    )
    .then((event) => (wake = event));
  seat.receive({ type: "RoomList", rooms: [] });
  await new Promise((done) => setTimeout(done, 30));
  assert.equal(wake, null);
  caller.gone = true;
  seat.changed();
});

test("a room update that drops a running seat wakes Dot and does not invent a result", async () => {
  const { seat } = table("full");
  seat.receive({
    type: "RoomUpdate",
    room: { room_id: "room", status: "InGame", players: [{ username: "Dot" }] },
  });
  const caller = { gone: false };
  let wake;
  void seat.unattended({ after: null }, caller).then((event) => (wake = event));
  seat.receive({
    type: "RoomUpdate",
    room: { room_id: "room", status: "Finished", players: [{ username: "Alex" }] },
  });
  for (let turn = 0; turn < 20 && !wake; turn++) await Promise.resolve();
  assert.equal(wake.prompt, "game-offline");
  assert.equal(seat.phase, "failed");
  assert.equal(seat.game.over, null);
  caller.gone = true;
  seat.changed();
});

const SCOPE = { game: "game", seat: "player-0" };
const HOSTED = {
  room_id: "room",
  status: "InGame",
  hosted: true,
  engine: "Forge",
  ranked: { enabled: false },
  players: [{ username: "Dot", connected: true }],
};
const turn = (entries) => ({ id: "turn-3", turn: 3, activePlayerId: "player-1", entries });
const line = (id, text = `Public event ${id}`) => ({
  id: String(id),
  step: "main1",
  kind: "cast",
  playerId: "player-1",
  text,
  cards: [{ id: "card-1", identity: { name: "Public card", setCode: "SET", isToken: true } }],
});

function contextTable(mode = "full") {
  const fixture = table(mode);
  fixture.seat.receive({ type: "RoomUpdate", room: HOSTED });
  const view = (chronicle, other = {}) =>
    fixture.engine({
      kind: "state",
      forPlayer: SCOPE.seat,
      state: { gameView: { ...VIEW, chronicle, ...other } },
    });
  return { ...fixture, view };
}

const MAULER = {
  type: "chooseBoolean",
  presentation: {
    title: "Taurean Mauler",
    description: "Put a +1/+1 counter on Taurean Mauler?",
    text: "An opponent cast a spell.",
    targets: [{ kind: "player", id: "player-2" }],
  },
  confirmLabel: "Yes",
  denyLabel: "No",
};
const YES = { type: "decision", value: true };

function offer(
  fixture,
  promptId,
  input = MAULER,
  decidingPlayerId = SCOPE.seat,
  card = {},
  extra = {},
) {
  fixture.engine({
    kind: "prompt",
    forPlayer: SCOPE.seat,
    prompt: {
      promptId,
      decidingPlayerId,
      sourceCard: { id: "mauler", identity: { name: "Taurean Mauler" }, ...card },
      input,
      ...extra,
    },
  });
}

const OTHER = { ...MAULER, denyLabel: "Decline" };

const remember = (seat, prompt = "game-1") =>
  seat.answer({ ...SCOPE, prompt, output: YES, remember: true, waitMs: 0, brief: true });

test("the first opt-in needs a native successor and then answers each new identical prompt before wake", async () => {
  const fixture = contextTable();
  const { seat, sent, view } = fixture;
  offer(fixture, 1);
  assert.equal(seat.snapshot(true).prompt.canRemember, true);
  assert.equal(sent.length, 0);
  const caller = { gone: false };
  assert.equal((await seat.unattended({}, caller)).prompt, "game-1");
  const answer = remember(seat);
  await assert.rejects(remember(seat), { code: "duplicateAnswer" });
  view([], { turn: 4 });
  assert.deepEqual(
    seat.remembered(SCOPE).map(({ status }) => status),
    ["pending"],
  );
  const nextWake = seat.unattended({ after: "game-1" }, caller);
  offer(fixture, 2, OTHER);
  offer(fixture, 3);
  offer(fixture, 4);
  assert.deepEqual(
    sent.map(({ promptId }) => promptId),
    [1, 3, 4],
  );
  assert.deepEqual(
    sent.map(({ action }) => action.output),
    [YES, YES, YES],
  );
  assert.equal((await answer).answer.remembered, true);
  const [{ key, value, answerLabel }] = seat.remembered(SCOPE);
  assert.deepEqual([value, answerLabel], [true, "Yes"]);
  assert.deepEqual(JSON.parse(key), [
    SCOPE.seat,
    "Taurean Mauler",
    MAULER.presentation.title,
    MAULER.presentation.description,
    MAULER.presentation.text,
    "Yes",
    "No",
    ["player-2"],
  ]);
  assert.equal(seat.snapshot(true).auto.answers.length, 2);
  assert.deepEqual(seat.forget({ ...SCOPE, key }), { forgotten: true });
  offer(fixture, 5);
  assert.equal((await nextWake).prompt, "game-5");
  assert.equal(sent.length, 3);
  assert.deepEqual(seat.remembered(SCOPE), []);
});

test("a remembered choice binds the exact presentation, labels, player targets and decider", async () => {
  const fixture = contextTable("auto");
  const { seat, sent } = fixture;
  offer(fixture, 1);
  const answer = remember(seat);
  offer(fixture, 2, { ...MAULER, confirmLabel: "Pay" });
  assert.equal((await answer).answer.confirmedBy, "prompt");
  const variations = [
    { ...MAULER, denyLabel: "Decline" },
    { ...MAULER, presentation: { ...MAULER.presentation, text: "Another spell." } },
    {
      ...MAULER,
      presentation: { ...MAULER.presentation, targets: [{ kind: "player", id: "player-0" }] },
    },
  ];
  for (const [index, input] of variations.entries()) {
    offer(fixture, index + 3, input);
    assert.equal(seat.snapshot(true).prompt.canRemember, true);
  }
  offer(fixture, 6, MAULER, "player-2");
  assert.equal(sent.length, 1);
  for (const [index, kind] of ["card", "spell"].entries()) {
    offer(fixture, index + 7, {
      ...MAULER,
      presentation: { ...MAULER.presentation, targets: [{ kind, id: "player-2" }] },
    });
    assert.equal(seat.snapshot(true).prompt.canRemember, undefined);
    await assert.rejects(remember(seat, `game-${index + 7}`), { code: "cannotRemember" });
  }
  offer(fixture, 9, MAULER, SCOPE.seat, { visibility: "hidden" });
  await assert.rejects(remember(seat, "game-9"), { code: "cannotRemember" });
  assert.equal(sent.length, 1);
});

test("stale, refused and replayed answers never establish a remembered choice", async () => {
  const fixture = contextTable();
  const { seat, sent, view, refuse } = fixture;
  offer(fixture, 1);
  await assert.rejects(remember(seat, "game-0"), { code: "stalePrompt" });
  let answer = remember(seat);
  view([], { turn: 4 });
  refuse(1);
  offer(fixture, 1);
  assert.equal((await answer).answer.remembered, false);
  answer = remember(seat);
  offer(fixture, 1);
  assert.equal((await answer).answer.outcome, "notDelivered");
  assert.equal(seat.status().game.remembering.reason, "replayed");
  offer(fixture, 2);
  assert.deepEqual(seat.remembered(SCOPE), []);
  assert.equal(seat.snapshot(true).prompt.id, "game-2");
  assert.equal(sent.length, 2);
});

test("a state acknowledgment returns promptly while the remember opt-in awaits its own proof", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"] });
  const fixture = contextTable();
  const { seat, sent, view } = fixture;
  offer(fixture, 1);
  const answer = remember(seat);
  t.mock.timers.tick(100);
  view([], { turn: 4 });
  const result = await Promise.race([
    answer,
    new Promise((resolve) => setImmediate(() => resolve(null))),
  ]);
  assert.ok(
    result,
    "the native state must acknowledge the answer without waiting for another prompt",
  );
  assert.equal(result.answer.outcome, "accepted");
  assert.equal(result.answer.confirmedBy, "state");
  assert.equal(result.timing.nativeAckMs, 100);
  assert.equal(result.answer.remembered, false);
  assert.equal(result.answer.rememberStatus, "pending");
  assert.deepEqual(seat.game.remembered, {});
  offer(fixture, 2, OTHER);
  assert.equal(seat.remembered(SCOPE)[0].status, "saved");
  offer(fixture, 3);
  assert.deepEqual(
    sent.map(({ promptId }) => promptId),
    [1, 3],
  );
});

const vote = (type, voteId = 1) => ({ restoreVote: { voteId, status: { type } } });

test("an opt-in outlasts any opponent's pause and shows that it is pending until the next own prompt", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"] });
  for (const acknowledged of [true, false]) {
    const fixture = contextTable();
    const { seat, sent, view } = fixture;
    offer(fixture, 1);
    const answer = remember(seat);
    if (acknowledged) view([], { turn: 4 });
    else t.mock.timers.tick(15_000);
    const { answer: reply, game } = await answer;
    assert.equal(reply.outcome, acknowledged ? "accepted" : "unconfirmed");
    assert.equal(reply.rememberStatus, "pending");
    assert.equal(game.remembering.status, "pending");
    t.mock.timers.tick(10 * 60_000);
    view([], { turn: 5 });
    seat.receive({ type: "Error", code: "room_not_found", message: "Unrelated command" });
    offer(fixture, 2, { type: "diceRolled", rolls: [] }, "player-2");
    await seat.answer({ prompt: "game-2", output: { type: "diceRolledAcknowledged" }, waitMs: 0 });
    const { game: waiting } = await seat.wait({ timeoutMs: 0, brief: true });
    assert.equal(waiting.remembering.status, "pending");
    assert.equal(waiting.remembering.answerLabel, "Yes");
    offer(fixture, 3, { ...MAULER, confirmLabel: "Pay" });
    assert.equal(seat.status().game.remembering.status, "saved");
    offer(fixture, 4);
    assert.equal(sent.at(-1).promptId, 4);
    assert.deepEqual(sent.at(-1).action.output, YES);
  }
});

test("every loss of proof discards a long-pending opt-in with its reason", async () => {
  const cases = {
    replayed: [(fixture) => offer(fixture, 1)],
    notTaken: [(fixture) => offer(fixture, 6, OTHER, SCOPE.seat, {}, { lastTakenPromptId: 0 })],
    rejected: [({ refuse }) => refuse(1)],
    rewound: [
      ({ view }) => view([], { decisionHistory: { rewinding: true } }),
      ({ view }) => {
        view([], vote("pending"));
        view([], vote("approved"));
      },
    ],
    seatLost: [
      ({ seat }) => seat.receive({ type: "SessionTakenOver" }),
      ({ seat }) => seat.receive({ type: "RoomUpdate", room: { ...HOSTED, status: "Finished" } }),
    ],
    disconnected: [
      ({ seat }) => {
        seat.reconnect = async () => {};
        seat.closed(seat.ws);
      },
    ],
    gameOver: [(fixture) => offer(fixture, 2, { type: "gameOver" })],
  };
  for (const [reason, losses] of Object.entries(cases))
    for (const lose of losses) {
      const fixture = contextTable();
      const { seat, view } = fixture;
      offer(fixture, 1);
      const answer = remember(seat);
      view([], { turn: 4 });
      assert.equal((await answer).answer.outcome, "accepted");
      lose(fixture);
      const { status, reason: given } = seat.status().game.remembering;
      assert.deepEqual([status, given], ["discarded", reason]);
      offer(fixture, 7);
      assert.deepEqual(seat.game.remembered, {});
    }
});

test("an open or declined restore vote keeps the opt-in, and an earlier restore does not discard it", async () => {
  const fixture = contextTable();
  const { seat, sent, view } = fixture;
  view([], vote("approved"));
  offer(fixture, 1);
  const answer = remember(seat);
  view([], { turn: 4, ...vote("approved") });
  assert.equal((await answer).answer.rememberStatus, "pending");
  view([], vote("pending", 2));
  offer(fixture, 2);
  assert.equal(seat.snapshot(true).prompt.canRemember, undefined);
  assert.equal(seat.status().game.remembering.status, "pending");
  assert.equal(sent.length, 1);
  view([], vote("declined", 2));
  offer(fixture, 3, { ...MAULER, denyLabel: "Decline" });
  assert.equal(seat.status().game.remembering.status, "saved");
  offer(fixture, 4);
  assert.equal(sent.at(-1).promptId, 4);
});

test("a game-ending remember answer is accepted but cannot be remembered", async () => {
  const fixture = contextTable();
  const { seat } = fixture;
  offer(fixture, 1);
  const answer = remember(seat);
  offer(fixture, 2, { type: "gameOver" });
  const result = await answer;
  assert.equal(result.answer.outcome, "accepted");
  assert.equal(result.answer.confirmedBy, "gameOver");
  assert.equal(result.answer.remembered, false);
  assert.deepEqual(seat.game.remembered, {});
});

test("a state that invalidates remember eligibility still confirms the answer", async () => {
  const fixture = contextTable();
  const { seat, view } = fixture;
  offer(fixture, 1);
  const answer = remember(seat);
  view([], { decisionHistory: { rewinding: true } });
  const result = await answer;
  assert.equal(result.answer.outcome, "accepted");
  assert.equal(result.answer.confirmedBy, "state");
  assert.equal(result.answer.remembered, false);
  assert.deepEqual(seat.game.remembered, {});
});

test("a shared opening confirms the answer without establishing a remembered choice", async () => {
  const fixture = contextTable();
  const { seat, sent } = fixture;
  offer(fixture, 1);
  const answer = remember(seat);
  offer(
    fixture,
    2,
    { type: "diceRolled", rolls: [{ playerId: "player-2", value: 20 }] },
    "player-2",
  );
  const result = await answer;
  assert.equal(result.answer.outcome, "accepted");
  assert.equal(result.answer.remembered, false);
  assert.deepEqual(seat.game.remembered, {});
  assert.equal(sent.length, 1);
});

test("replay or takeover after the caller received its state acknowledgment cannot teach a choice", async () => {
  for (const takeover of [false, true]) {
    const fixture = contextTable();
    const { seat, sent, view } = fixture;
    offer(fixture, 1);
    const answer = remember(seat);
    view([], { turn: 4 });
    assert.equal((await answer).answer.outcome, "accepted");
    if (takeover) {
      seat.receive({ type: "SessionTakenOver" });
      assert.equal(seat.game.remembering.status, "discarded");
    } else {
      offer(fixture, 1);
      assert.equal(seat.game.sent.outcome, "notDelivered");
      assert.equal(seat.snapshot(true).prompt.id, "game-1");
      assert.equal(seat.game.remembering.status, "discarded");
      offer(fixture, 2);
    }
    assert.deepEqual(seat.game.remembered, {});
    assert.equal(sent.length, 1);
  }
});

test("a retained seat keeps confirmed choices on reconnect and gives an uncertain retry back to the operator", async () => {
  const fixture = contextTable();
  const { seat, sent } = fixture;
  offer(fixture, 1);
  const answer = remember(seat);
  offer(fixture, 2, OTHER);
  offer(fixture, 3);
  assert.equal((await answer).answer.remembered, true);
  const ws = seat.ws;
  seat.reconnect = async () => {};
  seat.closed(ws);
  seat.ws = ws;
  seat.receive({ type: "GameStarted", game_id: "game", room_id: "room", player_order: ["Dot"] });
  offer(fixture, 3);
  seat.setPhase("online");
  assert.equal((await seat.unattended({}, { gone: false })).prompt, "game-3");
  offer(fixture, 4);
  assert.deepEqual(
    sent.map(({ promptId }) => promptId),
    [1, 3, 4],
  );
  assert.equal(seat.remembered(SCOPE).length, 1);
  seat.receive({
    type: "GameStarted",
    game_id: "game-next",
    room_id: "room",
    player_order: ["Dot"],
  });
  fixture.view([], { gameId: "game-next" });
  offer(fixture, 5);
  assert.deepEqual(seat.remembered({ ...SCOPE, game: "game-next" }), []);
  await assert.rejects(remember(seat, "game-nex-5"), { code: "staleScope" });
  assert.equal(sent.length, 3);
});

test("a disconnect or ownership loss before readback invalidates an opt-in", async () => {
  const fixture = contextTable();
  const { seat, sent, view } = fixture;
  const ws = seat.ws;
  seat.reconnect = async () => {};
  offer(fixture, 1);
  const answer = remember(seat);
  view([], { turn: 4 });
  seat.closed(ws);
  seat.ws = ws;
  offer(fixture, 2);
  seat.setPhase("online");
  assert.equal((await answer).answer.outcome, "accepted");
  assert.deepEqual(seat.remembered(SCOPE), []);
  const second = remember(seat, "game-2");
  seat.receive({ type: "SessionTakenOver" });
  assert.equal((await second).answer.remembered, false);
  assert.throws(() => seat.remembered(SCOPE), { code: "staleScope" });
  assert.equal(sent.length, 2);
});

test("an unconfirmed automatic answer requests native readback once and never submits a replay", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"] });
  const fixture = contextTable();
  const { seat, commands } = fixture;
  offer(fixture, 1);
  const answer = remember(seat);
  offer(fixture, 2, OTHER);
  offer(fixture, 3);
  assert.equal((await answer).answer.remembered, true);
  t.mock.timers.tick(15_000);
  assert.deepEqual(commands, ["BroadcastState", "BroadcastState", "RequestResync"]);
  offer(fixture, 3);
  assert.equal((await seat.unattended({}, { gone: false })).prompt, "game-3");
  t.mock.timers.tick(15_000);
  assert.equal(commands.length, 3);
  for (const input of [
    { type: "chooseAttackers", attackers: [], attackTargets: [] },
    { type: "chooseAction", actions: [MANA] },
  ]) {
    const auto = contextTable("auto");
    auto.prompt(4, input);
    t.mock.timers.tick(15_000);
    assert.deepEqual(auto.commands, ["BroadcastState", "RequestResync"]);
    auto.seat.receive({ type: "GameStarted", game_id: "game", room_id: "room", player_order: ["Dot"] });
    auto.view([]);
    auto.prompt(4, input);
    assert.equal(auto.seat.snapshot(true).prompt.id, "game-4");
    t.mock.timers.tick(15_000);
    assert.equal(auto.commands.length, 2);
  }
});

test("a saved choice answers the held prompt once a restore vote ends without a restore", async () => {
  for (const [end, answered] of [
    ["declined", [1, 3]],
    ["unavailable", [1, 3]],
    ["approved", [1]],
  ]) {
    const fixture = contextTable();
    const { seat, sent, view } = fixture;
    offer(fixture, 1);
    const answer = remember(seat);
    offer(fixture, 2, OTHER);
    await answer;
    view([], vote("pending"));
    offer(fixture, 3);
    assert.equal(seat.snapshot(true).prompt.id, "game-3");
    view([], vote(end));
    assert.deepEqual(ids(sent), answered);
    if (end !== "approved") assert.equal(seat.game.sent.outcome, null);
    view([], { turn: 5, ...vote(end) });
    assert.deepEqual(ids(sent), answered);
  }
});

const ACK = { type: "diceRolledAcknowledged" };
const ids = (sent) => sent.map(({ promptId }) => promptId);

test("a late refusal discards the opt-in even after a shared roll was acknowledged", async () => {
  const fixture = contextTable();
  const { seat, sent, view, refuse } = fixture;
  offer(fixture, 1);
  const answer = remember(seat);
  view([], { turn: 4 });
  assert.equal((await answer).answer.outcome, "accepted");
  offer(fixture, 2, { type: "diceRolled", rolls: [] }, "player-2");
  await seat.answer({ prompt: "game-2", output: ACK, waitMs: 0 });
  refuse(1);
  const { status, reason } = seat.status().game.remembering;
  assert.deepEqual([status, reason], ["discarded", "rejected"]);
  offer(fixture, 3);
  assert.equal(seat.snapshot(true).prompt.id, "game-3");
  assert.deepEqual(seat.game.remembered, {});
  assert.deepEqual(ids(sent), [1, 2]);
});

test("a refusal of an older duplicate treats an answer alike with and without an opt-in", async () => {
  for (const optIn of [false, true]) {
    const fixture = contextTable();
    const { seat, sent, view, refuse } = fixture;
    offer(fixture, 1, OTHER);
    const first = seat.answer({ prompt: "game-1", output: YES, waitMs: 0 });
    offer(fixture, 2);
    await first;
    const answer = optIn
      ? remember(seat, "game-2")
      : seat.answer({ prompt: "game-2", output: YES, waitMs: 0 });
    refuse(2, "stalePrompt");
    offer(fixture, 2);
    view([], { turn: 4 });
    const { answer: reply, prompt } = await answer;
    assert.equal(reply.outcome, "accepted");
    assert.equal(prompt, null);
    assert.equal(reply.rememberStatus, optIn ? "pending" : undefined);
    assert.deepEqual(ids(sent), [1, 2]);
  }
});

test("a prompt that opened during a restore vote settles the opt-in once the vote is declined", async () => {
  const fixture = contextTable();
  const { seat, view } = fixture;
  offer(fixture, 1);
  const answer = remember(seat);
  view([], { turn: 4 });
  await answer;
  view([], vote("pending"));
  offer(fixture, 2, OTHER);
  assert.equal(seat.status().game.remembering.status, "pending");
  view([], vote("declined"));
  assert.equal(seat.status().game.remembering.status, "saved");
  const second = remember(seat, "game-2");
  offer(fixture, 3, { ...MAULER, confirmLabel: "Pay" });
  await second;
  assert.equal(seat.remembered(SCOPE).filter(({ status }) => status === "saved").length, 2);
});

test("the last taken answer separates a new identical question from a reissued one", async () => {
  for (const [lastTakenPromptId, answered, status] of [
    [1, [1, 6], "saved"],
    [0, [1], "discarded"],
    [undefined, [1], "pending"],
  ]) {
    const fixture = contextTable();
    const { seat, sent, view } = fixture;
    offer(fixture, 1);
    const answer = remember(seat);
    view([], { turn: 4 });
    await answer;
    const extra = lastTakenPromptId === undefined ? {} : { lastTakenPromptId };
    offer(fixture, 6, MAULER, SCOPE.seat, {}, extra);
    assert.deepEqual(ids(sent), answered);
    assert.equal(seat.status().game.remembering.status, status);
    assert.equal(seat.snapshot(true).prompt?.id ?? null, answered.length === 1 ? "game-6" : null);
  }
});

test("a concession that makes the opt-in's answer stale leaves the reissued question open", async () => {
  // Forge names the prompt that is open now, or none before it reissues the question.
  for (const [open, extra] of [
    [undefined, { lastTakenPromptId: 0 }],
    [6, { lastTakenPromptId: 0 }],
    [undefined, {}],
    [6, {}],
  ]) {
    const fixture = contextTable();
    const { seat, sent, refuse } = fixture;
    offer(fixture, 1);
    const answer = remember(seat);
    if (open) offer(fixture, 6, MAULER, SCOPE.seat, {}, extra);
    fixture.engine({
      kind: "error",
      forPlayer: SCOPE.seat,
      error: { code: "stalePrompt", message: "not open", ...(open ? { promptId: open } : {}) },
    });
    offer(fixture, 6, MAULER, SCOPE.seat, {}, extra);
    await answer;
    assert.equal(seat.status().game.remembering.status, "discarded");
    assert.deepEqual(ids(sent), [1]);
    assert.equal(seat.snapshot(true).prompt?.id, "game-6");
    refuse(6, "stalePrompt");
    offer(fixture, 6, MAULER, SCOPE.seat, {}, extra);
    assert.deepEqual(ids(sent), [1]);
  }
});

test("a saved choice that Forge refuses is forgotten, a stale one is kept", async () => {
  for (const [refused, code, kept] of [
    [6, "unknownActionId", false],
    [1, "unknownActionId", false],
    [7, "stalePrompt", true],
  ]) {
    const fixture = contextTable();
    const { seat, sent, refuse } = fixture;
    offer(fixture, 1);
    const answer = remember(seat);
    offer(fixture, 6, MAULER, SCOPE.seat, {}, { lastTakenPromptId: 1 });
    await answer;
    assert.deepEqual(ids(sent), [1, 6]);
    refuse(refused, code);
    const { remembering } = seat.status().game;
    assert.equal(remembering.status, kept ? "saved" : "discarded");
    offer(fixture, 7, MAULER, SCOPE.seat, {}, { lastTakenPromptId: 1 });
    assert.deepEqual(ids(sent), [1, 6]);
    assert.equal(seat.snapshot(true).prompt?.id, "game-7");
    const own = seat.answer({ prompt: "game-7", output: YES, waitMs: 0 });
    offer(fixture, 8, MAULER, SCOPE.seat, {}, { lastTakenPromptId: 7 });
    await own;
    assert.deepEqual(ids(sent), kept ? [1, 6, 7, 8] : [1, 6, 7]);
  }
});

test("the same question under a new id from a host that names no taken answer is no proof", async () => {
  for (const value of [true, false]) {
    const fixture = contextTable();
    const { seat, sent, view } = fixture;
    offer(fixture, 1);
    const answer = remember(seat);
    view([], { turn: 4 });
    await answer;
    offer(fixture, 6);
    assert.equal(sent.length, 1);
    assert.equal(seat.snapshot(true).prompt.id, "game-6");
    assert.equal(seat.status().game.remembering.status, "pending");
    const again = { prompt: "game-6", output: { type: "decision", value }, waitMs: 0, brief: true };
    const reply = seat.answer(again);
    offer(fixture, 7, OTHER);
    await reply;
    const { status, reason } = seat.status().game.remembering;
    assert.deepEqual([status, reason], value ? ["saved", undefined] : ["discarded", "superseded"]);
    assert.equal(seat.remembered(SCOPE).length, value ? 1 : 0);
  }
});

test("replays every public Chronicle record in bounded pages without consuming another reader's cursor", () => {
  const { seat, view } = contextTable();
  const rows = Array.from({ length: 92 }, (_, index) => line(index + 1));
  rows[41].text = "⛰".repeat(26_000);
  view([turn([...rows, rows[91]])]);
  const { entries: _, ...metadata } = turn(rows);
  const replayed = [];
  let cursor;
  let chunks = [];
  for (let count = 0; count < 20; count++) {
    const { journal } = seat.context({ ...SCOPE, limit: 19, cursor });
    assert.deepEqual(seat.context({ ...SCOPE, limit: 19, cursor }).journal, journal);
    assert.equal(journal.head, 92);
    assert.deepEqual(journal.gaps, []);
    assert.notEqual(journal.cursor, cursor);
    replayed.push(...journal.entries);
    if (journal.fragment) {
      const { offset, totalBytes, base64 } = journal.fragment;
      const part = Buffer.from(base64, "base64");
      assert.ok(part.length <= 24 * 1024);
      assert.equal(
        offset,
        chunks.reduce((sum, chunk) => sum + chunk.length, 0),
      );
      chunks.push(part);
      if (offset + part.length === totalBytes) {
        replayed.push(JSON.parse(Buffer.concat(chunks).toString()));
        chunks = [];
      }
    }
    cursor = journal.cursor;
    if (!journal.hasMore) break;
  }
  assert.deepEqual(
    replayed,
    rows.map((entry) => ({ turn: metadata, entry })),
  );
  assert.deepEqual(seat.context({ ...SCOPE, cursor }).journal.entries, []);
  assert.equal(seat.game.logRead, undefined);
  assert.equal(seat.attendedUntil, 0);
});

test("a cursor survives reconnect, detects rewind with reused IDs, and signals unavailable entries", () => {
  const first = contextTable();
  first.view([turn([line(1), line(2)])]);
  const { cursor } = first.seat.context(SCOPE).journal;
  const resumed = contextTable();
  resumed.view([turn([line(1), line(2), line(3)])]);
  const delta = resumed.seat.context({ ...SCOPE, cursor }).journal;
  assert.deepEqual(
    delta.entries.map(({ entry }) => entry),
    [line(3)],
  );
  resumed.view([turn([line(1, "Changed on rewind"), line(2), line(3)])]);
  const rewritten = resumed.seat.context({ ...SCOPE, cursor }).journal;
  assert.equal(rewritten.reset, "historyChanged");
  assert.equal(rewritten.entries[0].entry.text, "Changed on rewind");
  resumed.view([turn([line(3), line(5)])]);
  const retained = resumed.seat.context({ ...SCOPE, cursor }).journal;
  assert.equal(retained.reset, "retention");
  assert.deepEqual(retained.gaps, [
    { from: 1, to: 2 },
    { from: 4, to: 4 },
  ]);
  assert.deepEqual(
    retained.entries.map(({ entry }) => entry.id),
    ["3", "5"],
  );
  assert.throws(() => resumed.seat.context({ ...SCOPE, cursor: "1:forged" }), {
    code: "invalidCursor",
  });
});

test("a commander is marked wherever it is visible, also before it ever cost more", () => {
  const { seat, view } = contextTable();
  const card = (name, more) => ({ id: name, identity: { name }, visibility: "visible", ...more });
  const cards = [card("Ardenn", { commanderTax: 0 }), card("Rograkh", { commanderTax: 2 }), card("Sram")];
  view([turn([line(1)])], { zones: [{ ownerId: "player-1", zone: "battlefield", count: 3, cards }] });
  const shown = seat.context(SCOPE).view.players[1].battlefield;
  assert.deepEqual(
    shown.map(({ name, commander, commanderTax }) => [name, commander, commanderTax]),
    [["Ardenn", true, undefined], ["Rograkh", true, 2], ["Sram", undefined, undefined]],
  );
});

test("context reads only the requested game and seat and keeps hidden cards out of the public view", async () => {
  const { seat, view, prompt } = contextTable();
  const card = (name, visibility = "visible") => ({ id: name, identity: { name }, visibility });
  view([turn([line(1)])], {
    zones: [
      { ownerId: "player-0", zone: "hand", count: 1, cards: [card("Own card")] },
      { ownerId: "player-1", zone: "hand", count: 1, cards: [card("Other hand")] },
      {
        ownerId: "player-1",
        zone: "battlefield",
        count: 1,
        cards: [card("Hidden card", "hidden")],
      },
    ],
  });
  assert.throws(() => seat.context({ ...SCOPE, game: "another" }), { code: "staleScope" });
  assert.throws(() => seat.context({ ...SCOPE, seat: "player-1" }), { code: "staleScope" });
  const wake = seat.unattended({ after: null }, { gone: false });
  seat.context(SCOPE);
  prompt(11, { type: "chooseAction", actions: [CAST] });
  const result = seat.context(SCOPE);
  assert.equal(result.prompt.input.actions[0].id, CAST.id);
  assert.equal(result.hand[0].name, "Own card");
  assert.equal(result.view.players[1].handCount, 1);
  assert.doesNotMatch(JSON.stringify(result.view), /Own card|Other hand|Hidden card/);
  assert.doesNotMatch(JSON.stringify(result), /Hidden card/);
  assert.deepEqual(result.known, [
    { zone: "hand", id: "Other hand", name: "Other hand", ownerId: "player-1" },
  ]);
  assert.equal((await wake).prompt, "game-11");
});

test("scoped context keeps a concealed card targetable without disclosing its face", () => {
  const { seat, view, engine } = contextTable();
  const facedown = {
    id: "opaque-board-id",
    identity: { name: "Synthetic concealed face", isToken: true },
    visibility: "visible",
    isFaceDown: true,
    types: ["Creature"],
    supertypes: ["Legendary"],
    subtypes: ["Eldrazi", "Dragon"],
    power: "3",
    toughness: "3",
    keywords: ["Annihilator"],
    grantedKeywords: ["Double strike"],
    tapped: true,
    isAttacking: true,
    attackTargetId: "player-2",
    attackingPlayerId: "player-2",
    ownerId: "player-0",
    controllerId: "player-1",
    counters: { shield: 1 },
    text: "Synthetic concealed text",
    manaCost: "{W}",
    effectiveManaCost: "{2}{W}",
    commanderTax: 2,
    classLevel: 3,
    unlockedDoors: ["left"],
    choices: [{ value: "Synthetic concealed choice" }],
    isTransformed: true,
    isCopy: true,
    isPlotted: true,
    zone: "battlefield",
    summoningSick: true,
    pendingEffects: ["Synthetic concealed return"],
  };
  const stolen = { ...facedown, id: "opaque-stolen-id", controllerId: "player-2" };
  const hiddenStack = {
    id: "opaque-stack-id",
    identity: { name: "Synthetic concealed spell" },
    controllerId: "player-1",
    sourceId: facedown.id,
    text: "Synthetic concealed effect",
  };
  const hiddenStackWithSource = {
    ...hiddenStack,
    id: "opaque-other-stack-id",
    sourceId: "opaque-stack-source",
    sourceCard: { ...facedown, id: "opaque-stack-source" },
  };
  const publicEntry = { ...line(1, "A face-down card attacks"), cards: [] };
  view([turn([publicEntry])], {
    zones: [
      { ownerId: "player-1", zone: "battlefield", count: 1, cards: [facedown] },
      { ownerId: "player-2", zone: "battlefield", count: 1, cards: [stolen] },
    ],
    stack: [hiddenStack, hiddenStackWithSource],
    checkpoints: [{ log: ["Synthetic concealed checkpoint"] }],
  });
  const offer = (promptId, input, sourceCard) =>
    engine({
      kind: "prompt",
      forPlayer: SCOPE.seat,
      prompt: {
        promptId,
        sourceCard,
        sourceAbilityText: "Synthetic concealed ability",
        input,
      },
    });
  offer(
    11,
    {
      type: "chooseAction",
      actions: [
        { ...CAST, cardId: facedown.id, label: "Synthetic concealed action", faceIndex: 1 },
        { ...MANA, targetId: hiddenStack.id },
      ],
    },
    { ...stolen, isFaceDown: false },
  );
  const result = seat.context(SCOPE);
  const privateData = /Synthetic concealed|Eldrazi|Dragon|Legendary|Annihilator|Double strike/;
  assert.doesNotMatch(JSON.stringify(result), privateData);
  const publicCard = {
    name: "Face-down card",
    isFaceDown: true,
    types: "Creature",
    pt: "3/3",
    tapped: true,
    isAttacking: true,
    attackTargetId: "player-2",
    attackingPlayerId: "player-2",
    ownerId: "player-0",
    counters: { shield: 1 },
  };
  assert.deepEqual(result.view.players[1].battlefield, [
    { id: facedown.id, ...publicCard, controllerId: "player-1" },
  ]);
  assert.deepEqual(result.view.players[2].battlefield, [
    { id: stolen.id, ...publicCard, controllerId: "player-2" },
  ]);
  assert.deepEqual(result.view.stack, [
    { id: hiddenStack.id, controllerId: "player-1" },
    { id: hiddenStackWithSource.id, controllerId: "player-1" },
  ]);
  assert.deepEqual(
    result.journal.entries.map(({ entry }) => entry),
    [publicEntry],
  );
  assert.equal(result.prompt.source, undefined);
  assert.equal(result.prompt.sourceAbilityText, undefined);
  assert.equal(result.prompt.names[facedown.id], undefined);
  assert.equal(result.prompt.names[hiddenStack.id], undefined);
  assert.deepEqual(result.prompt.input.actions, [
    { id: CAST.id, type: CAST.type, cardId: facedown.id },
    { ...MANA, targetId: hiddenStack.id },
  ]);

  offer(
    12,
    {
      type: "reorder",
      presentation: { title: "Synthetic concealed trigger", targets: [] },
      items: [{ id: "trigger", card: facedown, oracle: "Synthetic concealed trigger" }],
    },
    stolen,
  );
  const reorder = seat.context(SCOPE).prompt;
  assert.doesNotMatch(JSON.stringify(reorder), privateData);
  assert.deepEqual(reorder.input.items, [
    { id: "trigger", card: { id: facedown.id, visibility: "hidden" } },
  ]);

  const target = { id: facedown.id, kind: "card", intent: "tap" };
  offer(13, {
    type: "payManaCost",
    cardId: stolen.id,
    cardName: stolen.identity.name,
    manaCost: "{2}{G}{G}",
    presentation: {
      title: "Synthetic concealed cost",
      targets: [{ ...target, oracle: "Synthetic concealed target" }],
    },
    actions: [],
    canConfirmFromPool: true,
    cancellable: true,
  });
  const payment = seat.context(SCOPE).prompt;
  assert.doesNotMatch(JSON.stringify(payment), privateData);
  assert.equal(payment.input.cardId, stolen.id);
  assert.equal(payment.input.manaCost, undefined);
  assert.deepEqual(payment.input.presentation.targets, [target]);
  assert.deepEqual(payment.answer, [{ type: "pay", auto: false }, { type: "cancel" }]);
});

test("scoped context shows the seat its own face-down card and what it can do", () => {
  const { seat, view, prompt } = contextTable();
  const own = {
    id: "own",
    identity: { name: "Own morph" },
    visibility: "visible",
    isFaceDown: true,
    types: ["Creature"],
    power: "2",
    toughness: "2",
    ownerId: "player-1",
    controllerId: "player-0",
    zone: "battlefield",
  };
  view([], { zones: [{ ownerId: "player-0", zone: "battlefield", count: 1, cards: [own] }] });
  const turnUp = { ...CAST, type: "activateAbility", cardId: own.id, label: "Turn face up" };
  prompt(11, { type: "chooseAction", actions: [turnUp] });
  const context = seat.context(SCOPE);
  const [shown] = context.view.players[0].battlefield;
  assert.deepEqual([shown.name, shown.pt, shown.isFaceDown], ["Own morph", "2/2", true]);
  assert.deepEqual(context.prompt.input.actions, [turnUp]);
  assert.equal(context.prompt.names[own.id], "Own morph");
});

test("a public spell does not name the concealed card it targets", () => {
  const { seat, view } = contextTable();
  const facedown = {
    id: "facedown",
    identity: { name: "Secret face" },
    visibility: "visible",
    isFaceDown: true,
    types: ["Creature"],
    controllerId: "player-1",
    zone: "battlefield",
  };
  const spell = (id, target) => ({
    id,
    controllerId: "player-0",
    sourceId: `${id}-card`,
    sourceCard: {
      id: `${id}-card`,
      identity: { name: "Murder" },
      zone: "stack",
      text: "Destroy target creature.",
    },
    text: `Destroy ${target}.`,
    targets: [{ kind: "card", id: target, intent: "hostile", oracle: `Destroy ${target}.` }],
  });
  const hidden = spell("hidden", facedown.id);
  hidden.text = hidden.targets[0].oracle = "Destroy Secret face.";
  const open = spell("open", "bear");
  view([], {
    zones: [{ ownerId: "player-1", zone: "battlefield", count: 1, cards: [facedown] }],
    stack: [hidden, open],
  });
  const { view: shown } = seat.context(SCOPE);
  assert.doesNotMatch(JSON.stringify(shown), /Secret/);
  assert.deepEqual(shown.stack, [
    {
      id: "hidden",
      controllerId: "player-0",
      name: "Murder",
      sourceId: "hidden-card",
      text: "Destroy target creature.",
      targets: [{ kind: "card", id: facedown.id, intent: "hostile" }],
    },
    {
      id: "open",
      controllerId: "player-0",
      name: "Murder",
      sourceId: "open-card",
      text: open.text,
      targets: open.targets,
    },
  ]);
});

test("a prompt the node repeats without a new game start is open again", async () => {
  const { seat, prompt, sent, view } = contextTable();
  const choice = { type: "chooseAction", actions: [CAST] };
  const answer = { prompt: "game-11", output: { type: "act", actionId: CAST.id }, waitMs: 0 };
  prompt(11, choice);
  const lost = seat.answer(answer);
  prompt(11, choice);
  assert.equal((await lost).answer.outcome, "notDelivered");
  assert.equal((await seat.unattended({}, { gone: false })).prompt, "game-11");
  const second = seat.answer(answer);
  view([], { turn: 4 });
  assert.equal((await second).answer.outcome, "accepted");
  assert.deepEqual(
    sent.map(({ promptId }) => promptId),
    [11, 11],
  );
});

test("a repeated prompt is open again although the state before it confirmed the lost answer", async () => {
  const { seat, prompt, view } = contextTable();
  const choice = { type: "chooseAction", actions: [CAST] };
  prompt(11, choice);
  const output = { type: "act", actionId: CAST.id };
  const lost = seat.answer({ prompt: "game-11", output, waitMs: 0 });
  view([], { turn: 4 });
  assert.equal((await lost).answer.outcome, "accepted");
  prompt(11, choice);
  const { game } = seat.status();
  assert.equal(game.openPrompt, "game-11");
  assert.deepEqual(game.lastAnswer, { prompt: "game-11", outcome: "notDelivered" });
});

test("a stale answer is refused in the order Forge reports it and the open prompt opens once", async () => {
  const { seat, prompt, refuse, view } = contextTable();
  const choice = { type: "chooseAction", actions: [CAST] };
  prompt(11, choice);
  void seat.answer({ prompt: "game-11", output: { type: "act", actionId: CAST.id }, waitMs: 0 });
  view([], { turn: 4 });
  prompt(12, choice);
  assert.equal(seat.status().game.lastAnswer.outcome, "accepted");
  const woken = await seat.unattended({}, { gone: false });
  const { opening } = seat.game;
  refuse(12, "stalePrompt");
  prompt(12, choice);
  const { game } = seat.status();
  assert.deepEqual([game.openPrompt, game.lastAnswer.outcome], ["game-12", "rejected"]);
  assert.equal(seat.game.opening, opening);
  const again = { after: woken.prompt, afterScope: woken, againInMs: 0 };
  assert.deepEqual(await seat.unattended(again, { gone: false }), woken);
});

test("a stale refusal does not reopen a prompt that is already answered", async () => {
  const { seat, prompt, refuse, sent, view } = contextTable("auto");
  const pass = { type: "chooseAction", actions: [MANA] };
  prompt(11, pass);
  view([], { turn: 4 });
  prompt(12, pass);
  refuse(12, "stalePrompt");
  prompt(12, pass);
  assert.deepEqual(
    sent.map(({ promptId }) => promptId),
    [11, 12],
  );
  assert.equal(seat.status().game.openPrompt, undefined);
  view([], { turn: 5 });
  prompt(12, pass);
  assert.deepEqual(
    sent.map(({ promptId }) => promptId),
    [11, 12, 12],
  );
});

test("controller claims are unranked, exclusive, expiring, and give the open prompt back to Dot", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"] });
  const { seat, prompt, engine, sent } = contextTable();
  const choice = { type: "chooseAction", actions: [CAST] };
  prompt(11, choice);
  const old = await seat.unattended({}, { gone: false });
  const claim = () => seat.claimController({ ...SCOPE, expiresAt: Date.now() + 10_000 });
  seat.setRoom({ ...HOSTED, ranked: { enabled: true } });
  assert.throws(claim, { code: "controllerUnavailable" });
  seat.setRoom({ ...HOSTED, ranked: undefined });
  assert.throws(claim, { code: "controllerUnavailable" });
  seat.setRoom(HOSTED);
  const lease = claim();
  assert.throws(claim, { code: "controllerBusy" });
  assert.equal((await seat.wait({ timeoutMs: 0, brief: true })).prompt, null);
  const controller = { ...SCOPE, controller: lease.id };
  const answer = { prompt: "game-11", output: { type: "act", actionId: CAST.id }, waitMs: 0 };
  await assert.rejects(seat.answer(answer), { code: "controllerBusy" });
  await assert.rejects(seat.answer({ ...answer, ...controller, prompt: "game-10" }), {
    code: "stalePrompt",
  });
  const first = seat.answer({ ...answer, ...controller });
  await assert.rejects(seat.answer({ ...answer, ...controller }), { code: "duplicateAnswer" });
  engine({ kind: "state", forPlayer: SCOPE.seat, state: { gameView: { ...VIEW, turn: 4 } } });
  assert.equal((await first).answer.outcome, "accepted");
  assert.equal(sent.length, 1);
  prompt(12, choice);
  seat.releaseController(lease.id);
  seat.releaseController(lease.id);
  const awake = await seat.unattended({ after: old.prompt }, { gone: false });
  assert.equal(awake.prompt, "game-12");
  assert.notEqual(awake.handoff, lease.id);
  await assert.rejects(seat.answer({ ...answer, ...controller }), { code: "staleController" });
  const replacement = seat.claimController({ ...SCOPE, expiresAt: Date.now() + 35 });
  seat.releaseController(lease.id);
  assert.equal(seat.control.id, replacement.id);
  const handedOff = seat.unattended({ after: awake.prompt, afterScope: awake }, { gone: false });
  t.mock.timers.tick(35);
  const fallback = await handedOff;
  assert.equal(fallback.prompt, awake.prompt);
  assert.notEqual(fallback.handoff, awake.handoff);
  assert.equal(seat.control, null);
});

for (const [mode, input, output, decider] of [
  ["auto", { type: "chooseAction", actions: [MANA] }, { type: "pass" }],
  ["full", { type: "chooseNumber", min: 2, max: 2 }, { type: "numberDecision", chosenNumber: 2 }],
  [
    "auto",
    { type: "diceRolled", rolls: [{ playerId: "player-2", value: 20 }] },
    { type: "diceRolledAcknowledged" },
    "player-2",
  ],
]) {
  test(`only the controller answers ${input.type} starting in ${mode} mode`, async (t) => {
    const { seat, prompt, sent, view } = contextTable(mode);
    const lease = seat.claimController({ ...SCOPE, expiresAt: Date.now() + 10_000 });
    t.after(() => seat.releaseController(lease.id));

    prompt(11, input, decider);
    assert.deepEqual(sent, []);
    seat.setMode("auto");
    assert.equal(seat.status().mode, "auto");
    assert.deepEqual(sent, []);
    const answer = { prompt: "game-11", output, waitMs: 0 };
    await assert.rejects(seat.answer(answer), { code: "controllerBusy" });
    assert.throws(() => seat.submit(seat.game, output), { code: "controllerBusy" });
    assert.throws(() => seat.submit(seat.game, output, { auto: "answer" }), {
      code: "controllerBusy",
    });

    const controlledAnswer = { ...SCOPE, ...answer, controller: lease.id };
    const pending = seat.answer(controlledAnswer);
    await assert.rejects(seat.answer(controlledAnswer), { code: "duplicateAnswer" });
    view([], { turn: 4 });
    const outcome = input.type === "diceRolled" ? "awaitingOtherSeats" : "accepted";
    assert.equal((await pending).answer.outcome, outcome);
    seat.releaseController(lease.id);
    assert.deepEqual(
      sent.map(({ promptId }) => promptId),
      [11],
    );
  });
}

test("only a valid handoff resumes automatic answers to the pending prompt, once", async (t) => {
  const { seat, prompt, sent } = contextTable("auto");
  const lease = seat.claimController({ ...SCOPE, expiresAt: Date.now() + 10_000 });
  t.after(() => seat.releaseController(lease.id));
  const input = { type: "chooseAction", actions: [MANA] };
  prompt(11, input);
  seat.releaseController("wrong-controller");
  assert.equal(seat.control.id, lease.id);
  assert.deepEqual(sent, []);

  seat.releaseController(lease.id);
  seat.releaseController(lease.id);
  assert.deepEqual(
    sent.map(({ promptId }) => promptId),
    [11],
  );
  await assert.rejects(
    seat.answer({ ...SCOPE, controller: lease.id, prompt: "game-11", output: { type: "pass" } }),
    { code: "staleController" },
  );
});

for (const mode of ["full", "auto"]) {
  test(`a late voice refusal hands the same prompt back to Dot once in ${mode} mode`, async (t) => {
    const { seat, prompt, refuse, sent, view } = contextTable(mode);
    const original = { type: "chooseAction", actions: [MANA, CAST] };
    const reopened = { type: "chooseAction", actions: [MANA] };
    prompt(11, original);
    const caller = { gone: false };
    const previous = await seat.unattended({}, caller);
    const lease = seat.claimController({ ...SCOPE, expiresAt: Date.now() + 10_000 });
    t.after(() => {
      caller.gone = true;
      seat.releaseController(lease.id);
      seat.changed();
    });
    const controller = { ...SCOPE, controller: lease.id };
    const voice = {
      ...controller,
      prompt: previous.prompt,
      output: { type: "act", actionId: CAST.id },
    };
    assert.deepEqual(await seat.controllerDecision(controller, caller), {
      prompt: previous.prompt,
      opening: 1,
    });
    const first = seat.answer(voice);
    view([], { turn: 4 });
    assert.deepEqual((await first).answer, { prompt: previous.prompt, outcome: "accepted" });
    const streamClosed = assert.rejects(
      seat.controllerDecision({ ...controller, after: 1 }, { gone: false }),
      { code: "staleController" },
    );

    refuse(99);
    refuse();
    assert.equal(seat.control.id, lease.id);
    assert.equal(seat.status().game.lastAnswer.outcome, "accepted");
    let delivery = seat.unattended({ after: previous.prompt, afterScope: previous }, caller);
    const waitCaller = {};
    let wait;
    if (mode === "auto") {
      seat.callers.add(waitCaller);
      wait = seat.wait({ timeoutMs: 1_000, brief: true });
    }

    refuse(11);
    assert.equal(seat.control, null);
    assert.equal(seat.status().game.lastAnswer.outcome, "rejected");
    assert.equal(seat.status().game.openPrompt, undefined);
    await streamClosed;
    prompt(11, reopened);
    assert.equal(sent.length, 1, "Auto must leave the refused prompt for Dot");

    if (wait) {
      const { prompt: waited } = await wait;
      assert.equal(waited?.id, previous.prompt);
      seat.attended(waitCaller, waited);
    } else {
      const handoff = await delivery;
      assert.equal(handoff.prompt, previous.prompt);
      assert.ok(handoff.handoff);
      delivery = seat.unattended({ after: handoff.prompt, afterScope: handoff }, caller);
    }
    seat.releaseController(lease.id);
    refuse(11);
    prompt(11, reopened);
    await Promise.resolve();
    caller.gone = true;
    seat.changed();
    assert.equal(await delivery, null, "The same handoff must not wake Dot twice");

    await assert.rejects(seat.answer(voice), { code: "staleController" });
    const dot = { prompt: previous.prompt, output: { type: "act", actionId: MANA.id }, waitMs: 0 };
    const second = seat.answer(dot);
    await assert.rejects(seat.answer(dot), { code: "duplicateAnswer" });
    view([], { turn: 5 });
    assert.equal((await second).answer.outcome, "accepted");
    assert.deepEqual(
      sent.map(({ promptId, action }) => [promptId, action.output]),
      [
        [11, { type: "act", actionId: CAST.id }],
        [11, { type: "act", actionId: MANA.id }],
      ],
    );
  });
}

test("a late voice refusal lets auto answer a different prompt that is already open", async (t) => {
  const { seat, prompt, refuse, sent, view } = contextTable("auto");
  const lease = seat.claimController({ ...SCOPE, expiresAt: Date.now() + 10_000 });
  t.after(() => seat.releaseController(lease.id));
  const choice = { type: "chooseAction", actions: [MANA] };
  prompt(11, choice);
  const voice = { ...SCOPE, controller: lease.id, prompt: "game-11", output: { type: "pass" } };
  const first = seat.answer(voice);
  view([], { turn: 4 });
  assert.equal((await first).answer.outcome, "accepted");
  prompt(12, choice);
  assert.deepEqual(await seat.controllerDecision({ ...voice, after: 1 }, { gone: false }), {
    prompt: "game-12",
    opening: 2,
  });

  refuse(11);
  assert.equal(seat.control, null);
  await assert.rejects(seat.answer({ ...voice, prompt: "game-12" }), { code: "staleController" });
  view([], { turn: 5 });
  assert.equal(seat.status().game.lastAnswer.outcome, "accepted");
  assert.equal(seat.status().game.openPrompt, undefined);
  assert.deepEqual(
    sent.map(({ promptId }) => promptId),
    [11, 12],
  );
});

test("a late voice refusal leaves the same prompt open for Dot after resync", async (t) => {
  const { seat, prompt, refuse, sent, view } = contextTable("auto");
  const claim = () => {
    const lease = seat.claimController({ ...SCOPE, expiresAt: Date.now() + 10_000 });
    t.after(() => seat.releaseController(lease.id));
    return { ...SCOPE, controller: lease.id };
  };
  const controller = claim();
  const choice = { type: "chooseAction", actions: [MANA] };
  prompt(11, choice);
  const pending = seat.answer({ ...controller, prompt: "game-11", output: { type: "pass" } });
  view([], { turn: 4 });
  assert.equal((await pending).answer.outcome, "accepted");

  seat.receive({ type: "GameStarted", game_id: "game", room_id: "room", player_order: ["Dot"] });
  claim();
  prompt(11, choice);
  assert.equal(seat.status().game.openPrompt, "game-11");
  refuse(11);
  assert.equal(seat.control, null);
  assert.equal((await seat.wait({ timeoutMs: 0, brief: true })).prompt?.id, "game-11");
  assert.deepEqual(
    sent.map(({ promptId }) => promptId),
    [11],
  );
});

test("voice can correct a refusal that arrives before the answer is accepted", async (t) => {
  const { seat, prompt, refuse, sent, view } = contextTable("auto");
  const lease = seat.claimController({ ...SCOPE, expiresAt: Date.now() + 10_000 });
  t.after(() => seat.releaseController(lease.id));
  const choice = { type: "chooseAction", actions: [MANA] };
  prompt(11, choice);
  const voice = { ...SCOPE, controller: lease.id, prompt: "game-11", output: { type: "pass" } };
  const first = seat.answer(voice);
  refuse(11);
  prompt(11, choice);
  assert.equal((await first).answer.outcome, "rejected");
  assert.equal(seat.control.id, lease.id);
  assert.equal(seat.game.handoff, null);
  assert.equal(sent.length, 1);
  const second = seat.answer({ ...voice, output: { type: "act", actionId: MANA.id } });
  view([], { turn: 4 });
  assert.equal((await second).answer.outcome, "accepted");
  assert.equal(sent.length, 2);
});

for (const [transition, game] of [
  ["resync", "game"],
  ["replacement", "next-game"],
]) {
  test(`game ${transition} clears the prompt before releasing its controller`, (t) => {
    const { seat, prompt, sent } = contextTable("auto");
    const lease = seat.claimController({ ...SCOPE, expiresAt: Date.now() + 10_000 });
    t.after(() => seat.releaseController(lease.id));
    const input = { type: "chooseAction", actions: [MANA] };
    prompt(11, input);
    seat.receive({ type: "GameStarted", game_id: game, room_id: "room", player_order: ["Dot"] });
    assert.equal(seat.control, null);
    assert.deepEqual(sent, []);
    prompt(11, input);
    assert.deepEqual(
      sent.map(({ promptId }) => promptId),
      [11],
    );
  });
}

test("expired voice controller falls back to Dot once and a replacement cannot replay the accepted prompt", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"] });
  const { seat, prompt, engine, sent } = contextTable();
  prompt(11, { type: "chooseAction", actions: [CAST] });
  const first = seat.claimController({ ...SCOPE, expiresAt: Date.now() + 35 });
  const handedOff = seat.unattended({}, { gone: false });
  t.mock.timers.tick(35);
  const wake = await handedOff;
  assert.equal(wake.prompt, "game-11");
  assert.equal(seat.control, null);
  const answer = { prompt: wake.prompt, output: { type: "act", actionId: CAST.id }, waitMs: 0 };
  await assert.rejects(seat.answer({ ...answer, ...SCOPE, controller: first.id }), {
    code: "staleController",
  });
  const pending = seat.answer(answer);
  engine({ kind: "state", forPlayer: SCOPE.seat, state: { gameView: { ...VIEW, turn: 4 } } });
  assert.equal((await pending).answer.outcome, "accepted");
  const second = seat.claimController({ ...SCOPE, expiresAt: Date.now() + 10_000 });
  await assert.rejects(seat.answer({ ...answer, ...SCOPE, controller: second.id }), {
    code: "duplicateAnswer",
  });
  assert.equal(sent.length, 1);
  seat.releaseController(second.id);
});

const VOICE_ORIGIN = "https://voice.example";
const VOICE_SUBJECT = "player";

function voiceFixture(t) {
  const directory = mkdtempSync(join(tmpdir(), "seat-voice-socket-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const path = join(directory, "voice.sock");
  return {
    directory,
    path,
    voice: new SeatVoice({
      socket: join(directory, "seat.sock"),
      origin: VOICE_ORIGIN,
      subject: VOICE_SUBJECT,
    }),
  };
}

function voiceStatus(path) {
  return new Promise((done, fail) =>
    get(
      {
        socketPath: path,
        path: "/voice",
        headers: { "x-manabrew-seat-user": VOICE_SUBJECT },
        signal: AbortSignal.timeout(1_000),
      },
      (reply) => {
        reply.resume();
        done(reply.statusCode);
      },
    ).on("error", fail),
  );
}

test("voice restarts on the socket left by a listener killed with SIGKILL", async (t) => {
  const { directory, path, voice } = voiceFixture(t);
  const moduleUrl = new URL("./seat-voice.mjs", import.meta.url).href;
  const child = spawn(
    process.execPath,
    [
      "--input-type=module",
      "--eval",
      `import { SeatVoice } from ${JSON.stringify(moduleUrl)};
      const [path, socket, origin, subject] = process.argv.slice(1);
      await new SeatVoice({ socket, origin, subject }).listen(path);
      process.send("listening");`,
      path,
      join(directory, "seat.sock"),
      VOICE_ORIGIN,
      VOICE_SUBJECT,
    ],
    { stdio: ["ignore", "ignore", "inherit", "ipc"] },
  );
  const exit = once(child, "exit");
  try {
    const [ready] = await Promise.race([
      once(child, "message", { signal: AbortSignal.timeout(5_000) }),
      exit,
    ]);
    assert.equal(ready, "listening");
    assert.equal(await voiceStatus(path), 200);
    assert.ok(child.kill("SIGKILL"));
    assert.deepEqual(await exit, [null, "SIGKILL"]);
    assert.ok(lstatSync(path).isSocket());
  } finally {
    child.kill("SIGKILL");
    await exit;
  }

  const server = await voice.listen(path);
  try {
    assert.equal(lstatSync(path).mode & 0o777, 0o600);
    assert.equal(await voiceStatus(path), 200);
  } finally {
    await new Promise((done) => server.close(done));
  }
  assert.throws(() => lstatSync(path), { code: "ENOENT" });
});

test("voice preserves a live listener and its socket inode", async (t) => {
  const { path, voice } = voiceFixture(t);
  await using live = createServer((_, reply) => reply.writeHead(204).end());
  const listening = once(live, "listening");
  live.listen(path);
  await listening;
  const { ino } = lstatSync(path);
  await assert.rejects(voice.listen(path), { code: "alreadyServing" });
  assert.equal(lstatSync(path).ino, ino);
  assert.equal(await voiceStatus(path), 204);
});

test("competing starts publish one voice listener", async (t) => {
  const { path, voice } = voiceFixture(t);
  const starts = await Promise.allSettled([voice.listen(path), voice.listen(path)]);
  for (const start of starts) {
    if (start.status === "fulfilled") t.after(() => new Promise((done) => start.value.close(done)));
  }
  assert.deepEqual(starts.map(({ status }) => status).sort(), ["fulfilled", "rejected"]);
  assert.equal(starts.find(({ status }) => status === "rejected").reason.code, "alreadyServing");
  assert.equal(await voiceStatus(path), 200);
});

test("voice leaves a file and a dangling symlink in place", async (t) => {
  const { directory, path, voice } = voiceFixture(t);
  writeFileSync(path, "keep");
  await assert.rejects(voice.listen(path), { code: "alreadyServing" });
  assert.equal(readFileSync(path, "utf8"), "keep");

  renameSync(path, join(directory, "saved"));
  symlinkSync("absent", path);
  await assert.rejects(voice.listen(path), { code: "alreadyServing" });
  assert.equal(readlinkSync(path), "absent");
});

test("voice leaves a socket it cannot connect to due to permissions", async (t) => {
  if (process.getuid() === 0) return t.skip("Requires an unprivileged user");
  const { path, voice } = voiceFixture(t);
  await using live = createServer();
  const listening = once(live, "listening");
  live.listen(path);
  await listening;
  chmodSync(path, 0o000);
  const { ino } = lstatSync(path);
  await assert.rejects(voice.listen(path), { code: "EACCES" });
  assert.equal(lstatSync(path).ino, ino);
});

test("closing voice preserves a listener that replaced its socket path", async (t) => {
  const { directory, path, voice } = voiceFixture(t);
  const original = await voice.listen(path);
  t.after(() => {
    if (original.listening) return new Promise((done) => original.close(done));
  });
  renameSync(path, join(directory, "old.sock"));
  await using replacement = createServer((_, reply) => reply.writeHead(204).end());
  const listening = once(replacement, "listening");
  replacement.listen(path);
  await listening;
  const { ino } = lstatSync(path);
  await new Promise((done) => original.close(done));
  assert.equal(lstatSync(path).ino, ino);
  assert.equal(await voiceStatus(path), 204);
});

const tick = () => new Promise((resolve) => setImmediate(resolve));
const play = { type: "chooseAction", actions: [CAST] };
const choose = ({ prompt }) => ({ prompt: prompt.id, answer: { type: "act", actionId: "cast" } });
const scope = { game: "game", seat: "player-0" };

const managedGame = {
  type: "GameStarted", room_id: "room", game_id: "game", player_order: ["Ada", "Dot", "Alex"],
};

function managedRelay(t, { reclaimed = true, status = "InGame", game = managedGame, takeover = false } = {}) {
  const { seat, prompt, wire } = api();
  seat.managed = () => "fixture";
  seat.game = null;
  seat.receive(managedGame);
  const saved = structuredClone(seat.identity);
  const room = { ...seat.room, status };
  const sent = [];
  const frame = (state) => ({ type: "StateUpdate", state: { forPlayer: "player-0", ...state } });
  const opening = frame({ kind: "prompt", prompt: { promptId: 7, decidingPlayerId: "player-0", input: play } });
  const deliver = (ws, msg) => ws.dispatchEvent(new MessageEvent("message", { data: JSON.stringify(msg) }));
  const original = globalThis.WebSocket;
  t.after(() => { globalThis.WebSocket = original; });
  globalThis.WebSocket = class extends EventTarget {
    static OPEN = 1;
    readyState = 1;
    constructor() {
      super();
      queueMicrotask(() => this.dispatchEvent(new Event("open")));
    }
    send(data) {
      const msg = JSON.parse(data);
      sent.push(msg);
      const replies = {
        Authenticate: [{ type: "AuthResult", success: true, reconnected: reclaimed }],
        ListRooms: takeover ? [{ type: "SessionTakenOver" }] : [{ type: "RoomList", rooms: [room] }],
        BroadcastState: [frame({ kind: "state", state: { gameView: { ...VIEW, turn: VIEW.turn + 1 } } })],
        RequestResync: [
          frame({ kind: "prompt", prompt: { ...opening.state.prompt, promptId: 6 } }),
          game, frame({ kind: "state", state: { gameView: VIEW } }), opening, opening,
        ],
      };
      for (const reply of replies[msg.type] ?? []) queueMicrotask(() => deliver(this, reply));
    }
    close() {}
  };
  const restart = () => {
    const next = new Seat({ name: saved.name, identity: structuredClone(saved), relay: seat.relay,
      saveIdentity() {}, log() {} });
    next.managed = seat.managed;
    startPlayer(next, { decide: choose, settleMs: 0 });
    t.after(() => clearInterval(next.keepalive));
    return next;
  };
  t.after(() => clearInterval(seat.keepalive));
  return { seat, wire, prompt, saved, sent, restart, deliver, opening };
}

test("managed Ada: a cold restart recovers only the relay's open prompt once", async (t) => {
  const { saved, sent, restart, deliver, opening } = managedRelay(t);
  const next = restart();
  assert.deepEqual(saved.binding, { game: "game", slot: "player-0", heldMs: 0 });
  await next.login("fixture");
  await tick();
  assert.equal(next.phase, "online");
  assert.equal(sent[0].identity.device, saved.device);
  deliver(next.ws, opening);
  await tick();
  assert.deepEqual(sent.map((m) => m.type), ["Authenticate", "ListRooms", "RequestResync", "BroadcastState"]);
  assert.equal(sent.at(-1).state.promptId, 7);
});

test("managed Ada: duplicate automatic pass after submission is not a new opening", async (t) => {
  const { restart, deliver, sent, opening } = managedRelay(t);
  const next = restart();
  await next.login("fixture");
  await tick();
  const pass = structuredClone(opening);
  pass.state.prompt.promptId = 8;
  pass.state.prompt.input = { type: "chooseAction", actions: [MANA] };
  deliver(next.ws, pass);
  deliver(next.ws, pass);
  await tick();
  deliver(next.ws, pass);
  assert.deepEqual(sent.filter((m) => m.state).map((m) => m.state.promptId), [7, 8]);
});

test("managed Ada: a disconnected decision cannot answer on the replacement socket", async (t) => {
  const { seat, wire, prompt, sent } = managedRelay(t);
  seat.credential = { key: "fixture" };
  prompt(5, play);
  seat.closed(seat.ws);
  assert.equal(seat.phase, "reconnecting");
  assert.ok(await seat.until(() => seat.phase === "online", 3000));
  await tick();
  assert.deepEqual(wire, []);
  assert.deepEqual(sent.filter((m) => m.state).map((m) => m.state.promptId), [7]);
  assert.ok(!sent.some((m) => ["JoinRoom", "StartGame"].includes(m.type)));
});

test("managed Ada: a finished game retains rematch scope without answering or restarting play", async (t) => {
  const { restart, sent } = managedRelay(t, { status: "Finished" });
  const next = restart();
  await next.login("fixture");
  assert.equal(next.requireGame("game").over, "finished");
  assert.deepEqual(sent.map((m) => m.type), ["Authenticate", "ListRooms", "RequestResync"]);
  next.setRoom({ ...next.room, status: "InGame" });
  next.receive({ ...managedGame, game_id: "rematch" });
  assert.equal(next.identity.binding.game, "rematch");
});

test("managed Ada: temporary access failure is retryable", async (t) => {
  const { seat } = api({ shared: true });
  seat.managed = () => "fixture";
  t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 503 }));
  await assert.rejects(seat.relayAccess(), { code: "siteError" });
});

for (const [label, args] of [
  ["takeover while awaiting the room list", { takeover: true }],
  ["missing reclaim", { reclaimed: false }],
  ["expired game", { status: "Lobby" }],
  ["another game", { game: { ...managedGame, game_id: "other" } }],
  ["another slot", { game: { ...managedGame, player_order: ["Dot", "Ada"] } }],
]) test("managed Ada: stop on " + label, async (t) => {
  const { restart, sent } = managedRelay(t, args);
  const next = restart();
  await assert.rejects(next.login("fixture"), { code: "seatLost" });
  assert.equal(next.phase, "failed");
  assert.ok(sent.every((m) => ["Authenticate", "ListRooms", "RequestResync"].includes(m.type)));
  await next.sessionEnd(60_000);
});

test("managed Ada: four hours never cut off play, game over releases the idle clock", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"] });
  const { seat } = api();
  seat.managed = () => "fixture";
  let done = false;
  void seat.sessionEnd(3600_000).then(() => { done = true; });
  t.mock.timers.tick(5 * 3600_000);
  await Promise.resolve();
  assert.equal(done, false);
  seat.endGame("finished");
  seat.changed();
  await Promise.resolve();
  t.mock.timers.tick(3600_001);
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(done, true);
});

test("managed Ada: an expired site cookie is renewed once without retrying rejection", async (t) => {
  const { seat } = api({ shared: true });
  seat.credential = { cookie: "expired" };
  let reads = 0;
  seat.managed = () => { reads++; return "fixture"; };
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    calls.push(url.pathname);
    return new Response(null, { status: url.pathname === "/config.js" ? 401 : 403 });
  });
  await assert.rejects(seat.relayAccess(), { code: "loginRefused" });
  assert.equal(reads, 1);
  assert.deepEqual(calls, ["/config.js", "/auth/manabrew-access"]);
});

function api(options = {}) {
  const { seat, engine, prompt, refuse } = table("full");
  seat.name = seat.identity.name = "Ada";
  seat.setRoom({
    room_id: "room",
    status: "InGame",
    engine: "Forge",
    hosted: true,
    ranked: { enabled: true },
    players: ["Ada", "Dot", "Alex"].map((username) => ({ username, connected: true })),
  });
  const wire = [];
  seat.ws.send = (data) => wire.push(JSON.parse(data));
  if (options.shared) Object.assign(seat, { relay: undefined, base: new URL("https://example.test") });
  startPlayer(seat, { decide: choose, settleMs: 0, ...options });
  const accept = (n) =>
    engine({ kind: "state", forPlayer: "player-0", state: { gameView: { ...VIEW, turn: n } } });
  const others = (n) =>
    engine({ kind: "state", forPlayer: "player-0",
      state: { gameView: { ...VIEW, turn: n, activePlayerId: "player-2", priorityPlayerId: "player-2" } } });
  return { seat, wire, engine, prompt, refuse, accept, others };
}

test("API seat: no provider, shared identity, second decision owner or fabricated prompt", async () => {
  const { seat: dot } = table("auto");
  assert.throws(() => startPlayer(dot, { decide: choose }), { code: "controllerBusy" });
  dot.name = "Ada";
  assert.throws(() => startPlayer(dot), { code: "grantUnavailable" });
  dot.relay = "wss://example.test";
  assert.throws(() => startPlayer(dot, { decide: choose }), { code: "grantUnavailable" });
  const { seat, wire, prompt, accept } = api();
  assert.throws(() => startPlayer(seat, { decide: choose }), { code: "controllerBusy" });
  assert.throws(() => seat.claimController(scope), { code: "controllerBusy" });
  prompt(1, play, "player-2");
  prompt(2, { type: "chooseAction", actions: [MANA] });
  assert.equal(wire[0].state.action.output.type, "pass");
  prompt(3, play);
  prompt(3, play);
  await assert.rejects(seat.answer({ prompt: "game-3", output: { type: "pass" } }), {
    code: "controllerBusy",
  });
  await tick();
  assert.deepEqual(
    wire.map((m) => m.state.promptId),
    [2, 3],
  );
  accept(4);
  await tick();
  assert.equal(seat.timings().summary["simulation+quiet"].n, 1);
  assert.equal(seat.room.ranked.enabled, true);
});

test("API seat: reject invalid output, resync, consume only a fresh native opening", async () => {
  let n = 0;
  const { wire, prompt, seat, accept } = api({
    decide: (context) =>
      ++n === 1
        ? { prompt: context.prompt.id, answer: { type: "act", actionId: "not-offered" } }
        : choose(context),
  });
  prompt(1, play);
  await tick();
  assert.deepEqual(wire, [{ type: "RequestResync" }]);
  seat.changed();
  assert.equal(n, 1);
  prompt(1, play);
  await tick();
  accept(4);
  await tick();
  assert.equal(wire[1].state.action.output.actionId, "cast");
  assert.equal(n, 2);
  assert.equal(wire.length, 2);
});

for (const [mode, enabled] of [["loopback", undefined], ["ranked", true], ["casual", false]]) {
  test(`API seat (${mode}): late completion after reconnect cannot race a fresh decision`, async () => {
    let count = 0;
    const gate = Promise.withResolvers();
    const { seat, wire, prompt, accept } = api({
      shared: enabled !== undefined,
      decide: async (context) => {
        if (++count === 1) await gate.promise;
        return choose(context);
      },
    });
    if (enabled !== undefined) seat.room.ranked.enabled = enabled;
    prompt(7, play);
    seat.setPhase("reconnecting");
    seat.ws = { ...seat.ws };
    seat.receive({ type: "GameStarted", game_id: "game", room_id: "room", player_order: ["Ada", "Dot", "Alex"] });
    seat.setPhase("online");
    prompt(7, play);
    assert.equal(count, 1);
    gate.resolve();
    await tick();
    assert.equal(count, 2);
    assert.equal(wire.length, 1);
    accept(4);
    await tick();
    prompt(7, play); // native notDelivered after a provisional state confirmation
    await tick();
    assert.equal(wire.length, 2);
    accept(6);
    await tick();
    assert.equal(seat.timings().summary["simulation+quiet"].n, 1);
  });
}

test("API seat: model timeout causes visible readback, not a late answer", async () => {
  let calls = 0;
  const { seat, prompt, wire, accept } = api({
    timeoutMs: 5,
    decide: async (ctx, signal) => {
      if (++calls === 1) await once(signal, "abort");
      return choose(ctx);
    },
  });
  prompt(4, play);
  await new Promise((resolve) => setTimeout(resolve, 25));
  assert.deepEqual(wire, [{ type: "RequestResync" }]);
  assert.equal(seat.game.prompt, null, "waiting for a native reissue");
  assert.equal(seat.status().phase, "online", "the transport remains connected");
  assert.equal(seat.status().needsReadback, true, "lost resync is visible");
  seat.changed();
  assert.equal(calls, 1, "no blind retry");
  prompt(4, play);
  await tick();
  assert.equal(wire[1].state.promptId, 4);
  assert.equal(calls, 2);
  accept(5);
  await tick();
  assert.equal(
    seat.status().needsReadback,
    undefined,
    "fresh confirmed decision clears the warning",
  );
});

test("Room chat, private context and stalled speech cannot cross or delay the seat", async () => {
  const hold = Promise.withResolvers();
  let dialog, decision, chatSignal;
  const { seat, wire, prompt, engine, accept } = api({
    decide: (ctx) => {
      decision = ctx;
      return choose(ctx);
    },
    converse: async (ctx, signal) => {
      dialog = ctx;
      chatSignal = signal;
      await hold.promise;
      return "Hallo!";
    },
  });
  const zone = (id, name, visibility = "visible") => ({
    zone: "hand",
    ownerId: id,
    count: 1,
    cards: [{ id, identity: { name }, visibility }],
  });
  engine({
    kind: "state",
    forPlayer: "player-0",
    state: { gameView: { ...VIEW, zones: [zone("player-0", "OWN"), zone("player-1", "OTHER", "hidden")] } },
  });
  const line = {
    type: "ChatMessage",
    scope: "Room",
    from: "Alex",
    room_id: "room",
    text: "@Ada Hallo",
    sent_at_ms: 30,
  };
  for (const other of [
    { scope: "Lobby" },
    { room_id: "other" },
    { from: "Ghost" },
    { type: "ChatHistory" },
  ])
    seat.receive({ ...line, ...other });
  assert.deepEqual(seat.talk(scope).messages, []);
  assert.throws(() => seat.talk({ ...scope, seat: "player-1", text: "hi" }), {
    code: "staleScope",
  });
  seat.receive(line);
  seat.receive(line);
  seat.receive({ ...line, from: "Dot", text: "Guten Tag" });
  await tick(); // establish a real in-flight chat before the game prompt
  assert.ok(dialog);
  prompt(8, play);
  await tick();
  assert.equal(wire[0].state.promptId, 8);
  assert.equal(chatSignal.aborted, true);
  assert.match(JSON.stringify(decision), /OWN/);
  assert.doesNotMatch(JSON.stringify(decision), /OTHER|Hallo/);
  assert.doesNotMatch(JSON.stringify(dialog), /OWN|OTHER|cast/);
  assert.deepEqual(
    seat.talk(scope).messages.map((l) => l.from),
    ["Alex", "Dot"],
  );
  accept(4);
  await tick();
  assert.equal(seat.timings().summary["simulation+chat"].n, 1);
  seat.endGame("finished");
  hold.resolve();
  await tick();
  assert.equal(wire.length, 1);
  assert.throws(() => seat.talk({ ...scope, text: "no" }), { code: "staleScope" });
  const archived = seat.talk(scope);
  assert.deepEqual(archived.messages.map(({ text }) => text), ["@Ada Hallo", "Guten Tag"]);
  assert.equal(archived.messages[0].turn, VIEW.turn);
  assert.doesNotMatch(JSON.stringify(archived), /OWN|OTHER|cast/);
  const next = table("auto").seat;
  next.game = null;
  next.room = { room_id: "room" };
  next.readTableLog = () => archived;
  const replay = { game_id: scope.game, room_id: "room", player_order: [next.name, "Alex"] };
  next.gameStarted(replay);
  assert.equal(next.game.chat, undefined);
  next.endGame("finished");
  assert.deepEqual(next.talk(scope), archived);
  next.gameStarted({ ...replay, game_id: "different" });
  next.endGame("finished");
  assert.deepEqual(next.talk({ ...scope, game: "different" }).messages, []);
});

test("A directed line waits behind an active game decision then answers without blocking", async () => {
  const hold = Promise.withResolvers();
  let heard = false;
  const { wire, seat, prompt, accept, others } = api({
    decide: async ctx => { await hold.promise; return choose(ctx); },
    converse: async () => { heard = true; return "Jetzt bin ich da."; },
  });
  prompt(8, play);
  await tick();
  seat.receive({ type: "ChatMessage", scope: "Room", from: "Alex", room_id: "room",
    text: "@Ada Hallo", sent_at_ms: 11 });
  await tick();
  assert.equal(heard, false);
  hold.resolve();
  await tick();
  assert.equal(wire[0].state.promptId, 8);
  accept(4);
  await tick();
  assert.equal(heard, false, "Forge may open her next decision right away");
  others(4);
  await tick();
  await tick();
  assert.equal(heard, true);
  assert.deepEqual(wire[1], { type: "SendChat", scope: "Room", text: "Jetzt bin ich da." });
});

const addressed = (text, at) => ({ type: "ChatMessage", scope: "Room", from: "Alex", room_id: "room", text, sent_at_ms: at });

test("A question which a decision interrupts is asked again, at most three times", async () => {
  const asked = [];
  const { wire, seat, prompt, others } = api({
    converse: (info, signal) => {
      asked.push(info.line?.text);
      return new Promise((done) => {
        if (asked.length === 5) return done("Ja.");
        signal.addEventListener("abort", () => done(null));
      });
    },
  });
  seat.receive(addressed("@Ada Erste?", 11));
  await tick();
  for (const id of [8, 9, 10, 11]) {
    prompt(id, play);
    await tick();
    others(id * 10 + 1);
    await tick();
    await tick();
  }
  assert.equal(asked.length, 3);
  assert.equal(wire.filter((m) => m.type === "BroadcastState").length, 4, "every decision went out");
  seat.receive(addressed("@Ada Zweite?", 12));
  await tick();
  seat.receive(addressed("@Ada Dritte?", 13));
  prompt(12, play);
  await tick();
  others(12);
  await tick();
  await tick();
  assert.deepEqual(asked.slice(3), ["@Ada Zweite?", "@Ada Dritte?"], "only the latest question waits");
  assert.deepEqual(wire.at(-1), { type: "SendChat", scope: "Room", text: "Ja." });
});

test("Ada answers a question which came while she was away, once and only if it is fresh", async () => {
  const asked = [];
  const { seat } = api({ converse: async ({ line }) => (asked.push(line?.text), "Ja.") });
  seat.room.chat_session = "now";
  const now = Date.now();
  const lines = [said("now", "Alex", "@Ada Alt?", now - 600_000), said("now", "Alex", "@Ada Neu?", now - 5000)];
  seat.receive(history(lines[0]));
  await tick();
  assert.deepEqual(asked, []);
  seat.receive(history(...lines));
  await tick();
  seat.receive(history(...lines, said("now", "Ada", "Ja.", now)));
  await tick();
  await tick();
  assert.deepEqual(asked, ["@Ada Neu?"]);
});

test("Ada hears a line which names her in any usual form, and no other line", async () => {
  const asked = [];
  const { seat } = api({ converse: async (info) => { asked.push(info.line?.text); return null; } });
  const lines = {
    "@ada: warum ohne Kicker?": "@Ada warum ohne Kicker?",
    "@Ada, und jetzt?": "@Ada und jetzt?",
    "hey @ADA warum?": "@Ada hey @ADA warum?",
    "Ada, warum?": "@Ada warum?",
    "bad choice ada": "@Ada bad choice ada",
    "Ada hat vier Länder": undefined,
    "@Adam warum?": undefined,
    "canada": undefined,
    "mail@ada.de": undefined,
  };
  let at = 10;
  for (const [text, heard] of Object.entries(lines)) {
    asked.length = 0;
    seat.receive(addressed(text, ++at));
    await tick();
    await tick();
    assert.deepEqual(asked, heard ? [heard] : [], text);
  }
});

test("Ada talks about the public table as it is when she speaks, and about nothing hidden", async () => {
  let info;
  const { seat, engine, others } = api({
    settleMs: 150,
    converse: async (public_) => { info = public_; return null; },
  });
  const card = (id, name, ownerId, more = {}) => ({
    id, identity: { name }, visibility: "visible", ownerId, controllerId: ownerId, types: ["Creature"],
    power: "2", toughness: "2", text: `${name} rules.`, flavorText: "LORE", ...more,
  });
  const zone = (name, ownerId, cards, count = cards.length) => ({ zone: name, ownerId, count, cards });
  const event = (id, text, cards) => ({ id: String(id), step: "main1", kind: "stack", playerId: "player-1", text, ...(cards ? { cards } : {}) });
  const state = (events, ...onBoard) => engine({ kind: "state", forPlayer: "player-0", state: { gameView: {
    ...VIEW, priorityPlayerId: "player-1",
    chronicle: [{ id: "turn-4", turn: 4, activePlayerId: "player-1", entries: events }],
    zones: [
      zone("hand", "player-0", [card("own", "OWN HAND", "player-0")]),
      zone("hand", "player-1", [{ id: "h1", identity: { name: "FOREIGN HAND" }, visibility: "hidden" }], 3),
      zone("exile", "player-1", [card("e1", "EXILED FACE DOWN", "player-1", { isFaceDown: true })]),
      zone("battlefield", "player-0", [card("m1", "OWN MORPH", "player-0", { isFaceDown: true })]),
      zone("battlefield", "player-1", onBoard),
    ],
  } } });
  const bear = card("bear", "Grizzly Bears", "player-1");
  state([event(1, "Alex cast Grizzly Bears")], bear);
  seat.game.decidedAt = Date.now();
  seat.receive(addressed("@Ada Was war das?", 11));
  await tick();
  assert.equal(info, undefined);
  state([event(1, "Alex cast Grizzly Bears"), event(2, "Alex cast Serra Angel (315)")],
    bear, card("bear2", "Grizzly Bears", "player-1"), card("angel", "Serra Angel", "player-1", { tapped: true, keywords: ["Flying"] }));
  await new Promise((done) => setTimeout(done, 250));
  assert.deepEqual(info.log.map(({ text }) => text), ["Alex cast Grizzly Bears", "Alex cast Serra Angel"]);
  const alex = info.players[1];
  assert.equal(alex.hand, 3);
  assert.deepEqual(alex.battlefield, [
    { name: "Grizzly Bears", pt: "2/2", count: 2 },
    { name: "Serra Angel", pt: "2/2", tapped: true },
  ]);
  assert.deepEqual(info.cards.map(({ name }) => name).sort(), ["Grizzly Bears", "Serra Angel"]);
  assert.equal(info.cards.find(({ name }) => name === "Serra Angel").text, "Serra Angel rules.");
  assert.doesNotMatch(JSON.stringify(info), /OWN|FOREIGN|EXILED|LORE|bear2|player-\d/);
  others(4);
});

// A game in which Ada could cast her commander, casts a sorcery instead and is asked about it.
function explained({ reason, reply, ...options } = {}) {
  const talks = [];
  const game = api({
    decide: async (ctx) => ({ ...(reply?.(ctx) ?? { prompt: ctx.prompt.id, answer: { type: "act", actionId: "ramp" } }), reason }),
    converse: async (info) => { talks.push(info); return null; },
    ...options,
  });
  const card = (id, name, zone, more = {}) => ({
    id, identity: { name }, visibility: "visible", zone, ownerId: "player-0", controllerId: "player-0", types: ["Creature"], ...more,
  });
  const zones = [
    { zone: "command", cards: [card("cmd", "Hakbal, Surging Soul", "command", { commanderTax: 2 })] },
    { zone: "hand", cards: [card("ramp-card", "Farseek", "hand"), card("secret", "Heroic Intervention", "hand"), card("own-secret", "Mystic Snake", "hand")] },
    { zone: "battlefield", cards: [card("bio", "Benthic Biomancer", "battlefield"), card("morph", "Hidden Morph", "battlefield", { isFaceDown: true })] },
  ].map((zone) => ({ ...zone, ownerId: "player-0", count: zone.cards.length }));
  const events = [];
  const state = (turn, active, ...texts) => {
    for (const text of texts) {
      const played = /^(Ada|Alex) cast Farseek/.exec(text)?.[1];
      events.push({ turn, id: String(events.length + 1), step: "main1", kind: played ? "cast" : "other", text,
        playerId: played === "Alex" ? "player-1" : "player-0",
        ...(played ? { cards: [{ id: played === "Ada" ? "ramp-card" : "other-ramp", identity: { name: "Farseek" } }] } : {}) });
    }
    const chronicle = [...new Set(events.map((event) => event.turn))].map((number) => ({
      id: `turn-${number}`, turn: number, activePlayerId: active, entries: events.filter((event) => event.turn === number),
    }));
    game.engine({ kind: "state", forPlayer: "player-0", state: { gameView: { ...VIEW, turn, step: "main1", activePlayerId: active, priorityPlayerId: active, zones, chronicle } } });
  };
  const offer = {
    type: "chooseAction",
    actions: [
      { type: "cast", id: "ramp", cardId: "ramp-card", mode: { type: "normal" }, label: "Cast Farseek", cost: "{1}{G}" },
      { type: "cast", id: "trick", cardId: "secret", mode: { type: "normal" }, label: "Cast Heroic Intervention", cost: "{1}{G}" },
      { type: "activateAbility", id: "adapt", cardId: "bio", description: "{1}{U}: Adapt 1", cost: "{1}{U}" },
      { type: "activateAbility", id: "morph", cardId: "morph", description: "Turn face up", cost: "{U}" },
      { type: "cast", id: "commander", cardId: "cmd", mode: { type: "normal" }, label: "Cast Hakbal, Surging Soul", cost: "{1}{G}{U}" },
      ...["f1", "f2", "f3"].map((id) => ({ type: "activateAbility", isManaAbility: true, id, cardId: id, cost: "{T}", producedMana: [{ color: "G", amount: 1 }] })),
    ],
  };
  const ask = async (text, at = 11) => {
    const before = talks.length;
    game.seat.receive(addressed(text, at));
    await eventually(() => talks.length > before);
    return talks.at(-1);
  };
  return { ...game, state, offer, ask, talks };
}

test("Ada explains a past decision from what was recorded then, with the cost of that moment", async () => {
  const { state, prompt, offer, ask, wire } = explained({ reason: "More lands make every later turn stronger." });
  state(17, "player-0");
  prompt(20, offer);
  await eventually(() => wire.length === 1);
  state(17, "player-0", "Ada cast Farseek", "Forest (12) was put into Battlefield from Library.");
  state(18, "player-1", "Alex played Island");
  const info = await ask("@Ada Warum hast du Hakbal in Zug 17 nicht gespielt?");
  assert.equal(info.decisions.length, 1);
  assert.deepEqual(info.decisions[0], {
    turn: 17, step: "main1", ownTurn: true, did: "Cast Farseek for {1}{G}", mana: 3,
    instead: ["Cast Hakbal, Surging Soul for {1}{G}{U}", "Benthic Biomancer: {1}{U}: Adapt 1"],
    reason: "More lands make every later turn stronger.",
    result: ["Ada cast Farseek", "Forest was put into Battlefield from Library.", "Alex played Island"],
  });
  assert.deepEqual(info.players.map(({ you, asks }) => [you, asks]), [[true, undefined], [undefined, undefined], [undefined, true]]);
  assert.deepEqual(info.players[0].command, [{ name: "Hakbal, Surging Soul", tax: 2 }]);
  assert.doesNotMatch(JSON.stringify(info), /Heroic|Snake|Morph|game-20|player-\d/);
});

test("Ada's record keeps back a reason about hidden cards or plans, and says nothing about it", async () => {
  for (const reason of [
    "I keep Heroic Intervention for the board wipe.", "Mystic snake waits.", "It makes the later Intervention cheaper.", "Ramp lets me cast intervention next turn.", "I hold my mana for later.",
    "My hand needs lands.", "I keep three mana open.", "x".repeat(201), "", undefined, 7,
  ]) {
    const { state, prompt, offer, ask, wire } = explained({ reason });
    state(17, "player-0");
    prompt(20, offer);
    await eventually(() => wire.length === 1);
    state(18, "player-1", "Ada cast Farseek");
    const info = await ask("@Ada Warum Farseek?");
    assert.equal(info.decisions[0].did, "Cast Farseek for {1}{G}");
    assert.equal(Object.hasOwn(info.decisions[0], "reason"), false, String(reason));
  }
});

test("Ada's record holds only what the table confirmed: no lost, refused, cancelled or foreign answer", async () => {
  // Accepted, but the public log never shows the spell: the payment was cancelled.
  const cancelled = explained({ reason: "Good." });
  cancelled.state(17, "player-0");
  cancelled.prompt(20, cancelled.offer);
  await eventually(() => cancelled.wire.length === 1);
  cancelled.state(18, "player-1", "Alex played Island", "Alex cast Farseek", "Ada discards Farseek.");
  assert.deepEqual((await cancelled.ask("@Ada Warum?")).decisions, []);

  // The line was cut before the answer arrived, so the same prompt comes again.
  const lost = explained({ reason: "Good." });
  lost.state(17, "player-0");
  lost.prompt(20, lost.offer);
  await eventually(() => lost.wire.length === 1);
  lost.prompt(20, lost.offer);
  await eventually(() => lost.wire.filter(({ state }) => state).length === 2);
  lost.state(18, "player-1", "Ada cast Farseek");
  assert.equal((await lost.ask("@Ada Warum?")).decisions.length, 1);

  // A reply for another prompt is no decision.
  let calls = 0;
  const foreign = explained({ reason: "Good.", reply: () => (++calls === 1 ? { prompt: "game-19", answer: { type: "act", actionId: "ramp" } } : null) });
  foreign.state(17, "player-0");
  foreign.prompt(20, foreign.offer);
  await eventually(() => foreign.wire.length === 1);
  assert.deepEqual(foreign.wire, [{ type: "RequestResync" }]);
  assert.equal(foreign.seat.game.decisions, undefined);
});

test("Ada's record forgets plays which a restore or a rewind took back", async () => {
  for (const undone of [{ restoreVote: { voteId: 1, status: { type: "approved" } } }, { decisionHistory: { rewinding: true } }]) {
    const { engine, state, prompt, offer, ask, wire, seat } = explained({ reason: "Good." });
    state(17, "player-0");
    prompt(20, offer);
    await eventually(() => wire.length === 1);
    state(18, "player-1", "Ada cast Farseek");
    engine({ kind: "state", forPlayer: "player-0", state: { gameView: { ...seat.game.view, turn: 16, ...undone } } });
    state(16, "player-1");
    assert.deepEqual((await ask("@Ada Warum hast du in Zug 17 Farseek gespielt?")).decisions, []);
  }
});

test("Ada's record survives a reconnect to the same game and is empty in the next one", async () => {
  const { seat, state, prompt, offer, ask, wire } = explained({ reason: "Good." });
  state(17, "player-0");
  prompt(20, offer);
  await eventually(() => wire.length === 1);
  state(18, "player-1", "Ada cast Farseek");
  const { game } = seat;
  seat.phase = "reconnecting";
  seat.changed();
  await tick();
  seat.phase = "online";
  state(18, "player-1");
  assert.equal(seat.game, game);
  assert.equal((await ask("@Ada Warum?")).decisions.length, 1);
  seat.endGame("finished");
  seat.receive({ type: "GameStarted", game_id: "next", room_id: "room", player_order: ["Ada"] });
  state(1, "player-0");
  assert.equal(seat.game.decisions, undefined);
});

test("Ada's record names attacks, blocks and creatures which stayed back", async () => {
  const info = await (async () => {
    const creature = (id, name, ownerId) => ({ id, identity: { name }, visibility: "visible", ownerId, controllerId: ownerId, types: ["Creature"], power: "2", toughness: "2" });
    const answers = [
      { type: "declareAttackers", assignments: [{ attackerId: "a1", targetId: "player-2" }, { attackerId: "a2", targetId: "player-2" }] },
      { type: "declareBlockers", assignments: [] },
    ];
    const game = explained({ reply: (ctx) => ({ prompt: ctx.prompt.id, answer: answers.shift() }), reason: "Alex has no blockers." });
    const zones = [
      { zone: "battlefield", ownerId: "player-0", count: 3, cards: [creature("a1", "Bear", "player-0"), creature("a2", "Bear", "player-0"), creature("a3", "Lord", "player-0")] },
      { zone: "battlefield", ownerId: "player-2", count: 1, cards: [creature("w", "Warchief", "player-2")] },
    ];
    const show = (turn, active, step = "combat") => game.engine({ kind: "state", forPlayer: "player-0", state: { gameView: { ...VIEW, turn, step, activePlayerId: active, priorityPlayerId: active, zones, chronicle: [] } } });
    show(4, "player-0");
    game.prompt(30, { type: "chooseAttackers", attackers: ["a1", "a2", "a3"].map((attackerId) => ({ attackerId, validTargetIds: ["player-2"], mustAttack: false })), attackTargets: [{ id: "player-2", kind: "player", label: "Alex" }] });
    await eventually(() => game.wire.length === 1);
    show(5, "player-2");
    game.prompt(31, { type: "chooseBlockers", attackers: [{ attackerId: "w", validBlockerIds: ["a3"] }] });
    await eventually(() => game.wire.length === 2);
    show(5, "player-2", "main2");
    return game.ask("@Ada Warum hast du nicht geblockt?");
  })();
  assert.deepEqual(info.decisions.map(({ did, instead }) => [did, instead]), [
    ["attacked Alex with 2 Bear", ["attack also with Lord"]],
    ["did not block Warchief", ["block with Lord"]],
  ]);
});

test("Ada still sees the table when it is too large for one request", async () => {
  let info;
  const { seat, engine } = api({ settleMs: 0, converse: async (public_) => { info = public_; return null; } });
  const seats = VIEW.players.map(({ id }) => id);
  const card = (owner, i, name, more = {}) => ({
    id: `${owner}-${i}`, identity: { name }, visibility: "visible", ownerId: owner, controllerId: owner, types: ["Creature"],
    power: "1", toughness: "1", text: `${name} has a rather long rules text. `.repeat(4), ...more,
  });
  const board = (owner, seat) => [
    ...Array.from({ length: 80 }, (_, i) => card(owner, i, `Bear from the far mountains ${seat}-${i}`, { tapped: i % 2 === 0 })),
    ...Array.from({ length: 30 }, (_, i) => card(owner, `l${i}`, `Field of the old kingdom ${seat}-${i}`, { types: ["Land"], power: undefined, toughness: undefined })),
    ...Array.from({ length: 10 }, (_, i) => card(owner, `e${i}`, `Aura of the quiet order ${seat}-${i}`, { types: ["Enchantment"], power: undefined, toughness: undefined })),
  ];
  const zones = seats.flatMap((id, seat) => {
    const cards = board(id, seat);
    if (seat === 1) cards.push(card(id, "x", "Serra Angel", { power: "4", isAttacking: true, tapped: true }), card(id, "y", "Old Giant", { power: "9" }));
    if (seat === 1) cards.push(card(id, "q", "Secret Field", { types: ["Land"], power: undefined, toughness: undefined }));
    return [{ zone: "battlefield", ownerId: id, count: cards.length, cards }, { zone: "hand", ownerId: id, count: 4, cards: [] }];
  });
  const events = Array.from({ length: 30 }, (_, i) => ({ id: String(i + 1), step: "main1", kind: "stack", playerId: seats[1], text: `Alex did thing ${i}` }));
  engine({ kind: "state", forPlayer: seats[0], state: { gameView: { ...VIEW, priorityPlayerId: seats[1], zones,
    chronicle: [{ id: "turn-4", turn: 4, activePlayerId: seats[1], entries: events }] } } });
  seat.receive(addressed("@Ada Was macht Secret Field?", 11));
  await eventually(() => info);
  assert.ok(Buffer.byteLength(JSON.stringify(info)) <= 11_000);
  for (const [seat, { battlefield, hand }] of info.players.entries()) {
    const cards = zones[seat * 2].cards;
    assert.equal(hand, 4);
    const count = (entries) => entries.reduce((sum, { count = 1 }) => sum + count, 0);
    assert.equal(count(battlefield), cards.length);
    assert.equal(count(battlefield.filter(({ tapped }) => tapped)), cards.filter(({ tapped }) => tapped).length);
    assert.equal(battlefield.find(({ name }) => name === "other lands").count, 30);
  }
  const names = info.players[1].battlefield.map(({ name }) => name);
  assert.ok(["Serra Angel", "Old Giant", "Secret Field", "other creatures"].every((name) => names.includes(name)));
  assert.deepEqual(info.cards.map(({ name }) => name), ["Secret Field"]);
  assert.equal(info.log.at(-1).text, "Alex did thing 29");
  assert.equal(info.log.length, 8);
});

test("Ada's table never lists more permanents of one player than the native helper accepts", async () => {
  let info;
  const { seat, engine } = api({ settleMs: 0, converse: async (public_) => { info = public_; return null; } });
  const [me, owner] = VIEW.players.map(({ id }) => id);
  const cards = Array.from({ length: 260 }, (_, i) => ({ id: `c${i}`, identity: { name: `T${i}` }, visibility: "visible", ownerId: owner, controllerId: owner, types: ["Artifact"], tapped: i < 100 }));
  engine({ kind: "state", forPlayer: me, state: { gameView: { ...VIEW, priorityPlayerId: owner, zones: [{ zone: "battlefield", ownerId: owner, count: 260, cards }] } } });
  seat.receive(addressed("@Ada Was macht T7?", 11));
  await eventually(() => info);
  const { battlefield } = info.players[1];
  assert.equal(battlefield.length, 200);
  assert.ok(battlefield.some(({ name }) => name === "T7"));
  const count = (entries) => entries.reduce((sum, { count = 1 }) => sum + count, 0);
  assert.deepEqual([count(battlefield), count(battlefield.filter(({ tapped }) => tapped))], [260, 100]);
  assert.ok(Buffer.byteLength(JSON.stringify(info)) <= 11_000);
});

test("A burst of decisions costs no chat request, the question is answered after it", async () => {
  const asked = [];
  const { seat, wire, prompt, others } = api({
    settleMs: 150,
    converse: async (info) => { asked.push(info.line.text); return "Ja."; },
  });
  prompt(8, play);
  seat.receive(addressed("@Ada Wie steht es?", 11));
  for (const id of [9, 10, 11, 12, 13]) {
    await tick();
    others(id * 10 + 1);
    await tick();
    await tick();
    prompt(id, play);
  }
  await tick();
  others(141);
  await tick();
  await tick();
  assert.deepEqual(asked, []);
  assert.equal(wire.filter((m) => m.type === "BroadcastState").length, 6, "every decision went out");
  await new Promise((done) => setTimeout(done, 250));
  assert.deepEqual(asked, ["@Ada Wie steht es?"]);
  assert.deepEqual(wire.at(-1), { type: "SendChat", scope: "Room", text: "Ja." });
});

test("A question survives a line cut, an unanswered one is not repeated", async () => {
  const asked = [];
  const { seat, others } = api({
    converse: async (info, signal) => {
      asked.push(info.line.text);
      if (asked.length === 1) await new Promise((done) => signal.addEventListener("abort", done));
      return null;
    },
  });
  seat.receive(addressed("@Ada Noch\nda?", 11));
  await tick();
  seat.phase = "reconnecting";
  seat.changed();
  await tick();
  assert.equal(asked.length, 1);
  seat.phase = "online";
  others(4);
  await tick();
  await tick();
  assert.deepEqual(asked, ["@Ada Noch da?", "@Ada Noch da?"]);
  others(6);
  await tick();
  assert.equal(asked.length, 2);
});

test("Comments need another player's turn and give way to a question", async () => {
  const asked = [];
  const { seat, prompt, accept, others } = api({
    converse: async (info) => { asked.push(info.line?.text ?? info.turn); return null; },
  });
  accept(5);
  await tick();
  assert.deepEqual(asked, [], "her own turn");
  others(10);
  await tick();
  assert.deepEqual(asked, [10]);
  prompt(8, play);
  seat.receive(addressed("@Ada Wie steht es?", 11));
  await tick();
  others(15);
  await tick();
  await tick();
  assert.deepEqual(asked, [10, "@Ada Wie steht es?"]);
  await tick();
  assert.deepEqual(asked, [10, "@Ada Wie steht es?", 15]);
});

test("An unanswered question of the last game does not silence the next one", async () => {
  const asked = [];
  const { seat, prompt, engine } = api({ converse: async (info) => { asked.push(info.line?.text ?? info.turn); return null; } });
  prompt(8, play);
  seat.receive(addressed("@Ada Zu spät?", 11));
  seat.endGame("finished");
  await tick();
  seat.receive({ type: "GameStarted", game_id: "next", room_id: "room", player_order: ["Ada"] });
  engine({ kind: "state", forPlayer: "player-0", state: { gameView: {
    ...VIEW, gameId: "next", turn: 5, activePlayerId: "player-2", priorityPlayerId: "player-2" } } });
  await tick();
  assert.deepEqual(asked, [5]);
});

test("A comment waits until her last answer has settled", async () => {
  const asked = [];
  const { prompt, others } = api({ converse: async (info) => { asked.push(info.turn); return null; } });
  prompt(8, play);
  await tick();
  others(5);
  await tick();
  await tick();
  assert.deepEqual(asked, [5]);
});

test("Ada leaves a gap between two utterances and then answers the latest question", async () => {
  const asked = [];
  const { seat, wire } = api({ converse: async (info) => { asked.push(info.line.text); return "Ja."; } });
  seat.receive(addressed("@Ada Eins?", 11));
  await tick();
  seat.game.talkedAt = Date.now() - 3900;
  seat.receive(addressed("@Ada Zwei?", 12));
  await tick();
  seat.receive(addressed("@Ada Drei?", 13));
  await tick();
  assert.deepEqual(asked, ["@Ada Eins?"]);
  seat.game.view.priorityPlayerId = "player-2";
  await new Promise((done) => setTimeout(done, 200));
  assert.deepEqual(asked, ["@Ada Eins?", "@Ada Drei?"]);
  assert.equal(wire.length, 2);
});

test("Public chat distinguishes a queued send from delivery and keeps play errors separate", async () => {
  const { wire, seat } = api({ converse: async () => "Hallo, Alex!" });
  const msg = {
    type: "ChatMessage",
    scope: "Room",
    from: "Alex",
    room_id: "room",
    text: "@Ada Hallo",
    sent_at_ms: 11,
  };
  seat.receive(msg);
  await tick();
  assert.deepEqual(wire, [{ type: "SendChat", scope: "Room", text: "Hallo, Alex!" }]);
  assert.equal(seat.talk(scope).messages.length, 1);
  seat.receive({ ...msg, from: "Ada", text: wire[0].text, sent_at_ms: 12 });
  assert.equal(seat.talk(scope).messages.length, 2);
  seat.receive({ type: "Error", code: "chat_rate_limited" });
  assert.equal(seat.relayError, null);
  assert.equal(seat.talk(scope).error, "chat_rate_limited");
});

test("table speech requires local voices, a gesture per sentence and an active game", async (t) => {
  const { localTableVoice } = await import("../../src/components/game/panels/tableVoice.ts");
  const spoken = [],
    sent = [],
    sessions = [],
    status = [];
  class Recorder {
    get processLocally() {
      return this.local;
    }
    set processLocally(value) {
      this.local = value;
    }
    start() {
      assert.equal(this.processLocally, true);
      sessions.push(this);
    }
    abort() {
      this.closed = true;
    }
    result(text) {
      this.onresult({ results: [{ 0: { transcript: text }, isFinal: true }] });
    }
  }
  globalThis.window = {
    speechSynthesis: {
      getVoices: () =>
        [false, true, true].map((localService, index) => ({ lang: "de-DE", localService, index })),
      speak: (utterance) => spoken.push(utterance),
      cancel: () => {},
    },
    SpeechRecognition: class {
      start() {
        assert.fail("remote microphone fallback");
      }
    },
  };
  globalThis.SpeechSynthesisUtterance = class {
    constructor(text) {
      this.text = text;
    }
  };
  t.after(() => {
    delete globalThis.window;
    delete globalThis.SpeechSynthesisUtterance;
  });
  let live = true;
  const open = () =>
    localTableVoice(
      () => live,
      (text) => sent.push(text),
      (text) => status.push(text),
    );
  open().listen("");
  assert.match(status[0], /No on-device/);
  window.SpeechRecognition = Recorder;
  const voice = open();
  voice.say("Dot", "Hallo!");
  voice.say("Ada", "Guten Tag!");
  assert.equal(spoken.length, 1);
  spoken[0].onend();
  assert.deepEqual(
    spoken.map((u) => u.voice.index),
    [1, 2],
  );
  spoken[1].onend();
  assert.equal(sessions.length, 0);
  voice.listen("Dot");
  voice.say("Ada", "Bist du noch da?");
  assert.equal(spoken.length, 2);
  sessions[0].result("Ja");
  sessions[0].result("Doppel");
  assert.deepEqual(sent, ["@Dot Ja"]);
  assert.equal(spoken.length, 3);
  assert.equal(sessions[0].closed, true);
  spoken[2].onend();
  voice.listen("");
  live = false;
  voice.close();
  sessions[1].result("Spät");
  voice.say("Dot", "Zu spät");
  assert.equal(sessions[1].closed, true);
  assert.equal(spoken.length, 3);
  assert.equal(sent.length, 1);
});

test("table speech unlocks iPadOS playback inside the tap", async (t) => {
  const { localTableVoice, unlockTableVoice } = await import("../../src/components/game/panels/tableVoice.ts");
  const spoken = [];
  let tapping = false, unlocked = false, cancelled = 0, voices = [{ lang: "de-DE", localService: false }];
  globalThis.window = {
    speechSynthesis: {
      getVoices: () => voices,
      // WebKit's SpeechSynthesis::speak on iOS: no gesture, no speech and no event.
      speak(utterance) {
        unlocked ||= tapping;
        if (unlocked) spoken.push(utterance);
      },
      cancel: () => cancelled++,
    },
  };
  globalThis.SpeechSynthesisUtterance = class {
    constructor(text) {
      this.text = text;
    }
  };
  t.after(() => {
    delete globalThis.window;
    delete globalThis.SpeechSynthesisUtterance;
  });
  const open = () => localTableVoice(() => true, () => {}, () => {});
  tapping = true;
  open().say("Ada", "Unhörbar");
  assert.deepEqual(spoken, []);
  tapping = true;
  unlockTableVoice();
  tapping = false;
  assert.equal(spoken[0].volume, 0, "a remote voice stays silent");
  voices = [{ lang: "de-DE", localService: true }];
  const voice = open();
  voice.say("Ada", "Hallo");
  assert.equal(spoken[1].text, "Ada sagt: Hallo");
  tapping = true;
  unlockTableVoice();
  assert.equal(spoken[2].voice, voices[0]);
  voice.close();
  assert.equal(cancelled, 1, "turning the voices off also ends the announcement");
});

test("table speech preserves queued lines while local voices load", async (t) => {
  const { localTableVoice } = await import("../../src/components/game/panels/tableVoice.ts");
  const handlers = new Set(),
    spoken = [],
    operations = [];
  let available = [],
    live = true;
  globalThis.window = {
    speechSynthesis: {
      getVoices: () => available,
      addEventListener: (type, fn) => {
        assert.equal(type, "voiceschanged");
        handlers.add(fn);
      },
      removeEventListener: (type, fn) => {
        assert.equal(type, "voiceschanged");
        handlers.delete(fn);
      },
      resume: () => operations.push("resume"),
      speak: (utterance) => {
        operations.push("speak");
        spoken.push(utterance);
      },
      cancel: () => {},
    },
  };
  globalThis.SpeechSynthesisUtterance = class {
    constructor(text) {
      this.text = text;
    }
  };
  t.after(() => {
    delete globalThis.window;
    delete globalThis.SpeechSynthesisUtterance;
  });
  const voice = localTableVoice(
    () => live,
    () => {},
    () => {},
  );
  voice.say("Dot", "Erste Nachricht");
  voice.say("Ada", "Zweite Nachricht");
  assert.equal(spoken.length, 0);
  available = [{ lang: "de-DE", localService: false }];
  for (const fn of handlers) fn();
  assert.equal(spoken.length, 0, "never use a remote voice");
  available.push({ lang: "de-DE", localService: true });
  for (const fn of handlers) fn();
  assert.deepEqual(
    spoken.map((u) => u.text),
    ["Dot sagt: Erste Nachricht"],
  );
  assert.deepEqual(operations, ["resume", "speak"]);
  spoken[0].onend();
  assert.deepEqual(
    spoken.map((u) => u.text),
    ["Dot sagt: Erste Nachricht", "Ada sagt: Zweite Nachricht"],
  );
  assert.deepEqual(operations, ["resume", "speak", "resume", "speak"]);
  live = false;
  voice.close();
  assert.equal(handlers.size, 0, "unmount detaches voice listener");
  for (const fn of handlers) fn();
  assert.equal(spoken.length, 2);
});

test("API seat at the shared table: still needs explicit admission", async () => {
  const { seat: other } = table("auto");
  other.name = "Ada";
  assert.throws(() => startPlayer(other, { decide: choose, shared: true }), { code: "grantUnavailable" });
  Object.assign(other, { relay: undefined, base: new URL("https://example.test") });
  assert.throws(() => startPlayer(other, { decide: choose }), { code: "grantUnavailable" });
});

for (const [mode, enabled] of [["ranked", true], ["casual", false], ["ranking unavailable", undefined]]) {
  test(`shared Ada: ${mode} readiness, start and rematch respect the table setting`, async () => {
    const { seat } = api({ shared: true });
    Object.assign(seat.room, { status: "Lobby", ranked: enabled === undefined ? undefined : { enabled } });
    seat.me().selected_deck_name = "Hakbal";
    const sent = [];
    seat.ws.send = (text) => {
      const msg = JSON.parse(text);
      sent.push(msg.type);
      if (msg.type === "SetReady") seat.me().ready = msg.ready;
      if (msg.type === "StartGame") seat.receive({
        type: "GameStarted", game_id: "new", room_id: "room", player_order: ["Ada", "Dot", "Alex"],
      });
      if (msg.type === "SetRematchIntent") {
        assert.equal(msg.game_id, "new");
        seat.room.rematch = { players: [{ username: "Ada", intent: msg.intent }] };
      }
    };
    await seat.setReady(true);
    await seat.start();
    seat.room.status = "Finished";
    seat.game.over = true;
    await seat.rematch("new");
    assert.deepEqual(sent, ["SetReady", "StartGame", "SetRematchIntent"]);
    assert.equal(seat.room.ranked?.enabled, enabled);
  });

  test(`shared Ada: ${mode} decision and conversation are scoped to this Forge seat`, async () => {
    const heard = [];
    const { seat, wire, prompt, engine } = api({
      shared: true, converse: async ({ line }) => { heard.push(line.text); return "Hallo!"; },
    });
    seat.room.ranked = enabled === undefined ? undefined : { enabled };
    seat.receive({ type: "GameStarted", game_id: "ada", room_id: "room", player_order: ["Ada", "Dot", "Alex"] });
    const view = (turn) => engine({ kind: "state", forPlayer: "player-0", state: { gameView: {
      ...VIEW, gameId: "ada", turn, players: ["Ada", "Dot", "Alex"].map((name, i) =>
        ({ id: "player-" + i, name, status: "playing" })),
    } } });
    view(2);
    seat.room.chat_session = "here";
    seat.receive(said("here", "Alex", "@Ada Hallo?", Date.now()));
    await tick();
    assert.deepEqual(heard, ["@Ada Hallo?"]);
    assert.deepEqual(wire, [{ type: "SendChat", scope: "Room", text: "Hallo!" }]);
    prompt(1, play, "player-2");
    prompt(2, play);
    prompt(2, play);
    await tick();
    assert.deepEqual(answered(wire), [2]);
    assert.equal(wire.find((entry) => entry.state).state.action.output.actionId, "cast");
    view(3);
    await tick();
    seat.room.hosted = false;
    prompt(3, play);
    await tick();
    assert.deepEqual(answered(wire), [2]);
  });
}

test("shared Ada: a ranked seat retains public player effects and ignores hidden identities and order", async () => {
  const attack = {
    type: "chooseAttackers",
    attackers: [{ attackerId: "mabel", validTargetIds: ["player-2"], mustAttack: false }],
    attackTargets: [{ id: "player-2", kind: "player", label: "Alex" }],
  };
  const players = VIEW.players.map((p) => p.id === "player-2"
    ? { ...p, playerKeywords: ["Protection from everything"], damagePrevention: 3 } : p);
  const observe = async (names) => {
    const hidden = names.map((name, i) => ({ id: "secret-" + i, visibility: "hidden", identity: { name } }));
    const zones = [inZone("battlefield", "player-0", MABEL),
      inZone("hand", "player-2", hidden[0]), inZone("library", "player-2", ...hidden.slice(1))];
    let input;
    const game = await pilot([(body) => {
      input = body.input;
      return responsesReply(body, { type: "declareAttackers", assignments: [] });
    }], { shared: true });
    game.seat.room.ranked.enabled = true;
    game.seat.game.epoch = "eeeeeeee"; // The same connection epoch in both worlds.
    game.engine({ kind: "state", forPlayer: "player-0", state: { gameView: { ...VIEW, players, zones } } });
    game.prompt(19, attack);
    await tick();
    assert.ok(input);
    return input;
  };
  const a = await observe(["Secret A", "Secret B", "Secret C"]);
  assert.equal(await observe(["Secret D", "Secret C", "Secret B"]), a);
  assert.doesNotMatch(a, /Secret|secret-/);
  const target = JSON.parse(a).view.players.find(({ id }) => id === "player-2");
  assert.deepEqual(target.keywords, ["Protection from everything"]);
  assert.equal(target.damagePrevention, 3);
});

test("the CLI admits Ada at the shared table only for the Responses player", async (t) => {
  const { home } = nativeFixture(t);
  const cli = new URL("./seat-client.mjs", import.meta.url).pathname;
  const run = async (...words) => {
    const child = spawn(process.execPath, [cli, "--state", join(home, "state"), "serve", ...words],
      { env: { ...process.env, HOME: home }, stdio: ["ignore", "pipe", "ignore"] });
    let text = "";
    child.stdout.on("data", (chunk) => (text += chunk));
    await once(child, "close");
    return JSON.parse(text).error.code;
  };
  const relay = ["--relay", "ws://127.0.0.1:9", "--decks", join(home, "decks.json")];
  assert.equal(await run("--name", "Ada", "--player", "responses"), "grantUnavailable");
  assert.equal(await run("--name", "Ada", "--player", "simulation", "--shared-table"), "grantUnavailable");
  assert.equal(await run("--name", "Dot", "--player", "responses", "--shared-table"), "grantUnavailable");
  assert.equal(await run("--name", "Ada", "--player", "responses", "--shared-table", ...relay), "grantUnavailable");
  assert.equal(await run("--name", "Ada", "--shared-table"), "usage");
});

test("API seat defaults to Hakbal in the lobby and preserves an explicit selection", async () => {
  const { seat } = api();
  seat.room.status = "Lobby";
  const name = "Hakbal of the Surging Soul";
  seat.decks = async () => [{ name }];
  const sent = [];
  seat.ws.send = (text) => {
    const msg = JSON.parse(text);
    sent.push(msg.type);
    if (msg.type === "SetDeckSelection") seat.me().selected_deck_name = msg.deck_name;
    if (msg.type === "SetReady") seat.me().ready = msg.ready;
  };
  await seat.setReady(true);
  assert.equal(seat.me().selected_deck_name, name);
  await seat.setReady(false);
  seat.me().selected_deck_name = "Other";
  await seat.setReady(true);
  assert.deepEqual(sent, ["SetDeckSelection", "SetReady", "SetReady", "SetReady"]);
  delete seat.me().selected_deck_name;
  seat.decks = async () => {
    seat.room = null;
    return [{ name }];
  };
  await assert.rejects(seat.setReady(true), { code: "staleScope" });
  assert.equal(sent.length, 4);
});

function responsesReply(body, answer = { type: "act", actionId: "cast" }, change = {}, extra = {}) {
  const { prompt } = JSON.parse(body.input);
  return {
    status: "completed",
    output: [
      { type: "reasoning", summary: [] },
      {
        type: "message",
        role: "assistant",
        content: [{
          type: "output_text",
          text: JSON.stringify({ prompt: prompt.id, ...extra, answer }),
        }],
      },
    ],
    usage: { input_tokens: 120, output_tokens: 12, total_tokens: 132 },
    ...change,
  };
}

function responsesContext(id = "game-1") {
  return {
    ...scope,
    cards: [{ name: "OWN", types: "Creature" }],
    hand: [{ id: "own", name: "OWN" }],
    view: {
      turn: 3,
      stack: [],
      players: [{ id: "player-0", you: true }, { id: "player-1", handCount: 1 }],
    },
    prompt: {
      id,
      input: play,
      answer: [{ type: "act", actionId: "<id from actions>" }, { type: "pass" }],
    },
  };
}

function responseReservation(request, close = async () => {}) {
  return { expiresAt: Date.now() + 10000, request, close };
}

test("Responses adapter: native admission receives scope not private cards, sends one legal seat answer", async () => {
  const reservations = [], bodies = [];
  let closed = 0;
  const adapter = createResponsesDecider({
    model: "qualified-test-model",
    maxRequests: 2,
    reserve: async (request, signal) => {
      reservations.push(request);
      assert.equal(signal.aborted, false);
      return responseReservation(async (body, signal) => {
        bodies.push(body);
        assert.equal(signal.aborted, false);
        return responsesReply(body);
      }, async () => { closed++; });
    },
  });
  const { seat, wire, prompt, engine, accept } = api({ decide: adapter.decide });
  const zone = (id, name, visibility = "visible") => ({
    zone: "hand", ownerId: id, count: 1,
    cards: [{ id, identity: { name }, visibility }],
  });
  engine({
    kind: "state",
    forPlayer: "player-0",
    state: { gameView: { ...VIEW, zones: [zone("player-0", "OWN"), zone("player-1", "OTHER", "hidden")] } },
  });
  prompt(20, play);
  await tick();
  assert.equal(wire.length, 1);
  assert.equal(wire[0].state.promptId, 20);
  assert.equal(wire[0].state.action.output.actionId, "cast");
  accept(4);
  await tick();
  assert.equal(closed, 1);
  assert.equal(reservations.length, 1);
  assert.deepEqual(reservations[0], {
    game: "game", seat: "player-0", prompt: "game-20",
    purpose: "manabrew-seat-decision", classification: "private-seat",
    model: "qualified-test-model", inputBytes: Buffer.byteLength(bodies[0].input),
    maxOutputTokens: 1024,
  });
  const body = bodies[0];
  assert.equal(body.model, "qualified-test-model");
  assert.equal(body.store, false);
  assert.deepEqual(body.tools, []);
  assert.equal(body.max_output_tokens, 1024);
  assert.equal(body.text.format.strict, true);
  assert.deepEqual(body.text.format.schema.properties.prompt.enum, ["game-20"]);
  assert.match(body.input, /OWN/);
  assert.doesNotMatch(body.input, /OTHER|journal|credential|messages/);
  assert.deepEqual(adapter.usage(), {
    attempts: 1, responses: 1, inputTokens: 120, outputTokens: 12, maxRequests: 2,
  });
  assert.equal(seat.timings().summary["simulation+quiet"].n, 1);
});

test("Responses adapter: measured fabricated choice is rejected before submit, native reissue may recover", async () => {
  let n = 0;
  const adapter = createResponsesDecider({
    model: "qualified-test-model",
    reserve: async () => responseReservation(async (body) =>
      responsesReply(body, { type: "act", actionId: ++n === 1 ? "fabricated" : "cast" })),
  });
  const { seat, wire, prompt, accept } = api({ decide: adapter.decide });
  prompt(21, play);
  await tick();
  assert.deepEqual(wire, [{ type: "RequestResync" }]);
  assert.equal(adapter.usage().responses, 1);
  seat.changed();
  assert.equal(n, 1);
  prompt(21, play);
  await tick();
  assert.equal(wire[1].state.action.output.actionId, "cast");
  accept(4);
  await tick();
  assert.equal(n, 2);
});

test("Responses adapter: missing/expired admission, quota exhaustion and unsafe board fail closed", async () => {
  assert.throws(() => createResponsesDecider({ model: "qualified" }), { code: "grantUnavailable" });
  let calls = 0, closed = 0, admissions = 0;
  const adapter = createResponsesDecider({
    model: "qualified",
    reserve: async () => {
      admissions++;
      return {
        expiresAt: Date.now() - 1,
        request: async () => { calls++; },
        close: async () => { closed++; },
      };
    },
  });
  const unsafe = responsesContext();
  unsafe.view.players[1].hand = ["PRIVATE_OTHER"];
  await assert.rejects(adapter.decide(unsafe), { code: "invalidModelContext" });
  assert.equal(admissions, 0);
  await assert.rejects(adapter.decide(responsesContext()), { code: "grantUnavailable" });
  await assert.rejects(adapter.decide(responsesContext()), { code: "grantUnavailable" });
  assert.equal(admissions, 1);
  assert.equal(calls, 0);
  assert.equal(closed, 1);

  let n = 0;
  const exhausted = createResponsesDecider({
    model: "qualified",
    reserve: async () => responseReservation(async () => {
      n++;
      throw Object.assign(new Error("provider quota"), { code: "credit_balance_exhausted" });
    }),
  });
  const { seat, wire, prompt } = api({ decide: exhausted.decide });
  prompt(22, play);
  await tick();
  assert.deepEqual(wire, [{ type: "RequestResync" }]);
  assert.equal(seat.status().needsReadback, true);
  prompt(22, play);
  await tick();
  assert.equal(n, 1);
  assert.equal(exhausted.usage().stopped, "grantExhausted");
  assert.ok(wire.every((entry) => entry.type === "RequestResync"));
});

test("Responses adapter: abort and missing usage stop the run; local cap and scope never admit again", async () => {
  const gate = Promise.withResolvers();
  let requests = 0, closed = 0;
  const pending = createResponsesDecider({
    model: "qualified",
    reserve: async () => responseReservation(async (body) => {
      requests++;
      await gate.promise;
      return responsesReply(body);
    }, async () => { closed++; }),
  });
  const stop = new AbortController();
  const decision = pending.decide(responsesContext(), stop.signal);
  await tick();
  stop.abort();
  gate.resolve();
  await assert.rejects(decision, { code: "grantUnavailable" });
  await assert.rejects(pending.decide(responsesContext()), { code: "grantUnavailable" });
  assert.equal(requests, 1);
  assert.equal(closed, 1);
  assert.equal(pending.usage().responses, 1);
  assert.equal(pending.usage().stopped, "providerStopped");

  let missingCalls = 0;
  const missing = createResponsesDecider({
    model: "qualified",
    reserve: async () => responseReservation(async (body) => {
      missingCalls++;
      return responsesReply(body, undefined, { usage: undefined });
    }),
  });
  await assert.rejects(missing.decide(responsesContext()), { code: "grantUnavailable" });
  await assert.rejects(missing.decide(responsesContext()), { code: "grantUnavailable" });
  assert.equal(missingCalls, 1);
  assert.equal(missing.usage().responses, 0);

  let capCalls = 0;
  const capped = createResponsesDecider({
    model: "qualified",
    maxRequests: 1,
    reserve: async () => responseReservation(async (body) => {
      capCalls++;
      return responsesReply(body);
    }),
  });
  await capped.decide(responsesContext());
  await assert.rejects(capped.decide(responsesContext("game-2")), { code: "grantUnavailable" });
  assert.equal(capCalls, 1);
});

test("Responses adapter: wrong game, concurrent decision and reservation close failure cannot submit", async () => {
  const gate = Promise.withResolvers();
  let requests = 0, closed = 0;
  const adapter = createResponsesDecider({
    model: "qualified",
    reserve: async () => responseReservation(async (body) => {
      requests++;
      await gate.promise;
      return responsesReply(body);
    }, async () => { closed++; }),
  });
  const first = adapter.decide(responsesContext());
  await tick();
  await assert.rejects(adapter.decide(responsesContext("game-2")), { code: "controllerBusy" });
  gate.resolve();
  await first;
  await assert.rejects(adapter.decide({ ...responsesContext("other-1"), game: "other" }), {
    code: "staleScope",
  });
  assert.equal(requests, 1);
  assert.equal(closed, 1);

  const closeFails = createResponsesDecider({
    model: "qualified",
    reserve: async () => responseReservation(async (body) => responsesReply(body), async () => {
      throw new Error("reservation cleanup failed");
    }),
  });
  await assert.rejects(closeFails.decide(responsesContext()), { code: "grantUnavailable" });
  assert.equal(closeFails.usage().responses, 1);
  assert.equal(closeFails.usage().stopped, "providerStopped");
});

test("Responses adapter: cancellation during invalid-response cleanup stops further admission", async () => {
  const closeGate = Promise.withResolvers();
  let requests = 0;
  const adapter = createResponsesDecider({
    model: "qualified",
    reserve: async () => responseReservation(async (body) => {
      requests++;
      return responsesReply(body, { type: "act", actionId: "fabricated" });
    }, () => closeGate.promise),
  });
  const abort = new AbortController();
  const decision = adapter.decide(responsesContext(), abort.signal);
  await tick();
  abort.abort();
  closeGate.resolve();
  await assert.rejects(decision, { code: "grantUnavailable" });
  await assert.rejects(adapter.decide(responsesContext("game-2")), { code: "grantUnavailable" });
  assert.equal(adapter.usage().stopped, "providerStopped");
  assert.equal(requests, 1);
});

function nativeFixture(t, standing = false) {
  const home = mkdtempSync(join(tmpdir(), "ada-native-"));
  const bin = join(home, ".local", "bin");
  mkdirSync(bin, { recursive: true });
  const native = join(bin, "heimgewebe-openai");
  writeFileSync(native, "#!" + process.execPath + "\n" + `
    import { readFileSync } from "node:fs";
    const command = process.argv[2];
    const standing = ${JSON.stringify(standing)};
    if (process.argv.length !== 3) process.exit(2);
    const input = readFileSync(0, "utf8");
    if (command === "seat-doctor" && input === "") {
      console.log(JSON.stringify({ client_verified: true, seat_contract: 2, billing_probe: false,
        route: "nonpaying_personal_no_fallback", model: "gpt-6-luna",
        reasoning_effort: "none", cost_basis: "current_nonpaying_personal_prerequisite",
        ...(standing ? { chat_contract: 1 } : {}),
        admission: { id: "a".repeat(64), expires_at_unix: Math.floor(Date.now()/1000)+600,
                     ...(standing ? { standing: true } : {}),
                     max_requests: standing ? 20 : 8, max_requests_per_game: standing ? 20 : 8 } }));
    } else if (command === "seat-responses") {
      const envelope = JSON.parse(input);
      if (envelope.admission_id !== "a".repeat(64)) process.exit(5);
      const body = envelope.body;
      const data = JSON.parse(body.input);
      if (body.store !== false || body.tools.length || data.seat !== "player-0" || body.model !== "gpt-6-luna" || body.reasoning?.effort !== "none") process.exit(4);
      console.log(JSON.stringify({ status: "completed", output: [{ type: "message", role: "assistant",
        content: [{ type: "output_text", text: JSON.stringify({ prompt: data.prompt.id,
          answer: { type: "act", actionId: "cast" } }) }] }],
        usage: { input_tokens: 120, output_tokens: 12, total_tokens: 132 } }));
    } else if (command === "seat-chat" && standing) {
      const envelope = JSON.parse(input);
      if (envelope.admission_id !== "a".repeat(64) || typeof envelope.game !== "string" ||
          Object.keys(envelope).sort().join() !== "admission_id,game,public" ||
          envelope.public.name !== "Ada" || "hand" in envelope.public) process.exit(6);
      console.log(JSON.stringify({ status: "completed", text: "Hallo, Alex!",
        usage: { input_tokens: 80, output_tokens: 8, total_tokens: 88 } }));
    } else process.exit(3);
  `, { mode: 0o700 });
  t.after(() => rmSync(home, { recursive: true, force: true }));
  return { home, native };
}

test("Native Responses: actual child stdin wire, usage and isolated native seat answer", async (t) => {
  const { native } = nativeFixture(t);
  const provider = await createNativeResponsesDecider({
    invoke: (command, body, signal) => invokeNativeSeat(command, body, signal, native),
    maxRequests: 1,
  });
  const { wire, prompt, accept } = api({ decide: provider.decide });
  prompt(28, play);
  for (let i = 0; i < 200 && wire.length === 0; i++)
    await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(wire[0].state.action.output.actionId, "cast");
  accept(4);
  await tick();
  assert.equal(provider.usage().responses, 1);
  assert.equal(provider.usage().outputTokens, 12);
  await assert.rejects(provider.decide(responsesContext("game-2")), { code: "grantUnavailable" });
  await assert.rejects(createNativeResponsesDecider({ invoke: async () =>
    ({client_verified: true, billing_probe: false, route: "responses_then_subscription", model: "gpt-5.4-nano"}) }),
    { code: "grantUnavailable" });
});

const PUBLIC_CHAT = {
  name: "Ada", line: { from: "Alex", text: "@Ada Hallo", at: 42 },
  turn: 3, step: "main1", players: [{ name: "Ada", life: 40 }, { name: "Alex", life: 38 }], messages: [],
};

test("Native public chat: actual child stdin, existing helper compatibility, shared usage", async (t) => {
  const { native } = nativeFixture(t, true);
  const provider = await createNativeResponsesDecider({
    invoke: (command, body, signal) => invokeNativeSeat(command, body, signal, native),
  });
  assert.equal(provider.usage().maxRequests, 20);
  assert.equal(provider.usage().maxRequestsPerGame, 20);
  provider.beginGame(scope);
  assert.equal(await provider.converse(PUBLIC_CHAT, new AbortController().signal, scope), "Hallo, Alex!");
  assert.equal(await provider.converse(PUBLIC_CHAT, new AbortController().signal, scope), "Hallo, Alex!");
  assert.equal(await provider.converse(PUBLIC_CHAT, new AbortController().signal, scope), null);
  assert.equal((await provider.decide(responsesContext("game-chat"))).answer.actionId, "cast");
  assert.equal(provider.usage().attempts, 3);
  assert.equal(provider.usage().responses, 3);
  assert.equal(provider.usage().chat.attempts, 2);
  assert.equal(provider.usage().chat.outputTokens, 16);
  assert.equal(provider.usage().outputTokens, 28);
  const old = await createNativeResponsesDecider({ invoke: async () => approvedDoctor() });
  assert.equal(old.converse, undefined);
});

test("A standing admission sets the default limits, explicit tiny limits keep chat off", async () => {
  const doctor = approvedDoctor(1000, 900);
  doctor.admission.standing = true;
  doctor.chat_contract = 1;
  let calls = 0;
  const invoke = async command => {
    if (command === "seat-doctor") return doctor;
    calls++;
    return { status: "completed", text: "Hallo!", usage: { input_tokens: 10, output_tokens: 3, total_tokens: 13 } };
  };
  const defaults = await createNativeResponsesDecider({ invoke });
  assert.equal(defaults.usage().maxRequests, 1000);
  assert.equal(defaults.usage().maxRequestsPerGame, 900);
  assert.equal(await defaults.converse(PUBLIC_CHAT, new AbortController().signal, scope), "Hallo!");
  const { chat_contract: _chat, ...older } = doctor;
  const silent = await createNativeResponsesDecider({ invoke: async () => older });
  assert.equal(silent.converse, undefined);
  assert.equal(silent.usage().maxRequestsPerGame, 900, "an older helper still plays a whole game");
  const tiny = await createNativeResponsesDecider({ invoke, maxRequests: 8 });
  assert.equal(tiny.usage().maxRequests, 8);
  assert.equal(tiny.converse, undefined);
  const tightGame = await createNativeResponsesDecider({ invoke, maxRequests: 20, maxRequestsPerGame: 9 });
  assert.equal(tightGame.converse, undefined);
  assert.equal(calls, 1);
});

test("Native public chat: comments stop after a third of the budget, questions use the rest", async () => {
  const doctor = approvedDoctor(1000, 900);
  doctor.admission.standing = true;
  doctor.chat_contract = 1;
  const provider = await createNativeResponsesDecider({ invoke: async (command) =>
    command === "seat-doctor" ? doctor
      : { status: "completed", text: "Ja.", usage: { input_tokens: 10, output_tokens: 3, total_tokens: 13 } } });
  const signal = new AbortController().signal;
  const count = async (info) => {
    let answers = 0;
    while (await provider.converse(info, signal, scope)) answers++;
    return answers;
  };
  assert.equal(await count({ ...PUBLIC_CHAT, line: null }), 8);
  assert.equal(await count(PUBLIC_CHAT), 16);
  assert.equal(await provider.converse(PUBLIC_CHAT, signal, { game: "next", seat: "player-0" }), "Ja.");
});

test("Native public chat: a line which the helper refuses does not silence Ada", async () => {
  const doctor = approvedDoctor(1000, 900);
  doctor.admission.standing = true;
  doctor.chat_contract = 1;
  const sent = [];
  const provider = await createNativeResponsesDecider({ invoke: async (command, body) => {
    if (command === "seat-doctor") return doctor;
    sent.push(body.public.messages.length);
    return body.public.messages.length ? { error: "request_refused" }
      : { status: "completed", text: "Ja.", usage: { input_tokens: 10, output_tokens: 3, total_tokens: 13 } };
  } });
  const info = { ...PUBLIC_CHAT, messages: [{ from: "Dot", text: "Token: 3 Goblins", at: 41 }] };
  assert.equal(await provider.converse(info, new AbortController().signal, scope), "Ja.");
  assert.deepEqual(sent, [1, 0]);
  assert.equal(provider.usage().chat.attempts, 1);
});

test("Native public chat: the table goes only to a helper which knows it", async () => {
  const table = { ...PUBLIC_CHAT, cards: [{ name: "Forest", types: "Land", text: "({T}: Add {G}.)" }],
    log: [{ turn: 3, text: "Alex played Forest" }],
    players: PUBLIC_CHAT.players.map((player) => ({ ...player, hand: 7, battlefield: [{ name: "Forest", count: 1 }] })) };
  const recorded = { ...table, decisions: [{ turn: 3, step: "main1", did: "passed" }],
    players: table.players.map((player, i) => ({ ...player, ...(i ? {} : { you: true, command: [{ name: "Hakbal", tax: 2 }] }) })) };
  for (const [known, expected] of [
    [{ chat_contract: 1, chat_contracts: [1, 2, 3] }, recorded],
    [{ chat_contract: 1, chat_contracts: [1, 2] }, table],
    [{ chat_contract: 1 }, PUBLIC_CHAT],
  ]) {
    const doctor = { ...approvedDoctor(1000, 900), ...known };
    doctor.admission.standing = true;
    let sent;
    const provider = await createNativeResponsesDecider({ invoke: async (command, body) => {
      if (command === "seat-doctor") return doctor;
      sent = body.public;
      return { status: "completed", text: "Ja.", usage: { input_tokens: 10, output_tokens: 3, total_tokens: 13 } };
    } });
    assert.equal(await provider.converse(recorded, new AbortController().signal, scope), "Ja.");
    assert.deepEqual(sent, expected);
  }
});

test("Native Responses: Ada uses the newest contract which the helper knows", async () => {
  for (const [contracts, effort, hash] of [
    [[1, 2, 3, 4, 5, 6], "medium", "ffc4853171b750a06e650c516a0b3bfff490a225b4adefae79da1dc9b29d0267"],
    [[1, 2, 3, 4, 5], "low", "ffc4853171b750a06e650c516a0b3bfff490a225b4adefae79da1dc9b29d0267"],
    [[1, 2, 3, 4], "low", "845382ec195ccacd3547f749e1f434322b83c2b7daa5952e814c22efe6e8c227"],
    [[1, 2, 3], "low", "d37bfdfbdeaa1be0b5edb923dbbb9dcb5864186b00bb4cd6a3479baa091c5956"],
    [undefined, "none", "05ce8a0d94323cb6eb97f2ec4de05565a838982540d5f46b773554ab2b57e74b"],
  ]) {
    const doctor = { ...approvedDoctor(20, 20), ...(contracts ? { seat_contracts: contracts } : {}) };
    let sent;
    const provider = await createNativeResponsesDecider({ invoke: async (command, { body } = {}) => {
      if (command === "seat-doctor") return doctor;
      sent = body;
      const reason = contracts?.includes(5) ? { reason: "It is free." } : {};
      return responsesReply(body, undefined, {}, reason);
    } });
    const { reason } = await provider.decide(responsesContext("effort-game"));
    assert.equal(reason, contracts?.includes(5) ? "It is free." : undefined);
    assert.equal(Object.hasOwn(sent.text.format.schema.properties, "reason"), Boolean(reason));
    assert.deepEqual(sent.reasoning, { effort });
    assert.equal(sent.model, "gpt-6-luna");
    assert.equal(sent.max_output_tokens, 1024);
    assert.equal(provider.usage().seatContract, contracts?.at(-1) ?? 2);
    assert.equal(provider.usage().reasoningEffort, effort);
    assert.equal(createHash("sha256").update(sent.instructions).digest("hex"), hash);
  }
});

test("Native Responses: with the newest contract a reason is required, and she sees her own last ones", async () => {
  const doctor = { ...approvedDoctor(20, 20), seat_contracts: [2, 3, 4, 5, 6] };
  const inputs = [];
  let extra = { reason: "First." };
  const provider = await createNativeResponsesDecider({ invoke: async (command, { body } = {}) => {
    if (command === "seat-doctor") return doctor;
    inputs.push(JSON.parse(body.input));
    return responsesReply(body, undefined, {}, extra);
  } });
  await provider.decide(responsesContext("game-1"));
  await provider.decide(responsesContext("game-2"));
  assert.equal(inputs[1].recent[0].reason, "First.");
  let game = 3;
  // The last one answers an earlier prompt.
  for (extra of [{}, { reason: 3 }, { reason: "a", more: "b" }, { reason: "Late.", prompt: "game-2" }])
    await assert.rejects(provider.decide(responsesContext(`game-${game++}`)), { code: "invalidModelReply" });
});

test("Native public chat: quota refusal, unknown usage and no retry", async () => {
  const doctor = approvedDoctor(20, 20);
  doctor.admission.standing = true;
  doctor.chat_contract = 1;
  let calls = 0;
  const provider = await createNativeResponsesDecider({ maxRequests: 20, maxRequestsPerGame: 20,
    invoke: async (command) => {
      if (command === "seat-doctor") return doctor;
      calls++;
      return { error: "credit_balance_exhausted" };
    } });
  assert.equal(await provider.converse(PUBLIC_CHAT, new AbortController().signal, scope), null);
  assert.equal(provider.usage().stopped, "grantExhausted");
  await assert.rejects(provider.decide(responsesContext()), { code: "grantUnavailable" });
  assert.equal(calls, 1);
  assert.equal(provider.usage().chat.unknownUsage, 1);
});

test("Native Responses: real CLI starts only a separate isolated Ada seat via canonical native doctor", async (t) => {
  const { home } = nativeFixture(t);
  const cli = new URL("./seat-client.mjs", import.meta.url);
  const state = join(home, "state");
  const child = spawn(process.execPath, [cli.pathname, "--state", state, "serve",
    "--name", "Ada", "--player", "responses", "--relay", "ws://127.0.0.1:9", "--decks", join(home, "decks.json")],
    { env: { ...process.env, HOME: home }, stdio: ["ignore", "ignore", "ignore"] });
  const closed = once(child, "close");
  t.after(async () => { child.kill("SIGKILL"); await closed; });
  let status;
  for (let i = 0; i < 200 && !status; i++) {
    await new Promise((resolve) => setTimeout(resolve, 10));
    status = await request(join(state, "seat.sock"), { command: "status" }).catch(() => undefined);
  }
  assert.equal(status?.ok, true);
  assert.equal(status.result.player, "API (responses)");
  assert.equal(status.result.name, "Ada");
  assert.deepEqual(status.result.modelUsage, { model: "gpt-6-luna", seatContract: 2, reasoningEffort: "none", attempts: 0, responses: 0, inputTokens: 0, outputTokens: 0, maxRequests: 8, maxRequestsPerGame: 8, gameAttempts: 0, unknownUsage: 0 });
});

function approvedDoctor(maxRequests = 8, maxPerGame = maxRequests) {
  return { client_verified: true, seat_contract: 2, billing_probe: false,
    route: "nonpaying_personal_no_fallback", model: "gpt-6-luna",
    reasoning_effort: "none", cost_basis: "current_nonpaying_personal_prerequisite",
    admission: { id: "b".repeat(64), expires_at_unix: Math.floor(Date.now()/1000)+600,
      max_requests: maxRequests, max_requests_per_game: maxPerGame } };
}

test("Native Responses: commentary ignored, one final answer required, multiple answers rejected", async () => {
  const commentary = { type: "message", phase: "commentary", role: "assistant", content: [{
    type: "output_text", text: "thinking; not a legal action"
  }] };
  let variant = 0;
  const adapter = createResponsesDecider({
    model: "qualified", reserve: async () => responseReservation(async (body) => {
      const reply = responsesReply(body);
      reply.output[1].phase = "final_answer";
      reply.output.splice(1, 0, commentary);
      if (++variant === 2) reply.output.push(reply.output.at(-1));
      return reply;
    }),
  });
  assert.equal((await adapter.decide(responsesContext("game-31"))).answer.actionId, "cast");
  await assert.rejects(adapter.decide(responsesContext("game-32")), { code: "invalidModelReply" });
  assert.equal(adapter.usage().responses, 2);
});

test("Native Responses: the model learns why its answer was refused, nothing repairs it", async () => {
  const replies = [
    [{ chosenCardIds: ["c1"] }],
    { type: "chooseCardsDecision", chosenCardIds: ["c9"] },
    { type: "chooseCardsDecision", chosenCardIds: ["c1"] },
    { type: "act", actionId: "undo:cast" },
    { type: "act", actionId: "cast" },
  ];
  const seen = [];
  const provider = await createNativeResponsesDecider({ invoke: async (command, { body } = {}) => {
    if (command === "seat-doctor") return approvedDoctor();
    const { prompt, rejected, recent } = JSON.parse(body.input);
    seen.push({ rejected, recent });
    const reply = responsesReply(body);
    reply.output[1].content[0].text = JSON.stringify({ prompt: prompt.id, answer: replies.shift() });
    return reply;
  } });
  const context = responsesContext("game-60");
  context.prompt.input = { type: "chooseCards", min: 1, max: 1, cards: [{ id: "c1" }, { id: "c2" }] };
  context.prompt.answer = [{ type: "chooseCardsDecision", chosenCardIds: ["<1 to 1 card ids>"] }];
  provider.beginGame(scope);
  await assert.rejects(provider.decide(context), { code: "invalidModelReply" });
  await assert.rejects(provider.decide(context), { code: "invalidModelReply" });
  assert.deepEqual((await provider.decide(context)).answer, { type: "chooseCardsDecision", chosenCardIds: ["c1"] });
  assert.deepEqual(seen[0], { rejected: undefined, recent: undefined });
  assert.deepEqual(seen[1].rejected, { answer: '[{"chosenCardIds":["c1"]}]',
    reason: "the answer must be an object with a type" });
  assert.match(seen[2].rejected.reason, /c9/);
  await assert.rejects(provider.decide(responsesContext("game-61")), { code: "invalidModelReply" });
  assert.equal((await provider.decide(responsesContext("game-61"))).answer.actionId, "cast");
  assert.equal(seen[3].rejected, undefined, "another prompt starts without the old refusal");
  assert.match(seen[4].rejected.reason, /not offered: undo:cast/);
});

// Checks a value against the strict subset which the adapter sends to the provider.
function fits(schema, value) {
  if (schema.anyOf) return schema.anyOf.some((entry) => fits(entry, value));
  if (schema.type === "string") return typeof value === "string" && (!schema.enum || schema.enum.includes(value));
  if (schema.type === "boolean") return typeof value === "boolean";
  if (schema.type === "integer")
    return Number.isInteger(value) && value >= (schema.minimum ?? -Infinity) && value <= (schema.maximum ?? Infinity);
  if (schema.type === "array")
    return Array.isArray(value) && value.length >= (schema.minItems ?? 0) &&
      value.length <= (schema.maxItems ?? Infinity) && value.every((entry) => fits(schema.items, entry));
  assert.equal(schema.type, "object");
  assert.equal(schema.additionalProperties, false);
  assert.deepEqual(schema.required, Object.keys(schema.properties));
  return value !== null && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === schema.required.length &&
    schema.required.every((key) => Object.hasOwn(value, key) && fits(schema.properties[key], value[key]));
}

function firstFields(schema) {
  return schema.properties.answer.anyOf.map(({ properties }) => {
    const [key, value] = Object.entries(properties)[0];
    return key === "type" ? value.enum[0] : key;
  });
}

async function schemaFor(input, answers) {
  let schema;
  const provider = await createNativeResponsesDecider({ invoke: async (command, { body } = {}) => {
    if (command === "seat-doctor") return approvedDoctor();
    schema = body.text.format.schema;
    return responsesReply(body, answers[0]);
  } });
  const context = responsesContext("game-90");
  context.prompt.input = input;
  context.prompt.answer = answers.map(({ type }) => ({ type }));
  provider.beginGame(scope);
  return { schema, answer: (await provider.decide(context)).answer, schemaNow: () => schema };
}

test("Native Responses: the reply schema offers what the open prompt offers, nothing else", async () => {
  const attackers = [{ attackerId: "a", validTargetIds: ["p1"] }, { attackerId: "b", validTargetIds: ["p1", "p2"] }];
  const blocked = [{ attackerId: "a", validBlockerIds: ["x", "y"] }, { attackerId: "b", validBlockerIds: [] }];
  const cards = [{ id: "c1" }, { id: "c2" }, { id: "c3" }];
  const cases = [
    [{ type: "chooseStartingPlayer", playerIds: ["p0", "p1"] },
      [{ type: "chooseStartingPlayerDecision", playerId: "p1" }], [{ type: "chooseStartingPlayerDecision", playerId: "p9" }]],
    [{ type: "mulligan" }, [{ type: "mulliganDecision", keep: true }], [{ type: "mulliganDecision", keep: "yes" }]],
    [{ type: "mulliganPutBack", handCardIds: ["c1", "c2"], count: 1 },
      [{ type: "mulliganPutBackDecision", cardIds: ["c2"] }], [{ type: "mulliganPutBackDecision", cardIds: [] }]],
    [play, [{ type: "act", actionId: "cast" }, { type: "pass" }, { type: "pass", exhaustStack: true },
      { type: "pass", to: "nextStop" }, { type: "pass", to: "endTurn" },
      { type: "pass", until: { playerId: "player-1", phase: "main2" } }],
      [{ type: "act", actionId: "undo:cast" }, { type: "pass", to: "never" }, { type: "cancel" },
        { type: "pass", until: { playerId: "player-9", phase: "main2" } }]],
    [{ type: "payManaCost", actions: [{ id: "untap:f" }], cancellable: true, canConfirmFromPool: false },
      [{ type: "pay" }, { type: "act", actionId: "untap:f" }, { type: "cancel" }],
      [{ type: "act", actionId: "undo:f" }, { type: "pay", auto: false }]],
    [{ type: "chooseAttackers", attackers },
      [{ type: "declareAttackers", assignments: [{ attackerId: "b", targetId: "p2" }] }, { type: "declareAttackers", assignments: [] }],
      [{ type: "declareAttackers", assignments: [{ attackerId: "z", targetId: "p2" }] }]],
    [{ type: "chooseAttackers", attackers: [{ attackerId: "a", validTargetIds: [] }] },
      [{ type: "declareAttackers", assignments: [] }],
      [{ type: "declareAttackers", assignments: [{ attackerId: "a", targetId: "p1" }] }]],
    [{ type: "chooseBlockers", attackers: blocked },
      [{ type: "declareBlockers", assignments: [{ blockerId: "x", attackerId: "a" }] }, { type: "declareBlockers", assignments: [] }],
      [{ type: "declareBlockers", assignments: [{ blockerId: "a", attackerId: "x" }] }]],
    [{ type: "chooseBlockers", attackers: [blocked[1]] }, [{ type: "declareBlockers", assignments: [] }],
      [{ type: "declareBlockers", assignments: [{ blockerId: "x", attackerId: "b" }] }]],
    [{ type: "chooseBoardTargets", candidates: [{ id: "t", kind: "card" }], chosenTargets: 0, minTargets: 1, cancellable: true },
      [{ type: "boardTargets", chosen: ["t"] }, { type: "cancel" }],
      [{ type: "boardTargets", chosen: [] }, { type: "boardTargets", chosen: ["t", "t"] }]],
    [{ type: "chooseBoardTargets", candidates: [], chosenTargets: 1, minTargets: 1, cancellable: false },
      [{ type: "boardTargets", chosen: [] }], [{ type: "boardTargets", chosen: ["t"] }, { type: "cancel" }]],
    [{ type: "chooseBoolean" }, [{ type: "decision", value: false }], [{ type: "decision", value: 1 }]],
    [{ type: "chooseFromSelection", minTotal: 1, maxTotal: 1, options: [{ label: "A", weight: 1 }, { label: "B", weight: 1 }] },
      [{ type: "selectionDecision", chosenIndices: [1] }],
      [{ type: "selectionDecision", chosenIndices: [2] }, { type: "selectionDecision", chosenIndices: [] }]],
    [{ type: "revealCards" }, [{ type: "revealCardsAcknowledged" }], [{ type: "pass" }]],
    [{ type: "diceRolled" }, [{ type: "diceRolledAcknowledged" }], [{}]],
    [{ type: "scry", cards, zones: ["top", "bottom"] }, [{ type: "scryDecision", zoneCardIds: [["c2"], ["c1", "c3"]] }],
      [{ type: "scryDecision", zoneCardIds: [["c1", "c2", "c3"]] }]],
    [{ type: "scry", cards: [], zones: ["top"] }, [{ type: "scryDecision", zoneCardIds: [[]] }],
      [{ type: "scryDecision", zoneCardIds: [["c1"]] }]],
    [{ type: "chooseNumber", min: 0, max: 3 }, [{ type: "numberDecision", chosenNumber: 3 }], [{ type: "numberDecision", chosenNumber: 4 }]],
    [{ type: "chooseDamageAssignmentOrder", blockerIds: ["x", "y"] },
      [{ type: "damageAssignmentOrderDecision", orderedBlockerIds: ["y", "x"] }],
      [{ type: "damageAssignmentOrderDecision", orderedBlockerIds: ["y"] }]],
    [{ type: "chooseCombatDamageAssignment", blockerIds: ["x"], defenderId: "p1", totalDamage: 3 },
      [{ type: "combatDamageAssignmentDecision", assignments: [{ assigneeId: "x", damage: 1 }, { assigneeId: "p1", damage: 2 }] }],
      [{ type: "combatDamageAssignmentDecision", assignments: [{ assigneeId: "p2", damage: 3 }] }]],
    [{ type: "chooseCards", cards, min: 1, max: 2 }, [{ type: "chooseCardsDecision", chosenCardIds: ["c3", "c1"] }],
      [{ type: "chooseCardsDecision", chosenCardIds: ["c1", "c2", "c3"] }, { type: "chooseCardsDecision", chosenCardIds: ["c9"] }]],
    [{ type: "chooseCards", cards: [], min: 1, max: 1 }, [{ type: "chooseCardsDecision", chosenCardIds: [] }], [{ type: "act" }]],
    [{ type: "reorder", items: [{ id: "i1" }, { id: "i2" }] }, [{ type: "reorderDecision", orderedIds: ["i2", "i1"] }],
      [{ type: "reorderDecision", orderedIds: ["i1"] }]],
  ];
  for (const [input, offered, foreign] of cases) {
    const { schemaNow, answer } = await schemaFor(input, offered);
    const { answer: answers } = schemaNow().properties;
    assert.deepEqual(answer, offered[0]);
    for (const entry of offered) {
      assert.ok(fits(answers, entry), `${input.type} offers ${JSON.stringify(entry)}`);
      const prompt = { input };
      assert.doesNotThrow(() => promptAction(prompt, entry, responsesContext().view, 0));
    }
    for (const entry of foreign) assert.ok(!fits(answers, entry), `${input.type} refuses ${JSON.stringify(entry)}`);
    const first = firstFields(schemaNow());
    assert.equal(new Set(first).size, first.length, `${input.type} forms differ in their first field`);
  }
  const colors = { type: "chooseColor", validColors: ["G", "W", "U"], amount: 1, repeatAllowed: false };
  const picked = await schemaFor(colors, [{ type: "colorDecision", chosenColors: { G: 0, W: 1, U: 0 } }]);
  assert.deepEqual(picked.answer, { type: "colorDecision", chosenColors: { W: 1 } });
  assert.ok(!fits(picked.schemaNow().properties.answer, { type: "colorDecision", chosenColors: { W: 1, B: 1 } }));
});

test("Native Responses: a very long choice stays open for the validator instead of breaking the provider's limits", async () => {
  const cards = Array.from({ length: 401 }, (_, index) => ({ id: `card-${index}` }));
  const { schemaNow } = await schemaFor({ type: "chooseCards", cards, min: 1, max: 1 },
    [{ type: "chooseCardsDecision", chosenCardIds: ["card-400"] }]);
  assert.deepEqual(schemaNow().properties.answer.anyOf[0].properties.chosenCardIds.items, { type: "string" });
});

test("Native Responses: a move that keeps leading back to the same state is no longer offered", async () => {
  const offers = [];
  const provider = await createNativeResponsesDecider({ invoke: async (command, { body } = {}) => {
    if (command === "seat-doctor") return approvedDoctor(40, 40);
    const forms = body.text.format.schema.properties.answer.anyOf;
    offers.push(forms.map(({ properties }) => properties.type.enum[0]).join());
    return responsesReply(body, forms[0].properties.actionId
      ? { type: "act", actionId: forms[0].properties.actionId.enum[0] } : { type: forms[0].properties.type.enum[0] });
  }, maxRequests: 40 });
  provider.beginGame(scope);
  let id = 100;
  const ask = async (input, turn = 3, again = false) => {
    const context = responsesContext("game-" + (again ? id - 1 : id++));
    context.view.turn = turn;
    context.prompt.input = input;
    context.prompt.answer = ["pay", "act", "cancel", "pass"].map((type) => ({ type }));
    return (await provider.decide(context)).answer;
  };
  const unpayable = { type: "payManaCost", canConfirmFromPool: false, cancellable: true, actions: [] };
  assert.equal((await ask(unpayable)).type, "pay");
  assert.equal((await ask(unpayable)).type, "pay");
  assert.equal((await ask(unpayable, 3, true)).type, "pay", "an undelivered answer is given again");
  assert.equal((await ask(unpayable, 3, true)).type, "pay");
  assert.equal((await ask(unpayable)).type, "cancel");
  assert.equal((await ask(play)).actionId, "cast");
  assert.equal((await ask(play)).actionId, "cast");
  assert.equal((await ask(play)).type, "pass");
  assert.equal((await ask(play, 4)).actionId, "cast", "another turn starts afresh");
  const trapped = { ...unpayable, cancellable: false };
  await ask(trapped, 4);
  await ask(trapped, 4);
  await assert.rejects(ask(trapped, 4), { code: "noUsefulAnswer" });
  assert.equal(provider.usage().gameBlocked, "noUsefulAnswer");
  assert.equal(offers.length, 11, "nothing is sent for a prompt without a way out");
  provider.resume();
  assert.equal((await ask(trapped, 4)).type, "pay", "the operator's resume starts afresh");
  assert.equal(provider.usage().attempts, 12, "used attempts stay used");
});

test("Native Responses: own answers of this turn are shown again, bounded and never across turns or games", async () => {
  const seen = [];
  const provider = await createNativeResponsesDecider({ invoke: async (command, { body } = {}) => {
    if (command === "seat-doctor") return approvedDoctor(40, 30);
    const { recent, prompt } = JSON.parse(body.input);
    seen.push(recent);
    return responsesReply(body, { type: "act", actionId: prompt.input.actions[0].id });
  }, maxRequests: 40, maxRequestsPerGame: 30 });
  const pay = (id, untap) => {
    const context = responsesContext("game-" + id);
    context.prompt.input = { type: "payManaCost", canConfirmFromPool: untap, actions: [untap
      ? { id: "untap:f", type: "undoMana", cardId: "f" }
      : { id: "tap:f:0", type: "activateAbility", cardId: "f", description: "{T}: Add {G}." }] };
    context.prompt.names = { f: "Forest" };
    return context;
  };
  provider.beginGame(scope);
  for (let i = 0; i < 10; i++) await provider.decide(pay(70 + i, i % 2 === 1));
  assert.equal(seen[0], undefined);
  assert.deepEqual(seen[2], [
    { prompt: "payManaCost", answer: { type: "act", actionId: "tap:f:0" }, action: "activateAbility: {T}: Add {G}.: Forest" },
    { prompt: "payManaCost", answer: { type: "act", actionId: "untap:f" }, action: "undoMana: Forest" },
  ]);
  assert.equal(seen[9].length, 8);
  const next = pay(80, false);
  next.view.turn = 4;
  await provider.decide(next);
  assert.equal(seen[10], undefined);
  provider.beginGame({ ...scope, game: "other" });
  await provider.decide({ ...next, game: "other" });
  assert.equal(seen[11], undefined);
});

test("Native Responses: reconnect aborts old request and a fresh opening runs, no double submit", async () => {
  const first = Promise.withResolvers();
  let requests = 0;
  const provider = await createNativeResponsesDecider({ invoke: async (command, envelope, signal) => {
    if (command === "seat-doctor") return approvedDoctor();
    requests++;
    if (requests === 1) {
      await first.promise;
      assert.equal(signal.aborted, true);
    }
    return responsesReply(envelope.body);
  } });
  const { seat, wire, prompt, accept } = api({ decide: provider.decide,
    beginGame: provider.beginGame, providerUsage: provider.usage, timeoutMs: 50_000 });
  prompt(40, play);
  await tick();
  seat.setPhase("reconnecting");
  seat.game.prompt = null;
  seat.ws = { ...seat.ws };
  seat.setPhase("online");
  prompt(40, play);
  assert.equal(requests, 1);
  first.resolve();
  await tick();
  assert.equal(requests, 2);
  assert.equal(wire.length, 1);
  assert.equal(wire[0].state.action.output.actionId, "cast");
  accept(4);
  await tick();
  assert.equal(provider.usage().responses, 2);
  assert.equal(provider.usage().stopped, undefined);
});

test("Native Responses: transient unknown usage is bounded and needs a fresh legal prompt", async () => {
  let calls = 0;
  const provider = await createNativeResponsesDecider({ invoke: async (command, envelope) => {
    if (command === "seat-doctor") return approvedDoctor();
    calls++;
    return { error: "provider_transient" };
  }, retryDelaysMs: [0] });
  const { seat, wire, prompt } = api({ decide: provider.decide,
    beginGame: provider.beginGame, providerUsage: provider.usage, timeoutMs: 50_000 });
  prompt(41, play);
  await tick();
  assert.deepEqual(wire, [{ type: "RequestResync" }]);
  assert.equal(seat.status().modelUsage.lastError, "interrupted");
  seat.changed();
  assert.equal(calls, 1);
  prompt(41, play);
  await tick();
  assert.equal(calls, 2);
  prompt(41, play);
  await tick();
  assert.equal(calls, 2);
  assert.equal(seat.status().modelUsage.gameBlocked, "promptRetryLimit");
  assert.equal(seat.status().modelUsage.unknownUsage, 2);
  assert.ok(wire.every((entry) => entry.type === "RequestResync"));
});

test("Native Responses: >12-second answer still reaches the authoritative opening", async () => {
  const provider = await createNativeResponsesDecider({ invoke: async (command, envelope, signal) => {
    if (command === "seat-doctor") return approvedDoctor();
    await new Promise((resolve) => setTimeout(resolve, 12_100));
    assert.equal(signal.aborted, false);
    return responsesReply(envelope.body);
  } });
  const { wire, prompt, accept } = api({ decide: provider.decide,
    beginGame: provider.beginGame, providerUsage: provider.usage, timeoutMs: 50_000 });
  prompt(42, play);
  await new Promise((resolve) => setTimeout(resolve, 12_250));
  assert.equal(wire[0]?.state?.action?.output?.actionId, "cast");
  accept(4);
  await tick();
  assert.equal(provider.usage().responses, 1);
});

test("Native Responses: 411 distinct legal prompts plus a second game, total and per-game admission bounds", async () => {
  let calls = 0;
  const invoke = async (command, envelope) => {
    if (command === "seat-doctor") return approvedDoctor(600, 411);
    calls++;
    return responsesReply(envelope.body);
  };
  const pilot = await createNativeResponsesDecider({ invoke });
  assert.equal(pilot.usage().maxRequests, 8);
  await assert.rejects(createNativeResponsesDecider({ invoke, maxRequests: 601 }), { code: "grantUnavailable" });
  await assert.rejects(createNativeResponsesDecider({ invoke, maxRequests: 600, maxRequestsPerGame: 412 }), { code: "grantUnavailable" });
  await assert.rejects(createNativeResponsesDecider({ invoke: async () => ({ ...approvedDoctor(), admission: null }) }),
    { code: "grantUnavailable" });
  const provider = await createNativeResponsesDecider({ invoke, maxRequests: 600, maxRequestsPerGame: 411 });
  provider.beginGame({ game: scope.game, seat: scope.seat });
  for (let i = 1; i <= 411; i++) await provider.decide(responsesContext("game-" + i));
  assert.equal(calls, 411);
  await assert.rejects(provider.decide(responsesContext("game-412")), { code: "grantUnavailable" });
  assert.equal(provider.usage().gameBlocked, "gameLimit");
  provider.beginGame({ game: "second", seat: scope.seat });
  for (let i = 1; i <= 189; i++) await provider.decide({ ...responsesContext("second-" + i), game: "second" });
  assert.equal(calls, 600);
  await assert.rejects(provider.decide({ ...responsesContext("second-190"), game: "second" }), { code: "grantUnavailable" });
  assert.equal(provider.usage().stopped, "runLimit");
  assert.throws(() => provider.beginGame({ game: scope.game, seat: scope.seat }), { code: "staleScope" });
  assert.equal(provider.usage().responses, 600);
});

test("Native Responses: previously consumed persistent caps reported as run or game limits", async () => {
  let calls = 0;
  const provider = await createNativeResponsesDecider({ invoke: async (command) => {
    if (command === "seat-doctor") return approvedDoctor();
    return { error: ++calls === 1 ? "game_limit" : "run_limit" };
  } });
  provider.beginGame({ game: scope.game, seat: scope.seat });
  await assert.rejects(provider.decide(responsesContext("game-51")), { code: "grantUnavailable" });
  assert.equal(provider.usage().gameBlocked, "gameLimit");
  assert.equal(provider.usage().nativeDenied, 1);
  await assert.rejects(provider.decide(responsesContext("game-52")), { code: "grantUnavailable" });
  assert.equal(calls, 1);
  provider.beginGame({ game: "second", seat: scope.seat });
  await assert.rejects(provider.decide({ ...responsesContext("second-1"), game: "second" }), { code: "grantUnavailable" });
  assert.equal(provider.usage().stopped, "runLimit");
  assert.equal(provider.usage().nativeDenied, 2);
  assert.equal(provider.usage().unknownUsage, 0);
  await assert.rejects(provider.decide({ ...responsesContext("second-2"), game: "second" }), { code: "grantUnavailable" });
  assert.equal(calls, 2);
});

test("Native Responses: terminal missing/invalid usage is counted exactly once", async () => {
  for (const change of [{ usage: undefined }, { usage: { input_tokens: -1, output_tokens: 4, total_tokens: 3 } }]) {
    let calls = 0;
    const provider = await createNativeResponsesDecider({ invoke: async (command, envelope) => {
      if (command === "seat-doctor") return approvedDoctor();
      calls++;
      return responsesReply(envelope.body, undefined, change);
    } });
    await assert.rejects(provider.decide(responsesContext("game-61")), { code: "grantUnavailable" });
    await assert.rejects(provider.decide(responsesContext("game-62")), { code: "grantUnavailable" });
    assert.equal(provider.usage().attempts, 1);
    assert.equal(provider.usage().responses, 0);
    assert.equal(provider.usage().unknownUsage, 1);
    assert.equal(calls, 1);
  }
});

test("Native Responses: actual child losing the terminal response counts unknown usage", async (t) => {
  const { native } = nativeFixture(t);
  writeFileSync(native, "#!" + process.execPath + "\n" + `
    import { readFileSync } from "node:fs";
    const command = process.argv[2]; readFileSync(0, "utf8");
    if (command === "seat-doctor")
      console.log(JSON.stringify({ client_verified: true, seat_contract: 2, billing_probe: false,
        route: "nonpaying_personal_no_fallback", model: "gpt-6-luna",
        reasoning_effort: "none", cost_basis: "current_nonpaying_personal_prerequisite",
        admission: { id: "c".repeat(64), expires_at_unix: Math.floor(Date.now()/1000)+600,
                     max_requests: 8, max_requests_per_game: 8 } }));
    // seat-responses exits successfully but loses the response (unknown usage).
  `, { mode: 0o700 });
  const provider = await createNativeResponsesDecider({
    invoke: (command, body, signal) => invokeNativeSeat(command, body, signal, native),
  });
  await assert.rejects(provider.decide(responsesContext("game-63")), { code: "grantUnavailable" });
  assert.equal(provider.usage().attempts, 1);
  assert.equal(provider.usage().responses, 0);
  assert.equal(provider.usage().unknownUsage, 1);
  assert.equal(provider.usage().stopped, "providerStopped");
});

const REISSUE = { type: "RequestResync" };

// A native helper that answers each request from `replies`, then with a legal action.
async function pilot(replies, { max = 8, perGame = max, delays = [1, 1, 1, 1], ...options } = {}) {
  let calls = 0, running = 0;
  const provider = await createNativeResponsesDecider({
    maxRequests: max,
    maxRequestsPerGame: perGame,
    retryDelaysMs: delays,
    invoke: async (command, envelope, signal) => {
      if (command === "seat-doctor") return approvedDoctor(600);
      assert.equal(++running, 1, "one decision at a time");
      try {
        const reply = replies[calls++];
        if (typeof reply === "function") return await reply(envelope.body, signal);
        return reply ?? responsesReply(envelope.body);
      } finally {
        running--;
      }
    },
  });
  const game = api({
    decide: provider.decide, beginGame: provider.beginGame, providerUsage: provider.usage,
    resume: provider.resume, modelMode: "responses", timeoutMs: 50_000, ...options,
  });
  game.seat.room.ranked.enabled = false;
  // The node sends the state and the open prompt again for each resync.
  const reissue = async (id) => {
    await eventually(() => game.wire.at(-1)?.type === "RequestResync" && !game.seat.game.prompt);
    game.prompt(id, play);
  };
  return { ...game, provider, reissue, calls: () => calls, usage: () => game.seat.status().modelUsage };
}

async function eventually(check) {
  for (let i = 0; i < 300; i++) {
    if (check()) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  assert.fail("condition not reached: " + check);
}

const answered = (wire) => wire.filter((entry) => entry.state).map(({ state }) => state.promptId);

test("Native Responses: a short provider outage does not end Ada's game", async () => {
  const table = await pilot([{ error: "provider_transient" }, { error: "provider_transient" }, { error: "provider_transient" }]);
  table.prompt(70, play);
  for (let i = 0; i < 3; i++) await table.reissue(70);
  await eventually(() => answered(table.wire).length === 1);
  table.accept(4);
  table.prompt(71, play);
  await eventually(() => answered(table.wire).length === 2);
  assert.deepEqual(answered(table.wire), [70, 71]);
  assert.equal(table.usage().unknownUsage, 3);
  assert.equal(table.usage().attempts, 5);
  assert.equal(table.usage().gameBlocked, undefined);
  assert.equal(table.seat.status().playerReleased, undefined);
});

test("Native Responses: the provider's Retry-After outlasts a reissued prompt", async () => {
  const table = await pilot([{ error: "provider_transient", retry_after_ms: 80 }]);
  const started = Date.now();
  table.prompt(72, play);
  await eventually(() => table.usage().retryAt);
  table.prompt(72, { ...play, actions: [...play.actions] });
  table.seat.game.prompt = null;
  table.prompt(72, play);
  await tick();
  assert.equal(table.calls(), 1);
  await eventually(() => table.calls() === 2);
  assert.ok(Date.now() - started >= 79);
  for (const hint of [{ retry_after_ms: 600_000 }, { retry: false }]) {
    const busy = await pilot([{ error: "provider_transient", ...hint }]);
    busy.prompt(73, play);
    await eventually(() => busy.seat.status().playerReleased);
    assert.equal(busy.seat.status().playerReleased, "providerBusy");
    assert.equal(busy.calls(), 1);
  }
});

test("Native Responses: two illegal answers recover, the third one hands the prompt over", async () => {
  const illegal = (body) => responsesReply(body, { type: "act", actionId: "fabricated" });
  const table = await pilot([illegal, illegal]);
  table.prompt(74, play);
  for (let i = 0; i < 2; i++) await table.reissue(74);
  await eventually(() => answered(table.wire).length === 1);
  assert.equal(table.usage().responses, 3);

  const stuck = await pilot([illegal, illegal, illegal]);
  stuck.prompt(75, play);
  for (let i = 0; i < 2; i++) await stuck.reissue(75);
  await eventually(() => stuck.seat.status().playerReleased);
  assert.equal(stuck.seat.status().playerReleased, "promptRetryLimit");
  assert.equal(stuck.seat.status().game.openPrompt, "game-75");
  assert.deepEqual(answered(stuck.wire), []);
});

test("Native Responses: reconnects neither use up the prompt's failures nor repeat without end", async () => {
  const cut = (body, signal) => new Promise((resolve, reject) =>
    signal.addEventListener("abort", () => reject(signal.reason), { once: true }));
  const reconnect = async ({ seat, prompt }, id) => {
    seat.setPhase("reconnecting");
    seat.game.prompt = null;
    seat.ws = { ...seat.ws };
    seat.setPhase("online");
    prompt(id, play);
    await tick();
  };
  const table = await pilot([cut, cut, cut, cut, { error: "provider_transient" }], { max: 20 });
  table.prompt(76, play);
  await tick();
  for (let i = 0; i < 4; i++) await reconnect(table, 76);
  assert.equal(table.usage().lastError, "interrupted");
  await table.reissue(76);
  await eventually(() => answered(table.wire).length === 1);
  assert.equal(table.usage().unknownUsage, 5);

  const flapping = await pilot(Array(20).fill(cut), { max: 20 });
  flapping.prompt(77, play);
  await tick();
  for (let i = 0; i < 12; i++) await reconnect(flapping, 77);
  assert.equal(flapping.calls(), 8);
  assert.equal(flapping.seat.status().playerReleased, "promptRetryLimit");
});

test("Native Responses: an exhausted run hands the open prompt to the operator and never readies again", async () => {
  const cases = [
    ["runLimit", 1, []],
    ["grantExhausted", 8, [undefined, { error: "credit_balance_exhausted" }]],
    ["providerStopped", 8, [undefined, { error: "provider_unavailable" }]],
    ["modelUnavailable", 8, [undefined, { error: "model_unavailable" }]],
    ["counterRefused", 8, [undefined, { error: "counter_refused" }]],
  ];
  for (const [reason, max, replies] of cases) {
    const table = await pilot(replies, { max });
    const { seat, wire, prompt, accept } = table;
    prompt(81, play);
    await eventually(() => answered(wire).length === 1);
    accept(4);
    await tick();
    const wake = seat.unattended({ after: null }, { gone: false });
    prompt(82, play);
    await eventually(() => seat.status().playerReleased);
    const status = seat.status();
    assert.equal(status.playerReleased, reason);
    assert.equal(status.modelUsage.stopped, reason);
    assert.equal(status.needsReadback, true);
    assert.equal(status.game.openPrompt, "game-82");
    assert.equal(table.calls(), reason === "runLimit" ? 1 : 2);
    assert.equal((await wake).prompt, "game-82");
    assert.deepEqual(answered(wire), [81], "no invented answer");

    // Either existing controller may take over; both never at once.
    const claim = seat.claimController({ ...scope, expiresAt: Date.now() + 10_000 });
    await assert.rejects(seat.answer({ prompt: "game-82", output: { type: "pass" } }), { code: "controllerBusy" });
    assert.throws(() => seat.resumePlayer(scope), { code: "controllerBusy" });
    seat.releaseController(claim.id);
    const answer = seat.answer({ prompt: "game-82", output: { type: "pass" }, waitMs: 0 });
    accept(5);
    assert.equal((await answer).answer.outcome, "accepted");
    assert.equal(seat.game.sent.sample.mode, "operator");
    prompt(83, play);
    await tick();
    assert.equal(table.calls(), reason === "runLimit" ? 1 : 2);

    assert.throws(() => seat.resumePlayer(scope), { code: "playerStopped" });
    assert.equal(seat.status().playerReleased, reason);
    seat.room.status = "Lobby";
    await assert.rejects(seat.setReady(true), { code: "playerStopped" });
    await assert.rejects(seat.start(), { code: "playerStopped" });
    assert.throws(() => seat.rematch("game"), { code: "playerStopped" });
    assert.ok(!wire.some(({ type }) => ["SetReady", "StartGame", "SetRematchIntent"].includes(type)));
  }
});

test("Native Responses: the operator lets Ada continue after a longer outage", async () => {
  const down = { error: "provider_transient" };
  const table = await pilot([down, down], { delays: [1] });
  table.prompt(84, play);
  await table.reissue(84);
  await eventually(() => table.seat.status().playerReleased);
  assert.equal(table.calls(), 2);
  assert.throws(() => table.seat.resumePlayer({ ...scope, game: "other" }), { code: "staleScope" });
  table.seat.resumePlayer(scope);
  await assert.rejects(table.seat.answer({ prompt: "game-84", output: { type: "pass" } }), { code: "controllerBusy" });
  await eventually(() => answered(table.wire).length === 1);
  assert.equal(table.usage().attempts, 3, "the run limit keeps every attempt");
  assert.throws(() => table.seat.resumePlayer(scope), { code: "notReleased" });

  const capped = await pilot([], { max: 8, perGame: 1 });
  capped.prompt(85, play);
  await eventually(() => answered(capped.wire).length === 1);
  capped.accept(4);
  capped.prompt(86, play);
  await eventually(() => capped.seat.status().playerReleased);
  assert.equal(capped.seat.status().playerReleased, "gameLimit");
  assert.throws(() => capped.seat.resumePlayer(scope), { code: "playerStopped" });
});

test("Native Responses: a second game starts with Ada after a released one, never with a stopped run", async () => {
  const table = await pilot([], { max: 2, perGame: 1 });
  const { seat, wire, prompt, engine, accept } = table;
  const next = (id) => {
    seat.receive({ type: "GameStarted", game_id: id, room_id: "room", player_order: ["Ada"] });
    engine({ kind: "state", forPlayer: "player-0", state: { gameView: { ...VIEW, gameId: id } } });
  };
  prompt(87, play);
  await eventually(() => answered(wire).length === 1);
  accept(4);
  prompt(88, play);
  await eventually(() => seat.status().playerReleased === "gameLimit");
  next("second");
  assert.equal(seat.status().playerReleased, undefined);
  prompt(1, play);
  await eventually(() => answered(wire).length === 2);
  assert.equal(seat.status().modelUsage.stopped, "runLimit");
  next("third");
  prompt(1, play);
  await eventually(() => seat.status().playerReleased === "runLimit");
  assert.equal(table.calls(), 2);
});

test("API seat: an answer the engine refuses twice goes to the operator", async () => {
  const table = await pilot([]);
  for (let i = 0; i < 3; i++) {
    table.prompt(89, play);
    await eventually(() => answered(table.wire).length === i + 1 || table.seat.status().playerReleased);
    table.refuse(89);
    await tick();
  }
  assert.deepEqual(answered(table.wire), [89, 89]);
  assert.equal(table.seat.status().playerReleased, "answerRefused");
});

test("Native Responses: only the helper's own refusal leaves an attempt out of unknown usage", async () => {
  const codes = { run_limit: "runLimit", policy_refused: "policyRefused", admission_refused: "admissionRefused",
    counter_refused: "counterRefused", transport_refused: "transportRefused" };
  for (const [error, stopped] of Object.entries(codes)) {
    const { provider } = await pilot([undefined, { error }]);
    await provider.decide(responsesContext("game-90"));
    await assert.rejects(provider.decide(responsesContext("game-91")), { code: "grantUnavailable" });
    const { attempts, responses, unknownUsage, nativeDenied, ...rest } = provider.usage();
    assert.deepEqual([attempts, responses, unknownUsage, nativeDenied, rest.stopped], [2, 1, 0, 1, stopped]);
  }
  for (const reply of [{ error: "refused" }, { error: "constructor" }, { status: "failed", error: null }]) {
    const { provider } = await pilot([reply]);
    await assert.rejects(provider.decide(responsesContext("game-92")), { code: "grantUnavailable" });
    assert.equal(provider.usage().unknownUsage, 1);
    assert.equal(provider.usage().stopped, "providerStopped");
  }
  const refusedPrompt = await pilot([{ error: "request_refused" }]);
  refusedPrompt.prompt(93, play);
  await eventually(() => refusedPrompt.seat.status().playerReleased === "requestRefused");
  assert.equal(refusedPrompt.usage().unknownUsage, 0);
  assert.equal(refusedPrompt.usage().stopped, undefined);

  const missing = await createNativeResponsesDecider({ invoke: (command, body, signal) =>
    command === "seat-doctor" ? approvedDoctor() : invokeNativeSeat(command, body, signal, "/nonexistent/helper") });
  await assert.rejects(missing.decide(responsesContext("game-94")), { code: "grantUnavailable" });
  assert.equal(missing.usage().unknownUsage, 0);
  assert.equal(missing.usage().stopped, "transportRefused");
});

test("Native Responses: an admission that runs out is visible before the next game", async () => {
  const doctor = approvedDoctor();
  doctor.admission.expires_at_unix = Math.floor(Date.now() / 1000) + 1;
  const provider = await createNativeResponsesDecider({ invoke: async () => doctor });
  assert.equal(provider.usage().stopped, undefined);
  await new Promise((resolve) => setTimeout(resolve, 1_100));
  assert.equal(provider.usage().stopped, "admissionExpired");
  assert.equal(provider.usage().attempts, 0);
});

test("Native Responses: a large public board loses the least relevant facts first and says so", async () => {
  const context = responsesContext("game-95");
  const [me, other] = context.view.players;
  const line = "A long rules text. ".repeat(8);
  const pile = (zone, n) => Array.from({ length: n }, (_, i) => ({ id: `${zone}-${i}`, name: `${zone} ${i}`, pt: "4/4", tapped: true }));
  Object.assign(me, { battlefield: pile("mine", 3), graveyard: pile("own grave", 40) });
  Object.assign(other, { battlefield: pile("theirs", 60), graveyard: pile("their grave", 200) });
  delete other.battlefield[9].tapped;
  const faces = [me.battlefield, me.graveyard, other.battlefield, other.graveyard].flat();
  context.cards.push(...faces.map(({ name }) => ({ name, types: "Creature", keywords: ["Reach"], text: line })));
  context.log = Array.from({ length: 20 }, (_, i) => ({ turn: 3, step: "main1", text: `event ${i}: theirs 7 ${"x".repeat(100)}` }));
  const shown = async (change = () => {}) => {
    let sent;
    const { provider } = await pilot([(body) => { sent = JSON.parse(body.input); return responsesReply(body); }]);
    const larger = structuredClone(context);
    change(larger);
    await provider.decide(larger);
    assert.deepEqual([sent.hand, sent.prompt, sent.view], [larger.hand, larger.prompt, larger.view]);
    assert.deepEqual(sent.cards.map(({ name, keywords }) => [name, keywords]), larger.cards.map(({ name, keywords }) => [name, keywords]));
    const without = new Set(sent.cards.filter(({ textOmitted }) => textOmitted).map(({ name }) => name.replace(/ \d+$/, "")));
    assert.ok(sent.cards.every(({ name, text, textOmitted }) => name === "OWN" || Boolean(text) !== Boolean(textOmitted)));
    assert.deepEqual(sent.log, larger.log.slice(larger.log.length - sent.log.length));
    assert.equal(sent.omitted?.includes("log") ?? false, sent.log.length < larger.log.length);
    const rules = Object.fromEntries(sent.cards.map(({ name, text }) => [name, Boolean(text)]));
    return { log: sent.log.length, omitted: sent.omitted, without: [...without].sort(), named: rules["theirs 7"], ready: rules["theirs 9"] };
  };
  assert.deepEqual(await shown(), { log: 20, omitted: undefined, without: ["their grave"], named: true, ready: true });
  const longer = (more) => (larger) => {
    larger.cards.push({ name: "mine 0", face: "mine 0 #2", types: "Creature", text: "y".repeat(more) });
    larger.hand.push({ id: "extra", name: "mine 0", face: "mine 0 #2" });
  };
  assert.deepEqual(await shown(longer(2_000)), { log: 20, omitted: undefined, without: ["own grave", "their grave"], named: true, ready: true });
  assert.deepEqual(await shown(longer(9_000)), { log: 8, omitted: ["log"], without: ["own grave", "their grave", "theirs"], named: true, ready: true });
  assert.deepEqual(await shown(longer(17_500)), { log: 0, omitted: ["log"], without: ["own grave", "their grave", "theirs"], named: false, ready: false });
  assert.deepEqual(await shown((larger) => { larger.cards = larger.cards.slice(0, 9); }), { log: 20, omitted: undefined, without: [], named: undefined, ready: undefined });

  let last;
  const turn = await pilot(Array.from({ length: 6 }, () => (body) => { last = JSON.parse(body.input); return responsesReply(body); }));
  for (let i = 0; i < 5; i++) await turn.provider.decide({ ...responsesContext("game-95"), revision: `r${i}` });
  const later = structuredClone(context);
  longer(9_000)(later);
  await turn.provider.decide(later);
  assert.deepEqual([last.recent.length, last.log.length, last.omitted], [3, 8, ["log", "recent"]]);

  const table = await pilot([]);
  table.prompt(96, { type: "chooseAction", actions: [{ ...CAST, label: "x".repeat(70 * 1024) }] });
  await eventually(() => table.seat.status().playerReleased);
  assert.equal(table.seat.status().playerReleased, "inputTooLarge");
  assert.equal(table.usage().lastError, "inputTooLarge");
  assert.equal(table.usage().attempts, 0);
  assert.deepEqual(table.wire, []);
  const answer = table.seat.answer({ prompt: "game-96", output: { type: "pass" }, waitMs: 0 });
  table.accept(4);
  assert.equal((await answer).answer.outcome, "accepted");
});

const MAMMOTH = {
  id: "mammoth", identity: { name: "Thorn Mammoth" }, types: ["Creature"], subtypes: ["Elephant"], manaCost: "{5}{G}{G}", color: "G",
  power: "6", toughness: "6", basePower: 6, baseToughness: 6, keywords: ["Trample"], summoningSick: true,
  text: "Trample\nWhenever Thorn Mammoth or another creature you control enters, Thorn Mammoth fights up to one target creature you don't control.",
};
const GARGAROTH = {
  id: "gargaroth", identity: { name: "Elder Gargaroth" }, types: ["Creature"], subtypes: ["Beast"], manaCost: "{3}{G}{G}", color: "G",
  power: "6", toughness: "6", basePower: 6, baseToughness: 6, keywords: ["Vigilance", "Reach", "Trample"],
  text: "Vigilance, reach, trample\nWhenever Elder Gargaroth attacks or blocks, choose one.",
};
const MABEL = {
  id: "mabel", identity: { name: "Mabel, Heir to Cragflame" }, supertypes: ["Legendary"], types: ["Creature"], subtypes: ["Mouse"], manaCost: "{1}{R}{W}", color: "RW",
  power: "4", toughness: "3", basePower: 3, baseToughness: 3, keywords: ["Trample"], grantedKeywords: ["Trample"], attachmentIds: ["cragflame"],
  text: "Other Mice creatures you control get +1/+1.",
};
const CRAGFLAME = {
  id: "cragflame", identity: { name: "Cragflame", isToken: true }, types: ["Artifact"], subtypes: ["Equipment"], attachedTo: "mabel",
  keywords: ["Equip:2"], keywordLabels: { "Equip:2": "Equip {2}" }, text: "Equipped creature gets +1/+1 and has trample.",
};
const inZone = (zone, ownerId, ...cards) => ({
  zone, ownerId, count: cards.length,
  cards: cards.map((card) => ({ visibility: "visible", zone, ownerId, controllerId: ownerId, ...card })),
});

// What Ada's model and Dot's tool each get for one decision on this board.
async function decisionViews(zones, input, other = {}) {
  let sent;
  const ada = await pilot([(body) => { sent = body; return responsesReply(body, { type: "pass" }); }]);
  ada.engine({ kind: "state", forPlayer: "player-0", state: { gameView: { ...VIEW, zones, ...other } } });
  ada.prompt(200, input);
  await eventually(() => sent);
  const dot = contextTable();
  dot.view([], { zones, ...other });
  dot.prompt(200, input);
  return { ada: JSON.parse(sent.input), body: sent, dot: dot.seat.snapshot(false) };
}
const faceOf = ({ cards }, name) => cards.find((card) => (card.face ?? card.name) === name);

test("combat comparisons keep the offered choices for the Ardenn block and the counterattack", async () => {
  const creature = (id, name, power, toughness, keywords = []) => ({
    id, identity: { name }, power: String(power), toughness: String(toughness), types: ["Creature"], keywords,
  });
  const a = creature("arden", "Ardenn, Intrepid Archaeologist", 16, 15);
  const own = [creature("p", "Pantlaza, Sun-Favored", 5, 5), creature("r", "Runic Armasaur", 3, 5)];
  const players = VIEW.players.map((p, i) => i ? { ...p, status: "playing" }
    : { ...p, life: 25, commanderDamage: { arden: 12, rog: 0 } });
  const block = { type: "chooseBlockers", availableBlockerIds: ["p", "r"], attackers: [
    { attackerId: "arden", minBlockers: 1, validBlockerIds: ["p", "r"], mustBeBlocked: false },
  ] };
  const zones = (enemy) => [inZone("battlefield", "player-0", ...own), inZone("battlefield", "player-2", enemy)];
  const before = await decisionViews(zones(a), block, { players, turn: 23 });
  for (const seat of [before.ada, before.dot]) {
    const { combat, attackers } = seat.prompt.input;
    assert.deepEqual(attackers, block.attackers);
    assert.deepEqual([combat.combinedBlockPower, combat.damageNeededToTrade, combat.commanderDamageTaken], [8, 15, 12]);
    assert.match(combat.comparison, /least costly/);
  }
  for (const delta of [{ toughness: "8" }, { damage: 7 }, { keywords: ["Trample"] },
    { grantedKeywords: ["First strike"] }, { keywords: ["Menace"] }, { keywords: ["Double strike"] }]) {
    const { seat, view, prompt } = contextTable();
    view([], { players, zones: zones({ ...a, ...delta }) });
    prompt(1773, block);
    assert.equal(seat.snapshot(false).prompt.input.combat, undefined);
  }
  for (const constrained of [
    { ...block, maxTotalBlockers: 1 },
    ...[{ minBlockers: 2 }, { maxBlockers: 1 }].map((delta) =>
      ({ ...block, attackers: [{ ...block.attackers[0], ...delta }] })),
  ]) {
    const { seat, view, prompt } = contextTable();
    view([], { players, zones: zones(a) });
    prompt(1773, constrained);
    assert.equal(seat.snapshot(false).prompt.input.combat, undefined);
  }
  // The actual last block required two defenders. The alternate attacks
  // below are illustrative because the archive retains no target matrix.
  const rog = { ...creature("rog", "Rograkh, Son of Rohgahh", 10, 14, ["Menace", "Trample"]), commanderTax: 4 };
  const attack = { type: "chooseAttackers",
    attackers: [{ attackerId: "p", validTargetIds: ["player-1", "player-2"], mustAttack: false }],
    attackTargets: ["player-1", "player-2"].map((id) => ({ id, kind: "player", label: id })) };
  players[0].commanderDamage.rog = 20;
  for (const life of [5, 25]) {
    players[0].life = life;
    const { ada } = await decisionViews(zones(rog), attack, { players, turn: 33 });
    const { combat, attackers } = ada.prompt.input;
    assert.deepEqual(attackers, attack.attackers);
    assert.deepEqual(combat.optionalAttackersThatTap, ["p"]);
    assert.deepEqual(combat.possibleLethalOnReturn, [{ from: "player-2", id: "rog", power: "10",
      commanderDamageTaken: 20, moreCommanderDamageToLose: 1, minimumBlockers: 2 }]);
  }
  own[0].grantedKeywords = ["Vigilance"];
  const vigilant = await decisionViews(zones(rog), attack, { players, turn: 33 });
  assert.deepEqual(vigilant.ada.prompt.input.combat.optionalAttackersThatTap, []);
  players[0].commanderDamage = { arden: 20, rog: 0 };
  const safe = await decisionViews(zones(rog), attack, { players, turn: 33 });
  assert.equal(safe.ada.prompt.input.combat, undefined);
  assert.deepEqual(safe.ada.prompt.input.attackers, attack.attackers);
});

test("decision view: a summoning sick Thorn Mammoth shows up as a possible blocker before Mabel attacks", async () => {
  const input = {
    type: "chooseAttackers",
    attackers: [{ attackerId: "mabel", validTargetIds: ["player-2"], mustAttack: false }],
    attackTargets: [{ id: "player-2", kind: "player", label: "Alex" }],
  };
  const bear = { id: "bear", identity: { name: "Bear" }, types: ["Creature"], power: "2", toughness: "2", tapped: true };
  const zones = [inZone("battlefield", "player-0", MABEL, CRAGFLAME), inZone("battlefield", "player-2", MAMMOTH, bear)];
  const legal = structuredClone(input);
  legal.possibleBlocks = [{ attackerIds: ["mabel"], possibleBlockerIds: ["mammoth"] }];
  const { prompt: known } = (await decisionViews(zones, legal)).ada;
  assert.deepEqual(known.input.possibleBlocks, legal.possibleBlocks);

  const { ada, body, dot } = await decisionViews(zones, input);
  for (const shown of [ada, dot]) {
    assert.equal(shown.prompt.input.possibleBlocks, undefined);
    assert.deepEqual(shown.prompt.input.attackTargets, [
      { ...input.attackTargets[0], untappedCreatures: [{ id: "mammoth", name: "Thorn Mammoth", pt: "6/6", keywords: ["Trample"] }] },
    ]);
    assert.deepEqual(shown.prompt.input.attackers, input.attackers);
    const [me, , alex] = shown.view.players;
    assert.deepEqual(alex.battlefield[0], {
      id: "mammoth", name: "Thorn Mammoth", pt: "6/6",
      summoningSick: "no attack or {T} ability yet, blocking is not affected",
    });
    assert.deepEqual(me.battlefield, [
      { id: "mabel", name: "Mabel, Heir to Cragflame", pt: "4/3", basePt: "3/3", attachmentIds: ["cragflame"], grantedKeywords: ["Trample"] },
      { id: "cragflame", name: "Cragflame", attachedTo: "mabel", token: true },
    ]);
    assert.deepEqual(faceOf(shown, "Mabel, Heir to Cragflame").keywords, []);
    assert.deepEqual(faceOf(shown, "Cragflame").keywords, ["Equip {2}"]);
    assert.equal(faceOf(shown, "Thorn Mammoth").text, MAMMOTH.text);
  }
  // The native helper accepts only this text; its own test pins the same value.
  assert.equal(createHash("sha256").update(body.instructions).digest("hex"), "05ce8a0d94323cb6eb97f2ec4de05565a838982540d5f46b773554ab2b57e74b");
});

test("decision view: both sides of the table read the same rules text and keywords of Elder Gargaroth", async () => {
  const input = { type: "chooseAction", actions: [CAST] };
  for (const owner of ["player-0", "player-2"]) {
    const { ada, dot } = await decisionViews([inZone("battlefield", owner, GARGAROTH)], input);
    for (const shown of [ada, dot])
      assert.deepEqual(faceOf(shown, "Elder Gargaroth"), {
        name: "Elder Gargaroth", cost: "{3}{G}{G}", types: "Creature - Beast",
        keywords: ["Vigilance", "Reach", "Trample"], text: GARGAROTH.text,
      });
  }
});

test("decision view: a permanent whose abilities an effect changed shows what it can do now", async () => {
  const input = { type: "chooseAction", actions: [CAST] };
  const silenced = { ...GARGAROTH, id: "silenced", keywords: [], abilityText: "" };
  const { ada, dot } = await decisionViews([inZone("battlefield", "player-2", GARGAROTH, silenced)], input);
  for (const shown of [ada, dot]) {
    assert.equal(faceOf(shown, "Elder Gargaroth").text, GARGAROTH.text);
    const [normal, changed] = shown.view.players[2].battlefield;
    assert.deepEqual([normal.face, changed.face], [undefined, "Elder Gargaroth #2"]);
    const { text, printedText, keywords } = faceOf(shown, "Elder Gargaroth #2");
    assert.deepEqual([text, printedText, keywords], ["no abilities", GARGAROTH.text, []]);
  }
});

test("decision view: a spell without a useful effect stays on offer, the facts against it are visible", async () => {
  const ripples = { id: "ripples", identity: { name: "Ripples of Potential" }, types: ["Instant"], manaCost: "{1}{U}", color: "U", text: "Proliferate, then choose any number of permanents you control." };
  const tidebinder = { id: "tidebinder", identity: { name: "Tishana's Tidebinder" }, types: ["Creature"], manaCost: "{2}{U}", color: "U", power: "3", toughness: "2", keywords: ["Flash"], text: "Flash\nWhen Tishana's Tidebinder enters, counter up to one target activated or triggered ability." };
  const actions = ["ripples", "tidebinder"].map((cardId) => ({ ...CAST, id: `cast-${cardId}`, cardId }));
  const counters = { P1P1: 2 };
  for (const marked of [false, true]) {
    const zones = [inZone("hand", "player-0", ripples, tidebinder), inZone("battlefield", "player-0", { ...GARGAROTH, ...(marked ? { counters } : {}) })];
    const { ada, body, dot } = await decisionViews(zones, { type: "chooseAction", actions });
    for (const shown of [ada, dot]) {
      assert.deepEqual(shown.view.stack, []);
      assert.deepEqual(shown.view.players[0].battlefield[0].counters, marked ? counters : undefined);
      assert.deepEqual(shown.prompt.input.actions, actions);
      assert.match(faceOf(shown, "Ripples of Potential").text, /^Proliferate/);
      assert.match(faceOf(shown, "Tishana's Tidebinder").text, /counter up to one target/);
    }
    const [act] = body.text.format.schema.properties.answer.anyOf;
    assert.deepEqual(act.properties.actionId.enum, ["cast-ripples", "cast-tidebinder"]);
  }
});

test("decision view: copies, transformed and changed cards of one name keep apart, equal ones share an entry", () => {
  const { seat, view } = contextTable();
  const token = (id, more = {}) => ({ id, identity: { name: "Mouse", isToken: true }, types: ["Creature"], power: "1", toughness: "1", ...more });
  const flying = { keywords: ["Flying"] };
  const cards = [token("t1"), token("t2"), token("t3", { tapped: true }), token("t4", { ...flying, isCopy: true }), token("t5", { grantedKeywords: ["Flying"], ...flying })];
  view([], { zones: [inZone("battlefield", "player-2", ...cards)] });
  const board = () => seat.snapshot(false).view.players[2].battlefield;
  const mouse = { name: "Mouse", pt: "1/1" };
  assert.deepEqual(board(), [
    { ids: ["t1", "t2"], ...mouse, token: true },
    { id: "t3", ...mouse, tapped: true, token: true },
    { id: "t4", name: "Mouse", face: "Mouse #2", pt: "1/1", isCopy: true, token: true },
    { id: "t5", ...mouse, grantedKeywords: ["Flying"], token: true },
  ]);
  const { cards: faces } = seat.snapshot(false);
  assert.deepEqual(faces, [
    { name: "Mouse", types: "Creature", keywords: [] },
    { name: "Mouse", face: "Mouse #2", types: "Creature", keywords: ["Flying"] },
  ]);
  view([], { zones: [inZone("battlefield", "player-2", cards[3], { ...MABEL, isTransformed: true })] });
  assert.equal(board()[0].face, "Mouse #2", "a label never changes its meaning within a game");
  assert.equal(board()[1].isTransformed, true);
});

test("decision view: the creatures before an attack keep their face, and a mutated pile counts once", () => {
  const { seat, view, prompt } = contextTable();
  const mouse = (id, more = {}) => ({ id, identity: { name: "Mouse" }, types: ["Creature"], power: "1", toughness: "1", ...more });
  const still = { grantedKeywords: ["CARDNAME can't block.", "ETBReplacement:Copy"], keywords: ["CARDNAME can't block.", "ETBReplacement:Copy"], keywordLabels: { "CARDNAME can't block.": "", "ETBReplacement:Copy": "" } };
  const pile = [mouse("top", { tapped: true, mergedCardIds: ["below"] }), mouse("below", { power: "6" })];
  view([], { zones: [inZone("battlefield", "player-2", mouse("plain"), mouse("deadly", { text: "Whenever Mouse blocks, destroy the attacker." }), mouse("still", still), ...pile)] });
  prompt(202, { type: "chooseAttackers", attackers: [], attackTargets: [{ id: "player-2", kind: "player", label: "Alex" }] });
  assert.deepEqual(seat.snapshot(false).prompt.input.attackTargets[0].untappedCreatures, [
    { id: "plain", name: "Mouse", pt: "1/1" },
    { id: "deadly", name: "Mouse", face: "Mouse #2", pt: "1/1" },
    { id: "still", name: "Mouse", pt: "1/1", keywords: ["Mouse can't block."] },
  ]);
});

test("decision view: a longer known name stays whole beside a concealed shorter one", () => {
  const { seat, view, prompt } = contextTable();
  const murder = { id: "facedown", identity: { name: "Murder" }, isFaceDown: true, types: ["Creature"] };
  const crows = { id: "crows", identity: { name: "Murder of Crows" }, types: ["Creature"], visibility: "visible", zone: "hand" };
  view([], { zones: [inZone("battlefield", "player-2", murder), inZone("hand", "player-0", crows)] });
  prompt(203, { type: "chooseAction", actions: [{ ...CAST, cardId: "crows", label: "Cast Murder of Crows, not Murder" }] });
  const { prompt: shown, cards } = seat.context(SCOPE, false);
  assert.equal(shown.names.crows, "Murder of Crows");
  assert.equal(shown.input.actions[0].label, "Cast Murder of Crows, not a hidden card");
  assert.deepEqual(cards.map(({ name }) => name), ["Murder of Crows"]);
});

test("decision view: an automatic acknowledgement keeps the rules text of the revealed cards", () => {
  const { seat, prompt } = contextTable("auto");
  prompt(204, { type: "revealCards", cards: [{ ...GARGAROTH, visibility: "visible" }] });
  const [answer] = seat.snapshot(false).auto.answers;
  assert.equal(answer.input.cards[0].name, "Elder Gargaroth");
  assert.equal(faceOf(answer, "Elder Gargaroth").text, GARGAROTH.text);
});

test("decision view: a revealed hand card is known only as long as Forge shows it, and only outside the board", () => {
  const { seat, view } = contextTable();
  const bolt = { id: "bolt", identity: { name: "Known Bolt" }, types: ["Instant"], text: "Deal 3 damage." };
  const show = (visibility) => {
    view([], { zones: [inZone("hand", "player-2", { ...bolt, visibility }, { id: "other", identity: { name: "Unseen" }, visibility: "hidden" })] });
    return seat.context(SCOPE, false);
  };
  const seen = show("visible");
  assert.deepEqual(seen.known, [{ zone: "hand", id: "bolt", name: "Known Bolt", ownerId: "player-2" }]);
  assert.equal(faceOf(seen, "Known Bolt").text, "Deal 3 damage.");
  assert.deepEqual([seen.view.players[2].hand, seen.view.players[2].handCount], [undefined, 2]);
  assert.doesNotMatch(JSON.stringify(seen), /Unseen/);
  assert.doesNotMatch(JSON.stringify(show("hidden")), /Known Bolt|Deal 3 damage|"known"/);
});

test("decision view: the revision follows the state, and a resync after a lost line repeats the whole view", () => {
  const { seat, view, prompt } = contextTable();
  const zones = [inZone("battlefield", "player-2", MAMMOTH)];
  view([], { zones });
  prompt(201, { type: "chooseAction", actions: [CAST] });
  const before = seat.context(SCOPE, false);
  view([], { zones });
  assert.deepEqual(seat.context(SCOPE, false), before, "the same state again is no new revision");
  view([], { zones: [inZone("battlefield", "player-2", { ...MAMMOTH, tapped: true })] });
  const after = seat.context(SCOPE, false);
  assert.notEqual(after.revision, before.revision);
  assert.equal(after.view.players[2].battlefield[0].tapped, true);
  assert.deepEqual(after.cards, before.cards);
});

const single = (entries = []) =>
  Object.fromEntries(entries.flatMap(({ id, ids = [id], ...state }) => ids.map((one) => [one, state])));

/** The view as a reader rebuilds it from an earlier one: every zone card by card. */
function byCard(view) {
  const players = view.players.map((player) =>
    Object.fromEntries(
      Object.entries(player)
        .map(([key, value]) => [key, Array.isArray(value) && value.every((entry) => entry.id || entry.ids) ? single(value) : value])
        .filter(([, value]) => typeof value !== "object" || Object.keys(value).length),
    ),
  );
  return { ...view, players };
}

function apply(before, changes) {
  const merge = (old, { ended = [], players, ...fields }) => {
    const result = { ...old };
    for (const key of ended) delete result[key];
    for (const [key, value] of Object.entries(fields)) {
      if (!value?.changed && !value?.removed) result[key] = key === "graveyard" ? single(value) : value;
      else {
        result[key] = { ...old[key], ...single(value.changed) };
        for (const id of value.removed ?? []) delete result[key][id];
        if (!Object.keys(result[key]).length) delete result[key];
      }
    }
    return result;
  };
  const known = byCard(before);
  const players = known.players.map((player) =>
    merge(player, changes.players?.find(({ id }) => id === player.id) ?? {}),
  );
  return { ...merge(known, changes), players };
}

test("changes since a revision rebuild the whole view, and an unknown revision gets the whole view", () => {
  const { seat, view, prompt } = contextTable();
  const lands = [1, 2, 3].map((n) => ({ id: `forest-${n}`, identity: { name: "Forest" }, visibility: "visible", types: ["Land"], text: "{T}: Add {G}." }));
  const board = (mine, theirs, extra) =>
    view([], { zones: [inZone("battlefield", "player-0", ...mine), inZone("battlefield", "player-2", ...theirs)], ...extra });
  board(lands, [MAMMOTH], { monarchId: "player-0" });
  prompt(201, { type: "chooseAction", actions: [CAST] });
  const first = seat.snapshot(false);
  assert.deepEqual([first.changes, first.since], [undefined, undefined]);

  assert.deepEqual(seat.snapshot(false, true, first.revision).changes, {});
  board([lands[0], { ...lands[1], tapped: true }, lands[2]], [GARGAROTH], { turn: 4 });
  const next = seat.snapshot(false, true, first.revision);
  assert.deepEqual([next.view, next.since], [undefined, first.revision]);
  assert.deepEqual(next.cards.map(({ name }) => name), ["Elder Gargaroth"], "only the new face");
  assert.equal(next.changes.turn, 4);
  assert.deepEqual(next.changes.ended, ["monarchId"]);
  assert.deepEqual(next.changes.players[0].battlefield, { changed: [{ id: "forest-2", name: "Forest", tapped: true }] });
  assert.deepEqual(next.changes.players.at(-1).battlefield.removed, [MAMMOTH.id]);
  assert.equal(next.prompt.id, first.prompt.id, "the open decision is always complete");
  assert.deepEqual(apply(first.view, next.changes), byCard(seat.snapshot(false).view));

  board([], []);
  const last = seat.snapshot(false, true, next.revision);
  assert.deepEqual(last.cards, []);
  assert.deepEqual(last.changes.players[0].battlefield.removed.sort(), lands.map(({ id }) => id));
  assert.ok(seat.snapshot(false, true, "gone-1").view);
});

test("changes keep the order of a graveyard", () => {
  const { seat, view } = contextTable();
  const [a, b, c] = ["Bolt", "Shock", "Opt"].map((name) => ({ id: name, identity: { name }, visibility: "visible", types: ["Instant"], text: name }));
  const graveyard = (...cards) => {
    const { revision } = seat.game.view ? seat.snapshot(false) : {};
    view([], { zones: [inZone("graveyard", "player-2", ...cards)] });
    return seat.snapshot(false, true, revision).changes?.players?.at(-1).graveyard;
  };
  graveyard(a, b);
  assert.deepEqual(graveyard(b, c), { changed: [{ id: "Opt", name: "Opt" }], removed: ["Bolt"] });
  assert.deepEqual(graveyard(c, b).map(({ id }) => id), ["Opt", "Shock"]);
  assert.deepEqual(graveyard(a, c, b).map(({ id }) => id), ["Bolt", "Opt", "Shock"]);
});

test("a face which only another reply with the same revision had is sent again", () => {
  const { seat, view, prompt } = contextTable();
  view([], { zones: [inZone("battlefield", "player-2", MAMMOTH)] });
  const { revision } = seat.snapshot(false);
  prompt(201, { type: "revealCards", cards: [{ ...GARGAROTH, visibility: "visible" }] });
  assert.equal(seat.snapshot(false).revision, revision);
  const reply = seat.snapshot(false, true, revision);
  assert.deepEqual(reply.cards.map(({ name }) => name), ["Elder Gargaroth"]);
});

test("after a reconnect the reply has the whole view, whatever revision was given", () => {
  const { seat, view } = contextTable();
  view([], { zones: [inZone("battlefield", "player-2", MAMMOTH)] });
  const { revision } = seat.snapshot(false);
  seat.receive({ type: "GameStarted", game_id: seat.game.id, room_id: seat.game.roomId, player_order: VIEW.players.map(({ name }) => name) });
  const reply = seat.snapshot(false, true, revision);
  assert.deepEqual([reply.changes, reply.revision], [undefined, revision]);
  assert.equal(faceOf(reply, "Thorn Mammoth").text, MAMMOTH.text);
});

test("managed session logs aggregate waits for confirmed Responses decisions of this game only", () => {
  const { seat, view } = contextTable();
  seat.managed = () => "fixture";
  seat.identity.binding = { game: seat.game.id, slot: seat.game.slot };
  let result;
  seat.log = (line) => {
    if (line.startsWith("game over: ")) result = JSON.parse(line.slice("game over: ".length));
  };
  const row = { mode: "responses", game: "game", received: 100, sent: 1400, accepted: 1450,
    modelStart: 120, modelEnd: 1320, prompt: "private-fixture" };
  seat.samples.push({ ...row, received: 0, failed: true, sent: undefined, accepted: undefined },
    row, { ...row, sent: 11200, accepted: 11300, modelEnd: 11120 },
    { ...row, game: "earlier" }, { ...row, retracted: true }, { ...row, mode: "auto" },
    { ...row, accepted: undefined }, { ...row, mode: "operator" });
  view([], { gameOver: true, winnerId: "player-2" });
  assert.deepEqual(result.timings.sendMs, { n: 2, median: 6200, p95: 11100, max: 11100, over10s: 1 });
  assert.equal(result.timings.modelMs.median, 6100);
  assert.deepEqual(result.timings.responsesEndToEndMs,
    { n: 2, median: 6325, p95: 11200, max: 11200, over10s: 1 });
  assert.equal(result.timings["responses+quiet"].max, 11200);
  assert.ok(!JSON.stringify(result).includes("private-fixture"));
});

test("a finished game leaves its result and the model usage in the log", () => {
  const lines = [];
  const { seat, view } = contextTable();
  seat.log = (line) => lines.push(line);
  seat.player = { update: () => {}, usage: () => ({ attempts: 45, inputTokens: 92198 }) };
  view([], { gameOver: true, winnerId: "player-2" });
  const [line] = lines.filter((entry) => entry.startsWith("game over: "));
  const result = JSON.parse(line.slice("game over: ".length));
  assert.deepEqual([result.game, result.winner, result.over, result.turn, result.modelUsage.attempts], ["game", "Alex", "finished", 3, 45]);
  assert.deepEqual(result.players[1], { name: "Bot", status: "lost" });
});

test("decision view: mana, land drops and unusual player states are shown, usual ones cost nothing", () => {
  const { seat, view } = contextTable();
  const [me, ...others] = VIEW.players;
  const usual = { landsPlayedThisTurn: 0, maxLandPlaysPerTurn: 1, maxHandSize: 7, manaPool: { green: 0 }, ringLevel: 0 };
  view([], { players: [
    { ...me, ...usual, life: 31, manaPool: { green: 3 }, landsPlayedThisTurn: 1, unlimitedHandSize: true, playerKeywords: ["Hexproof"], controlledBy: "player-2", teamNumber: 0 },
    ...others.map((player) => ({ ...player, ...usual, life: 40 })),
  ] });
  const [own, , alex] = seat.snapshot(false).view.players;
  assert.deepEqual(own, { id: "player-0", name: "Dot", status: "playing", life: 31, landsPlayed: "1/1", maxHandSize: "none",
    keywords: ["Hexproof"], manaPool: { green: 3 }, teamNumber: 0, controlledBy: "player-2", you: true });
  assert.deepEqual(alex, { id: "player-2", name: "Alex", status: "playing", life: 40, landsPlayed: "0/1" });
});

test("decision view: the present cost, the open mana and what will happen to a permanent are shown", async () => {
  const warchief = {
    id: "warchief", identity: { name: "Workshop Warchief" }, types: ["Creature"], power: "5", toughness: "3",
    pendingEffects: ["Sacrifice Workshop Warchief (1) at the beginning of the next end step."],
  };
  const tap = (id, cardId, colors, cost = "{T}") => ({
    type: "activateAbility", isManaAbility: true, id, cardId, cost, description: "Add mana",
    producedMana: colors.map((color) => ({ color, amount: 1 })),
  });
  const input = { type: "chooseAction", actions: [
    { type: "cast", id: "hakbal", cardId: "hakbal", mode: { type: "normal" }, label: "Cast Hakbal", cost: "{1}{G}{U}" },
    tap("forest", "forest", ["G"]), tap("pool-g", "pool", ["G"]), tap("pool-u", "pool", ["U"]),
    tap("ring", "ring", ["C", "C"]), tap("treasure", "treasure", ["R"], "{T}, Sacrifice Treasure"),
    { ...tap("grove", "grove", []), producedMana: undefined },
  ] };
  const { ada, dot } = await decisionViews([inZone("battlefield", "player-2", warchief)], input);
  for (const { prompt, view } of [ada, dot]) {
    assert.equal(prompt.input.actions.find(({ id }) => id === "hakbal").cost, "{1}{G}{U}");
    assert.deepEqual(prompt.input.openMana, { total: 5, atLeast: true, G: 2, U: 1, C: 1 });
    assert.deepEqual(view.players.find(({ id }) => id === "player-2").battlefield[0].pendingEffects,
      ["Sacrifice Workshop Warchief at the beginning of the next end step."]);
  }
});

test("decision view: a large four player board fits into one request without losing a card in play", async () => {
  const players = ["player-0", "player-1", "player-2", "player-3"].map((id) => ({ id, name: id, status: "playing", life: 40 }));
  const types = [["Land"], ["Creature"], ["Enchantment"]];
  const permanent = (owner, i) => ({
    id: `engine-card-${owner}${i}`, identity: { name: `Permanent ${owner}-${i}` }, types: types[i % 3], manaCost: "{2}{G}",
    ...(i % 3 === 1 ? { power: "4", toughness: "5", keywords: ["Trample"], counters: { P1P1: i } } : {}),
    text: `Whenever Permanent ${owner}-${i} does something, ${"something else happens. ".repeat(9)}`,
  });
  const saproling = (owner, i) => ({ id: `token-${owner}-${i}`, identity: { name: "Saproling", isToken: true }, types: ["Creature"], power: "1", toughness: "1" });
  const zones = players.map(({ id }, owner) => inZone("battlefield", id,
    ...Array.from({ length: 45 }, (_, i) => permanent(owner, i)), ...Array.from({ length: 60 }, (_, i) => saproling(owner, i))));
  const { ada, body, dot } = await decisionViews(zones, { type: "chooseAction", actions: [CAST] }, { players });
  assert.ok(Buffer.byteLength(body.input) <= 64 * 1024 && JSON.stringify(body).length < 128 * 1024);
  for (const shown of [ada, dot])
    for (const [seat, zone] of zones.entries()) {
      const ids = shown.view.players[seat].battlefield.flatMap(({ id, ids: all }) => all ?? id);
      assert.deepEqual(ids, zone.cards.map(({ id }) => id));
    }
  assert.deepEqual(ada.view, dot.view);
  const shortened = ada.cards.filter(({ textOmitted }) => textOmitted);
  assert.ok(shortened.length > 0 && shortened.every(({ name, text }) => !name.startsWith("Permanent 0-") && text === undefined));
  assert.ok(ada.cards.every(({ name, text, textOmitted }) => name === "Saproling" || text || textOmitted));
  assert.ok(dot.cards.every(({ name, text }) => name === "Saproling" || text));

  const attack = { type: "chooseAttackers", attackers: [{ attackerId: "a1", validTargetIds: ["player-2"], mustAttack: false }], attackTargets: players.slice(1).map(({ id }) => ({ id, kind: "player", label: id })) };
  const before = await decisionViews(zones, attack, { players });
  assert.ok(Buffer.byteLength(before.body.input) <= 64 * 1024);
  assert.equal(before.ada.prompt.input.attackTargets[2].untappedCreatures.length, 16);
});

test("Native Responses: hidden hand and library cards never reach the model, legal ones stay", async () => {
  let sent;
  const table = await pilot([(body) => { sent = body.input; return responsesReply(body); }]);
  const card = (id, name, visibility = "visible", more = {}) => ({ id, identity: { name }, visibility, types: ["Creature"], ...more });
  const zone = (ownerId, name, ...cards) => ({ ownerId, zone: name, count: cards.length, cards });
  const target = (id, oracle) => ({ kind: "card", id, intent: "discard", oracle });
  const source = card("duress", "Duress", "visible", { zone: "stack", text: "Target opponent reveals their hand." });
  const spell = (id, text, ...targets) => ({ id, controllerId: "player-2", sourceId: "duress", sourceCard: source, identity: { name: "Duress" }, text, targets });
  table.engine({ kind: "state", forPlayer: "player-0", state: { gameView: { ...VIEW,
    zones: [
      zone("player-0", "hand", card("own-1", "Own Dragon", "visible", { text: "Search for a HIDDEN DRAGON or Forest." })),
      zone("player-0", "library", card("lib-1", "Secret Topdeck", "hidden"), card("lib-2", "Legal Tutor Target", "hidden")),
      zone("player-1", "hand", card("hid-1", "HIDDEN DRAGON", "hidden"), card("hid-2", "Bear", "hidden")),
      zone("player-1", "library", card("lib-3", "Sealed Fate // Broken Vow", "hidden")),
      zone("player-2", "battlefield", card("bear", "Bear"), card("morph", "Masked Horror", "visible", { isFaceDown: true, controllerId: "player-2" })),
    ],
    stack: [
      spell("s1", "Discard HIDDEN DRAGON.", target("hid-1", "Discard HIDDEN DRAGON.")),
      spell("s2", "Player reveals HIDDEN DRAGON, then Broken Vow.", target("lib-3", "Sealed Fate")),
      spell("s3", "Destroy Bear, not Masked Horror.", target("bear", "Destroy Bear.")),
    ],
  } } });
  table.engine({ kind: "prompt", forPlayer: "player-0", prompt: { promptId: 97, decidingPlayerId: "player-0",
    sourceAbilityText: "Choose for HIDDEN DRAGON or Secret Topdeck.",
    input: {
      type: "chooseAction",
      presentation: { title: "Answer HIDDEN DRAGON", targets: [target("hid-1", "HIDDEN DRAGON")] },
      cards: [card("lib-2", "Legal Tutor Target")],
      actions: [{ ...CAST, cardId: "hid-1", label: "Copy HIDDEN DRAGON" }, { ...CAST, id: "tutor", cardId: "lib-2", label: "Take Legal Tutor Target" }],
    } } });
  await eventually(() => sent);
  const { cards, hand, known, view, prompt } = JSON.parse(sent);
  const outside = JSON.stringify({ known, view, prompt });
  assert.doesNotMatch(outside, /HIDDEN DRAGON|Secret Topdeck|Sealed Fate|Broken Vow|Masked Horror/);
  const { text } = cards.find(({ name }) => name === hand[0].name);
  assert.equal(text, "Search for a HIDDEN DRAGON or Forest.", "a card this seat may read stays as printed");
  assert.doesNotMatch(JSON.stringify(cards.filter(({ name }) => name !== hand[0].name)), /HIDDEN DRAGON|Secret Topdeck|Sealed Fate|Broken Vow|Masked Horror/);
  assert.deepEqual(view.stack[0].targets, [{ kind: "card", id: "hid-1", intent: "discard" }]);
  assert.deepEqual(view.stack[2].targets, [target("bear", "Destroy Bear.")]);
  assert.equal(view.stack[2].text, "Destroy Bear, not a hidden card.");
  assert.equal(prompt.input.actions.length, 2);
  assert.equal(prompt.input.actions[0].cardId, "hid-1");
  assert.equal(prompt.input.actions[1].label, "Take Legal Tutor Target");
  assert.equal(prompt.names["lib-2"], "Legal Tutor Target");
  assert.equal(prompt.names["hid-1"], undefined);
  await eventually(() => answered(table.wire).length === 1);
});

test("the documented flat seat release starts Ada's Responses seat", async (t) => {
  const { home } = nativeFixture(t);
  const root = new URL("../../../../", import.meta.url).pathname;
  const manual = readFileSync(join(root, "docs/manabrew/SEAT_CLIENT.md"), "utf8");
  const [, steps] = /```sh\n(# Run from the repository root, pinned[^`]*)```/.exec(manual);
  const stage = join(home, "stage");
  mkdirSync(stage);
  const build = spawn("bash", ["-c", steps.replace("$(mktemp -d)", JSON.stringify(stage))], {
    cwd: root, stdio: ["ignore", "ignore", "pipe"],
    env: { ...process.env, PATH: `${dirname(process.execPath)}:${process.env.PATH}` },
  });
  let errors = "";
  build.stderr.on("data", (chunk) => (errors += chunk));
  assert.deepEqual(await once(build, "close"), [0, null], errors);
  const state = join(home, "state");
  const child = spawn(process.execPath, [join(stage, "seat-client.mjs"), "--state", state, "serve", "--name", "Ada",
    "--player", "responses", "--relay", "ws://127.0.0.1:9", "--decks", join(home, "decks.json")],
    { env: { ...process.env, HOME: home }, stdio: ["ignore", "ignore", "ignore"] });
  const closed = once(child, "close");
  t.after(async () => { child.kill("SIGKILL"); await closed; });
  let status;
  for (let i = 0; i < 200 && !status; i++) {
    await new Promise((resolve) => setTimeout(resolve, 10));
    status = await request(join(state, "seat.sock"), { command: "status" }).catch(() => undefined);
  }
  assert.equal(status?.result.player, "API (responses)");
  assert.equal(status.result.modelUsage.maxRequests, 8);
});

test("multi-attacker combat overview provides shared visible sums without predicting damage", async () => {
  const creature = (id, power, keywords = []) => ({ id, identity: { name: id },
    power: String(power), toughness: "10", types: ["Creature"], keywords });
  const a = creature("a", 19, ["Trample"]);
  const b = creature("b", 18, ["Double strike"]);
  const c = creature("c", 14);
  const own = creature("blocker", 2);
  const block = { type: "chooseBlockers", availableBlockerIds: ["blocker"], attackers: [
    { attackerId: "a", minBlockers: 1, validBlockerIds: ["blocker"] },
    { attackerId: "b", minBlockers: 2, validBlockerIds: ["blocker"] },
    { attackerId: "c", minBlockers: 1, validBlockerIds: [] },
  ] };
  const zones = [inZone("battlefield", "player-0", own), inZone("battlefield", "player-2", a, b, c)];
  const result = await decisionViews(zones, block, { turn: 8 });
  for (const seat of [result.ada, result.dot]) {
    const { combat, attackers } = seat.prompt.input;
    assert.deepEqual(attackers, block.attackers);
    assert.equal(combat.blockingOverview.totalCurrentPower, 51);
    assert.equal(combat.blockingOverview.currentPowerWithoutLegalBlock, 32);
    assert.deepEqual(combat.blockingOverview.noLegalBlockAtCurrentMinimum, ["b", "c"]);
    assert.equal(combat.blockingOverview.availableBlockerCount, 1);
    assert.match(combat.blockingOverview.qualification, /not predicted damage/);
  }
  const unknown = await decisionViews([zones[0], inZone("battlefield", "player-2", a, b)], block, { turn: 8 });
  assert.equal(unknown.ada.prompt.input.combat.blockingOverview.totalCurrentPower, null);
  assert.equal(unknown.ada.prompt.input.combat.blockingOverview.currentPowerWithoutLegalBlock, null);
});

test("attack overview keeps target options separate and does not promise legal joint damage", async () => {
  const creature = (id, power) => ({ id, identity: { name: id },
    power: String(power), toughness: "10", types: ["Creature"], keywords: [] });
  const a = creature("a", 19);
  const b = creature("b", 18);
  const attack = { type: "chooseAttackers", attackers: [
    { attackerId: "a", validTargetIds: ["player-1", "player-2"], mustAttack: false },
    { attackerId: "b", validTargetIds: ["player-2"], mustAttack: true },
  ], attackTargets: ["player-1", "player-2"].map((id) => ({ id, kind: "player", label: id })) };
  const zones = [inZone("battlefield", "player-0", a, b)];
  const result = await decisionViews(zones, attack, { turn: 8 });
  for (const seat of [result.ada, result.dot]) {
    const { combat, attackers } = seat.prompt.input;
    assert.deepEqual(attackers, attack.attackers);
    assert.deepEqual(combat.attackOverview.targets.map((t) => t.totalCurrentPower), [19, 37]);
    assert.deepEqual(combat.attackOverview.targets.map((t) => t.mustAttackIds), [[], ["b"]]);
    assert.match(combat.attackOverview.qualification, /not predicted damage or a jointly legal attack/);
  }
});
