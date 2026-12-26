import assert from "node:assert/strict";
import { test } from "node:test";
import { Seat, passTo, promptAction, relayKey } from "./seat-client.mjs";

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
  const saved = [];
  const seat = new Seat({
    name: "Dot",
    relay: "ws://127.0.0.1:1",
    identity: { name: "Dot", device: "device", roomId: null, mode },
    saveIdentity: (identity) => saved.push({ ...identity }),
    log: () => {},
  });
  seat.ws = { readyState: WebSocket.OPEN, send: (text) => sent.push(JSON.parse(text).state) };
  seat.phase = "online";
  seat.receive({ type: "GameStarted", game_id: "game", room_id: "room", player_order: ["Dot"] });
  const engine = (message) => seat.receive({ type: "StateUpdate", state: message });
  engine({ kind: "state", forPlayer: "player-0", state: { gameView: VIEW } });
  return {
    seat,
    sent,
    saved,
    engine,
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

test("does not repeat an automatic answer without effect", () => {
  const { seat, sent, prompt } = table("auto");
  const forced = { type: "chooseNumber", min: 2, max: 2 };
  prompt(1, forced);
  prompt(2, forced);
  assert.equal(sent.length, 1);
  assert.ok(seat.snapshot(true).prompt);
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

test("accepts every remaining card when fewer are left than required", () => {
  const prompt = { input: { type: "chooseCards", cards: [{ id: "a" }], min: 2, max: 2 } };
  assert.ok(promptAction(prompt, { type: "chooseCardsDecision", chosenCardIds: ["a"] }));
});

test("only the player who runs the table seats server bots, one per deck", async () => {
  const { seat, sent } = table();
  const person = (username, connected) => ({ username, connected, is_bot: false });
  const bot = (username) => ({ username, is_bot: true, ready: true, selected_deck_name: "Elves" });
  const lobby = (players, format = "Commander") =>
    seat.receive({
      type: "RoomUpdate",
      room: { room_id: "room", status: "Lobby", format, max_players: 4, players },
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
  assert.ok(seat.attendedUntil > Date.now() + 50_000);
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
