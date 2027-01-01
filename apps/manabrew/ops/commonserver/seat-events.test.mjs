import assert from "node:assert/strict";
import { execFile, fork, spawn } from "node:child_process";
import { createHmac } from "node:crypto";
import { once } from "node:events";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createServer as createHttpServer, request as httpRequest } from "node:http";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { Seat, request } from "./seat-client.mjs";
import { SeatEvents, isPublic } from "./seat-events.mjs";
import { SeatVoice } from "./seat-voice.mjs";
import { SeatVoiceBrowser } from "./seat-voice-browser.mjs";

const KEY = Buffer.alloc(32, 7);
const SECRET = `whsec_${KEY.toString("base64")}`;
const URL_A = "https://callback.example/a";

async function rig(t, { status = () => 200, rescueAfter } = {}) {
  const directory = mkdtempSync(join(tmpdir(), "seat-events-"));
  const socket = join(directory, "seat.sock");
  const store = join(directory, "events.json");
  const requests = [];
  const blocked = [];
  const seat = createServer({ allowHalfOpen: true }, (connection) => {
    connection.on("error", () => {});
    connection.on("end", () => connection.end());
    connection.on("data", (chunk) => {
      const payload = JSON.parse(chunk);
      requests.push(payload);
      const reply = (result) => connection.end(`${JSON.stringify({ ok: true, result })}\n`);
      if (payload.command === "unattended") blocked.push({ ...payload, reply });
      else reply({ echoed: payload });
    });
  });
  await new Promise((done) => seat.listen(socket, done));
  const posts = [];
  const post = async (url, headers, body) => {
    const payload = JSON.parse(body);
    posts.push({ url, headers, body, payload });
    if (payload.type === "verification")
      return { status: 200, text: JSON.stringify({ challenge: payload.challenge }) };
    return { status: status(posts.length), text: "" };
  };
  const timing = { retryDelays: [1, 1], rescueAfter };
  const open = () => new SeatEvents({ socket, store, log: () => {}, post, ...timing });
  const running = [];
  t.after(async () => {
    for (const events of running) events.stop();
    await new Promise((done) => seat.close(done));
    rmSync(directory, { recursive: true });
  });
  return {
    open,
    start(events = open()) {
      running.push(events);
      void events.run();
      return events;
    },
    posts,
    requests,
    blocked,
    directory,
    store,
    deliveries: () => posts.filter(({ payload }) => payload.type !== "verification"),
  };
}

async function eventually(check) {
  for (let turn = 0; turn < 400; turn++) {
    const value = await check();
    if (value) return value;
    await new Promise((done) => setTimeout(done, 5));
  }
  assert.fail("Nothing happened");
}

const call = (events, method, params) =>
  events.respond({ jsonrpc: "2.0", id: 1, method, params }, new AbortController().signal);
const subscribe = (events, url = URL_A, extra = {}) =>
  call(events, "events/subscribe", {
    name: "decision.needed",
    arguments: {},
    delivery: { mode: "webhook", url, secret: SECRET },
    cursor: null,
    ...extra,
  });
const decision = (prompt) => ({ game: "game", seat: "player-0", prompt });

test("delivers one signed event per decision", async (t) => {
  const table = await rig(t);
  const events = table.start();
  const { result } = await subscribe(events);
  assert.equal(result.truncated, false);
  assert.equal(statSync(table.store).mode & 0o777, 0o600);

  (await eventually(() => table.blocked.shift())).reply(decision("game-1"));
  const next = await eventually(() => table.blocked.shift());
  assert.equal(next.after, "game-1");
  const [{ headers, body, payload }] = table.deliveries();
  assert.equal(table.deliveries().length, 1);
  assert.deepEqual(payload.data, decision("game-1"));
  assert.equal(payload.eventId, "manabrew-game-player-0-game-1");
  assert.equal(headers["webhook-id"], payload.eventId);
  assert.equal(headers["x-mcp-subscription-id"], result.id);
  const signature = createHmac("sha256", KEY)
    .update(`${headers["webhook-id"]}.${headers["webhook-timestamp"]}.${body}`)
    .digest("base64");
  assert.equal(headers["webhook-signature"], `v1,${signature}`);
});

test("keeps a refused decision until it is accepted, also across a restart", async (t) => {
  let up = false;
  const table = await rig(t, { status: () => (up ? 200 : 503) });
  const events = table.start();
  await subscribe(events);
  for (let attempt = 0; attempt < 4; attempt++) {
    const open = await eventually(() => table.blocked.shift());
    assert.equal(open.after, null);
    open.reply(decision("game-1"));
  }
  assert.equal((await eventually(() => table.blocked.shift())).after, null);
  events.stop();
  up = true;
  const restarted = table.start();
  (await eventually(() => table.blocked.shift())).reply(decision("game-1"));
  assert.equal((await eventually(() => table.blocked.shift())).after, "game-1");
  const ids = table.deliveries().map(({ payload }) => payload.eventId);
  assert.deepEqual(ids, Array(5).fill("manabrew-game-player-0-game-1"));
  restarted.stop();
  table.start();
  assert.equal((await eventually(() => table.blocked.shift())).after, "game-1");
});

const FIRST = "manabrew-game-player-0-game-1";
const RESCUE = `${FIRST}-rescue`;
const ids = (table) => table.deliveries().map(({ payload }) => payload.eventId);

test("repeats a lost wake exactly once, under its own id and after the delay", async (t) => {
  const table = await rig(t);
  await subscribe(table.start());
  const first = await eventually(() => table.blocked.shift());
  assert.equal(first.againInMs, undefined);
  first.reply(decision("game-1"));
  const open = await eventually(() => table.blocked.shift());
  assert.equal(open.after, "game-1");
  assert.ok(open.againInMs > 12_000 && open.againInMs <= 15_000);
  open.reply(decision("game-1"));
  const spent = await eventually(() => table.blocked.shift());
  assert.deepEqual([spent.after, spent.againInMs], ["game-1", undefined]);
  assert.deepEqual(ids(table), [FIRST, RESCUE]);
  assert.deepEqual(table.deliveries()[1].payload.data, decision("game-1"));
  spent.reply(decision("game-2"));
  assert.ok((await eventually(() => table.blocked.shift())).againInMs > 12_000);
  assert.deepEqual(ids(table), [FIRST, RESCUE, "manabrew-game-player-0-game-2"]);
});

test("a late first answer leaves nothing to repeat", async (t) => {
  const table = await rig(t);
  await subscribe(table.start());
  (await eventually(() => table.blocked.shift())).reply(decision("game-1"));
  (await eventually(() => table.blocked.shift())).reply(decision("game-2"));
  await eventually(() => table.blocked.shift());
  assert.deepEqual(ids(table), [FIRST, "manabrew-game-player-0-game-2"]);
});

test("a restart keeps the pending repeat and does not renew a spent one", async (t) => {
  const table = await rig(t, { rescueAfter: 1 });
  const events = table.start();
  await subscribe(events);
  (await eventually(() => table.blocked.shift())).reply(decision("game-1"));
  await eventually(() => table.blocked.shift());
  events.stop();
  const restarted = table.start();
  const open = await eventually(() => table.blocked.shift());
  assert.deepEqual([open.after, open.againInMs], ["game-1", 0]);
  open.reply(decision("game-1"));
  await eventually(() => table.blocked.shift());
  restarted.stop();
  table.start();
  assert.equal((await eventually(() => table.blocked.shift())).againInMs, undefined);
  assert.deepEqual(ids(table), [FIRST, RESCUE]);
});

test("wakes again for a decision that reopens after its repeat was spent", async (t) => {
  const table = await rig(t);
  const seat = new Seat({
    name: "Dot",
    relay: "ws://127.0.0.1:1",
    identity: { name: "Dot", device: "device", mode: "full" },
    saveIdentity: () => {},
    log: () => {},
  });
  Object.assign(seat, { phase: "online", ws: { readyState: WebSocket.OPEN, send() {} } });
  seat.receive({ type: "GameStarted", game_id: "game", room_id: "room", player_order: ["Dot"] });
  const engine = (state) =>
    seat.receive({ type: "StateUpdate", state: { forPlayer: "player-0", ...state } });
  const input = { type: "chooseAction", actions: [{ id: "cast", type: "playCard" }] };
  const prompt = () =>
    engine({ kind: "prompt", prompt: { promptId: 1, decidingPlayerId: "player-0", input } });
  const serve = async (soon) => {
    const { reply, ...asked } = await eventually(() => table.blocked.shift());
    const again = soon && asked.againInMs !== undefined ? { againInMs: 0 } : {};
    void seat.unattended({ ...asked, ...again }, { gone: false }).then(reply);
  };
  await subscribe(table.start());
  prompt();
  await serve();
  await serve(true);
  await eventually(() => table.deliveries().length === 2);
  assert.deepEqual(ids(table), [FIRST, RESCUE]);

  const lost = seat.answer({ prompt: "game-1", output: { type: "act", actionId: "cast" } });
  prompt();
  assert.equal((await lost).answer.outcome, "notDelivered");
  await serve();
  await eventually(() => table.deliveries().length === 3);
  prompt();
  await serve();
  await new Promise((done) => setTimeout(done, 20));
  assert.equal(table.deliveries().length, 3, "A repeat of the open decision is not a new one");
  assert.match(ids(table)[2], new RegExp(`^${FIRST}-handoff-`));
});

test("gives up a refused repeat after its bounded retries", async (t) => {
  const table = await rig(t, { status: (count) => (count === 2 ? 200 : 503) });
  await subscribe(table.start());
  (await eventually(() => table.blocked.shift())).reply(decision("game-1"));
  for (let attempt = 0; attempt < 3; attempt++) {
    const open = await eventually(() => table.blocked.shift());
    assert.notEqual(open.againInMs, undefined);
    open.reply(decision("game-1"));
  }
  assert.equal((await eventually(() => table.blocked.shift())).againInMs, undefined);
  assert.deepEqual(ids(table), [FIRST, RESCUE, RESCUE, RESCUE]);
});

test("does not repeat what the receiver called too large", async (t) => {
  const table = await rig(t, { status: () => 413 });
  await subscribe(table.start());
  (await eventually(() => table.blocked.shift())).reply(decision("game-1"));
  const next = await eventually(() => table.blocked.shift());
  assert.deepEqual([next.after, next.againInMs], ["game-1", undefined]);
});

test("repeats only within a valid subscription, a refresh keeps the repeat", async (t) => {
  const table = await rig(t);
  const events = table.start();
  await subscribe(events);
  (await eventually(() => table.blocked.shift())).reply(decision("game-1"));
  const open = await eventually(() => table.blocked.shift());
  const idle = t.mock.method(events, "pause");
  events.subscription.refreshBefore = new Date(0).toISOString();
  open.reply(decision("game-1"));
  await eventually(() => idle.mock.callCount());
  assert.equal(table.blocked.length, 0);
  assert.deepEqual(ids(table), [FIRST]);
  await subscribe(events);
  (await eventually(() => table.blocked.shift())).reply(decision("game-1"));
  await eventually(() => table.blocked.shift());
  assert.deepEqual(ids(table), [FIRST, RESCUE]);
});

test("stops when the receiver is gone or unsubscribes", async (t) => {
  const table = await rig(t, { status: () => 410 });
  const events = table.start();
  await subscribe(events);
  (await eventually(() => table.blocked.shift())).reply(decision("game-1"));
  await eventually(() => !events.subscription);
  assert.equal(table.deliveries().length, 1);
  await subscribe(events);
  assert.equal((await eventually(() => table.blocked.shift())).after, null);
  const delivery = { mode: "webhook", url: URL_A };
  assert.deepEqual((await call(events, "events/unsubscribe", { delivery })).result, {});
  assert.deepEqual((await call(events, "events/unsubscribe", { delivery })).result, {});
  assert.equal(JSON.parse(readFileSync(table.store, "utf8")).subscription, null);
});

test("a refresh keeps the subscription, a new receiver replaces it", async (t) => {
  const events = (await rig(t)).open();
  const first = (await subscribe(events)).result;
  assert.equal((await subscribe(events)).result.id, first.id);
  assert.notEqual((await subscribe(events, "https://callback.example/b")).result.id, first.id);
  assert.equal(events.subscription.url, "https://callback.example/b");
  const short = (await subscribe(events, URL_A, { ttlMs: 600_000 })).result;
  assert.ok(Date.parse(short.refreshBefore) <= Date.now() + 600_000);
});

test("a new receiver hears about the decision that is still open", async (t) => {
  const table = await rig(t);
  const events = table.start();
  await subscribe(events);
  (await eventually(() => table.blocked.shift())).reply(decision("game-1"));
  await eventually(() => table.blocked.some(({ after }) => after === "game-1"));
  await subscribe(events);
  assert.equal(events.last, "game-1");
  table.blocked.length = 0;
  await subscribe(events, "https://callback.example/b");
  const open = await eventually(() => table.blocked.shift());
  assert.equal(open.after, null);
  open.reply(decision("game-1"));
  await eventually(() => table.blocked.some(({ after }) => after === "game-1"));
  assert.deepEqual(
    table.deliveries().map(({ url }) => url),
    [URL_A, "https://callback.example/b"],
  );
});

test("refuses receivers that are not public or do not prove themselves", async (t) => {
  const events = (await rig(t)).open();
  for (const url of [
    "http://callback.example/a",
    "https://127.0.0.1/a",
    "https://[::1]/a",
    "https://user:secret@callback.example/a",
    "nonsense",
  ])
    assert.equal((await subscribe(events, url)).error.code, -32602, url);
  for (const address of [
    "10.1.2.3",
    "100.100.1.1",
    "169.254.169.254",
    "::ffff:10.0.0.1",
    "fd00::1",
  ])
    assert.equal(isPublic(address), false, address);
  for (const address of ["104.18.33.45", "2606:4700::6812:212d"]) assert.ok(isPublic(address));
  events.post = async () => ({ status: 200, text: '{"challenge":"wrong"}' });
  const { error } = await subscribe(events);
  assert.deepEqual([error.code, error.data], [-32015, { reason: "challenge_failed" }]);
  assert.equal(events.subscription, null);
});

test("offers wait and answer as tools and only on the loopback address", async (t) => {
  const table = await rig(t);
  const events = table.open();
  const server = await events.listen(0);
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (body, headers = {}) =>
    fetch(`${base}/mcp`, { method: "POST", headers, body: JSON.stringify(body) });
  const rpc = async (method, params) =>
    (await post({ jsonrpc: "2.0", id: 1, method, params })).json();

  const { result } = await rpc("initialize", { protocolVersion: "2025-06-18" });
  assert.equal(result.protocolVersion, "2025-06-18");
  assert.deepEqual(result.capabilities, { tools: {}, events: {} });
  assert.equal((await rpc("server/discover")).error.code, -32601);
  const {
    result: { tools },
  } = await rpc("tools/list");
  const schemas = Object.fromEntries(tools.map(({ name, inputSchema }) => [name, inputSchema]));
  assert.equal(schemas.answer.properties.remember.type, "boolean");
  assert.equal(schemas.answer.properties.waitSeconds.default, 6);
  assert.deepEqual(schemas.remembered.required, ["game", "seat"]);
  assert.deepEqual(schemas.forget.required, ["game", "seat", "key"]);
  const tool = await rpc("tools/call", {
    name: "answer",
    arguments: { prompt: "game-1", answer: { type: "pass" } },
  });
  assert.equal(tool.result.isError, false);
  assert.deepEqual(JSON.parse(tool.result.content[0].text).echoed, {
    command: "answer",
    prompt: "game-1",
    output: { type: "pass" },
    waitMs: 6_000,
    brief: false,
  });
  const echoed = async (name, input) =>
    JSON.parse((await rpc("tools/call", { name, arguments: input })).result.content[0].text).echoed;
  assert.equal((await echoed("wait", { since: "ab-3" })).since, "ab-3");
  assert.deepEqual(await echoed("card", { id: "engine-card-7" }), {
    command: "card",
    card: "engine-card-7",
  });
  for (const [name, input] of [
    ["wait", { since: 3 }],
    ["card", {}],
  ])
    assert.equal((await rpc("tools/call", { name, arguments: input })).error.code, -32602);
  const short = await rpc("tools/call", {
    name: "answer",
    arguments: { prompt: "game-1", answer: { type: "pass" }, waitSeconds: 2 },
  });
  assert.equal(JSON.parse(short.result.content[0].text).echoed.waitMs, 2_000);
  for (const extra of [{ remember: "true" }, { remember: true }, { waitSeconds: 26 }]) {
    assert.equal(
      (
        await rpc("tools/call", {
          name: "answer",
          arguments: { prompt: "game-1", answer: { type: "pass" }, ...extra },
        })
      ).error.code,
      -32602,
    );
  }
  assert.equal(
    (await rpc("tools/call", { name: "wait", arguments: { timeoutSeconds: 51 } })).error.code,
    -32602,
  );
  assert.equal((await post({ jsonrpc: "2.0", method: "notifications/initialized" })).status, 202);
  assert.equal((await post({}, { origin: "https://evil.example" })).status, 403);
  assert.equal((await fetch(`${base}/healthz`)).status, 200);
});

const cli = fileURLToPath(new URL("./seat-client.mjs", import.meta.url));
const run = promisify(execFile);
const ORIGIN = "https://voice.example";
const SDP = "v=0\r\n";

for (const [failure, origin, subject] of [
  ["invalid origin", "not-a-voice-origin", "fixture-owner"],
  ["missing subject", ORIGIN, ""],
  ["invalid subject", ORIGIN, "fixture-owner\ninvalid"],
  ["occupied socket", ORIGIN, "fixture-owner"],
]) {
  test(`Seat Events CLI keeps native MCP and events running with ${failure}`, async (t) => {
    const table = await rig(t);
    const path = join(table.directory, "voice.sock");
    await using live =
      failure === "occupied socket"
        ? createHttpServer((_, reply) => reply.end("existing listener"))
        : null;
    let occupied;
    if (live) {
      const listening = once(live, "listening");
      live.listen(path);
      await listening;
      occupied = statSync(path).ino;
    }
    writeFileSync(
      table.store,
      JSON.stringify({
        subscription: { id: "fixture", refreshBefore: new Date(Date.now() + 60_000).toISOString() },
      }),
    );

    const child = spawn(
      process.execPath,
      [
        fileURLToPath(new URL("./seat-events.mjs", import.meta.url)),
        "--state",
        table.directory,
        "--port",
        "0",
        "--voice-origin",
        origin,
        "--voice-subject",
        subject,
      ],
      { stdio: ["ignore", "ignore", "pipe"] },
    );
    const exited = once(child, "exit");
    let log = "";
    child.stderr.setEncoding("utf8").on("data", (chunk) => (log += chunk));
    try {
      const [, port] = await eventually(() => {
        assert.equal(child.exitCode, null, log);
        return (
          log.includes("voice disabled: listener could not start") &&
          /MCP listening on 127\.0\.0\.1:(\d+)/.exec(log)
        );
      });
      assert.doesNotMatch(log, /not-a-voice-origin|fixture-owner|voice\.example|voice\.sock/);
      const rpc = async (method, params) => {
        const reply = await fetch(`http://127.0.0.1:${port}/mcp`, {
          method: "POST",
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
          signal: AbortSignal.timeout(1_000),
        });
        assert.equal(reply.status, 200);
        const { result, error } = await reply.json();
        assert.equal(error, undefined);
        return result;
      };
      const { events } = await rpc("events/list");
      assert.deepEqual(
        events.map(({ name }) => name),
        ["decision.needed"],
      );
      const wait = await rpc("tools/call", { name: "wait", arguments: { timeoutSeconds: 0 } });
      assert.equal(wait.isError, false);
      assert.equal(JSON.parse(wait.content[0].text).echoed.command, "wait");
      await eventually(() => table.blocked.length);

      if (occupied !== undefined) {
        assert.equal(statSync(path).ino, occupied);
        const reply = await proxyRequest(path, subject, {}, { signal: AbortSignal.timeout(1_000) });
        assert.equal(await reply.text(), "existing listener");
      } else {
        assert.equal(existsSync(path), false);
      }
    } finally {
      child.kill();
      await exited;
    }
  });
}

function proxyRequest(socketPath, subject, input, { signal, origin = ORIGIN } = {}) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify(input);
    const req = httpRequest(
      {
        socketPath,
        path: "/voice",
        method: "POST",
        signal,
        headers: {
          "x-manabrew-seat-user": subject,
          "content-type": "application/json",
          "content-length": Buffer.byteLength(body),
          origin,
        },
      },
      (response) =>
        resolve(
          new Response(Readable.toWeb(response), {
            status: response.statusCode,
            headers: response.headers,
          }),
        ),
    );
    req.on("error", reject);
    req.end(body);
  });
}

async function seatProcess(
  t,
  root,
  name,
  number,
  dialog,
  { script = cli, protectedStart = false } = {},
) {
  const names = dialog ? ["Alex", "Dot", "Ada"] : ["Alice", "Bob"];
  const directory = mkdtempSync(join(root, "s-"));
  const socket = join(directory, "seat.sock");
  const fixture = join(directory, "relay.mjs");
  const login = join(directory, "login");
  const decks = join(directory, "decks.json");
  const key = `fixture-access-${name}`;
  writeFileSync(
    fixture,
    `
    import { Seat } from ${JSON.stringify(pathToFileURL(script).href)};
    const wait = Seat.prototype.wait;
    Seat.prototype.wait = function (options) {
      const result = wait.call(this, options);
      process.send({ type: "fixtureWaitStarted" });
      return result;
    };
    globalThis.WebSocket = class extends EventTarget {
      static OPEN = 1;
      readyState = 1;
      constructor() {
        super();
        process.on("message", (data) => this.dispatchEvent(
          new MessageEvent("message", { data: JSON.stringify(data) })));
        queueMicrotask(() => this.dispatchEvent(new Event("open")));
      }
      send(data) { process.send(JSON.parse(data)); }
      close() { this.readyState = 3; }
    };
  `,
  );
  writeFileSync(login, key, { mode: 0o600 });
  writeFileSync(decks, '{"decks":[]}');
  const siteRequests = [];
  let connection = ["--relay", "ws://127.0.0.1:1", "--decks", decks];
  if (protectedStart) {
    const cookie = "__Host-manabrew_access=fixture-session";
    const site = createHttpServer((req, res) => {
      siteRequests.push(req.url);
      if (
        req.url === "/auth/manabrew-access" &&
        req.headers.authorization === `Basic ${Buffer.from(`player:${key}`).toString("base64")}`
      ) {
        res.writeHead(303, { "set-cookie": `${cookie}; Path=/; Secure`, location: "/" });
        res.end();
        return;
      }
      if (req.headers.cookie !== cookie) return res.writeHead(401).end();
      if (req.url === "/config.js") return res.end(`relay = ${JSON.stringify({ password: key })}`);
      if (req.url === "/personal-decks.json")
        return res.end(
          JSON.stringify({ decks: [{ deck: { name: "Fixture Deck", commanders: [] } }] }),
        );
      return res.writeHead(404).end();
    });
    await new Promise((done) => site.listen(0, "127.0.0.1", done));
    t.after(() => site.close());
    connection = ["--url", `http://127.0.0.1:${site.address().port}`];
  }
  const child = fork(
    script,
    [
      "--state",
      directory,
      "serve",
      ...(dialog && name === "Ada" ? ["--player", "simulation"] : []),
      "--name",
      name,
      ...connection,
    ],
    {
      execArgv: ["--import", fixture],
      stdio: ["ignore", "ignore", "pipe", "ipc"],
    },
  );
  let log = "";
  child.stderr.setEncoding("utf8").on("data", (chunk) => (log += chunk));
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) {
      const exited = once(child, "exit");
      child.kill();
      await exited;
    }
  });
  const scope = { game: "abcdef01-fixture-game", seat: `player-${number}` };
  const room = {
    room_id: "room",
    status: "InGame",
    hosted: true,
    engine: "Forge",
    format: "Commander",
    ranked: { enabled: false },
    max_players: 4,
    players: names.map((username) => ({
      username,
      ready: true,
      connected: true,
    })),
  };
  const sent = [];
  const commands = [];
  let lobby = { ...room, status: "Lobby", players: [] };
  const engine = (state) =>
    child.send({ type: "StateUpdate", state: { forPlayer: scope.seat, ...state } });
  const view = (last = 1) =>
    engine({
      kind: "state",
      state: {
        gameView: {
          gameId: scope.game,
          turn: 1,
          step: "main1",
          priorityPlayerId: scope.seat,
          stack: [],
          players: room.players.map(({ username }, index) => ({
            id: `player-${index}`,
            name: username,
            status: "playing",
          })),
          zones: [
            {
              zone: "hand",
              ownerId: scope.seat,
              count: 1,
              cards: [
                { id: name, identity: { name: `${name}-private-card` }, visibility: "visible" },
              ],
            },
          ],
          chronicle: [
            {
              id: "turn-1",
              turn: 1,
              entries: Array.from({ length: last }, (_, index) => ({
                id: String(index + 1),
                kind: "land",
                text: `Public ${index + 1}`,
              })),
            },
          ],
        },
      },
    });
  const prompt = (
    promptId,
    forPlayer = scope.seat,
    actions = [{ type: "playCard", id: `${name}-cast` }],
  ) =>
    engine({
      kind: "prompt",
      forPlayer,
      prompt: {
        promptId,
        decidingPlayerId: forPlayer,
        input: { type: "chooseAction", actions },
      },
    });
  const boolean = (promptId) =>
    engine({
      kind: "prompt",
      prompt: {
        promptId,
        decidingPlayerId: scope.seat,
        sourceCard: { id: "mauler", identity: { name: "Taurean Mauler" } },
        input: {
          type: "chooseBoolean",
          presentation: { title: "Put a +1/+1 counter on Taurean Mauler?", targets: [] },
          confirmLabel: "Yes",
          denyLabel: "No",
        },
      },
    });
  let waits = 0;
  child.on("message", (message) => {
    commands.push(message.type);
    if (message.type === "fixtureWaitStarted") waits++;
    else if (message.type === "Authenticate") {
      sent.push({
        type: "auth",
        match: message.username === name && message.password === key,
        device: message.identity.device,
      });
      child.send({ type: "AuthResult", success: true });
    } else if (message.type === "ListRooms")
      child.send({ type: "RoomList", rooms: [protectedStart ? lobby : room] });
    else if (message.type === "JoinRoom" && protectedStart) {
      if (message.room_id !== lobby.room_id || message.password !== key) return;
      lobby = { ...lobby, players: [{ username: name, connected: true }] };
      child.send({ type: "RoomUpdate", room: lobby });
    } else if (message.type === "SetDeckSelection" && protectedStart) {
      lobby.players[0].selected_deck_name = message.deck_name;
      child.send({ type: "RoomUpdate", room: lobby });
    } else if (message.type === "SetReady" && protectedStart) {
      lobby.players[0].ready = message.ready;
      child.send({ type: "RoomUpdate", room });
    } else if (message.type === "SendChat" && dialog && message.scope === "Room") {
      for (const listener of dialog)
        listener.send({
          type: "ChatMessage",
          scope: "Room",
          room_id: room.room_id,
          from: name,
          text: message.text,
          sent_at_ms: Date.now(),
        });
    } else if (message.state?.kind === "response") {
      sent.push(message.state);
      view(sent.length);
    }
  });
  const command = async (...args) =>
    JSON.parse((await run(process.execPath, [script, "--state", directory, ...args])).stdout)
      .result;
  dialog?.push(child);
  await eventually(() => log.includes("serving "));
  const loggedIn = await command("login", login);
  if (protectedStart) {
    assert.equal(loggedIn.phase, "online");
    assert.equal(loggedIn.rooms.length, 1);
    await command("join", loggedIn.rooms[0].id, "--password-file", login);
    await command("deck", "Fixture Deck");
    await command("ready");
    assert.deepEqual(commands, [
      "Authenticate",
      "ListRooms",
      "JoinRoom",
      "SetDeckSelection",
      "SetReady",
    ]);
    assert.deepEqual(siteRequests, ["/auth/manabrew-access", "/config.js", "/personal-decks.json"]);
  }
  child.send({
    type: "GameStarted",
    game_id: scope.game,
    room_id: room.room_id,
    player_order: names,
  });
  view();
  await eventually(async () => {
    const status = await command("status");
    return status.game?.id === scope.game;
  });
  return {
    socket,
    directory,
    scope,
    command,
    prompt,
    boolean,
    view,
    sent,
    get waits() {
      return waits;
    },
    get log() {
      return log;
    },
  };
}

test(
  "the default answer returns a decision that opens after a short pause without a wake",
  { timeout: 20_000 },
  async (t) => {
    const root = mkdtempSync(join(tmpdir(), "seat-pause-"));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const seat = await seatProcess(t, root, "Alice", 0);
    const wakes = [];
    const events = new SeatEvents({
      socket: seat.socket,
      store: join(root, "events.json"),
      log: () => {},
      post: async (url, headers, body) => {
        const payload = JSON.parse(body);
        if (payload.type !== "verification") wakes.push(payload.data.prompt);
        return { status: 200, text: JSON.stringify({ challenge: payload.challenge }) };
      },
    });
    t.after(() => events.stop());
    const tool = async (name, args) => {
      const { result } = await call(events, "tools/call", { name, arguments: args });
      assert.equal(result.isError, false, JSON.stringify(result.content));
      return JSON.parse(result.content[0].text);
    };
    const answerAndPause = async (prompt, waitSeconds) => {
      const reply = tool("answer", {
        prompt: `abcdef01-${prompt}`,
        answer: { type: "decision", value: true },
        ...(waitSeconds === undefined ? {} : { waitSeconds }),
      });
      await eventually(() => seat.sent.some(({ promptId }) => promptId === prompt));
      const opened = new Promise((done) => setTimeout(() => done(seat.boolean(prompt + 1)), 3_000));
      const { prompt: next } = await reply;
      await opened;
      return next?.id ?? null;
    };
    seat.boolean(1);
    await tool("wait", { brief: true });
    await subscribe(events);
    void events.run();
    assert.equal(await answerAndPause(1), "abcdef01-2");
    assert.equal(await answerAndPause(2, 2), null);
    assert.equal((await tool("wait", { brief: true })).prompt.id, "abcdef01-3");
    assert.deepEqual(wakes, []);
  },
);

test(
  "the flat seat release handles CLI, IPC and MCP remember and forget",
  { timeout: 12_000 },
  async (t) => {
    const root = mkdtempSync(join(tmpdir(), "seat-release-"));
    const release = join(root, "release");
    mkdirSync(release);
    t.after(() => rmSync(root, { recursive: true, force: true }));
    for (const file of [
      "seat-client.mjs",
      "seat-events.mjs",
      "seat-voice.mjs",
      "seat-voice-browser.mjs",
    ])
      copyFileSync(new URL(file, import.meta.url), join(release, file));
    copyFileSync(
      new URL("../../src/lib/rememberedAnswers.ts", import.meta.url),
      join(release, "rememberedAnswers.ts"),
    );
    const seat = await seatProcess(t, root, "Alice", 0, null, {
      script: join(release, "seat-client.mjs"),
      protectedStart: true,
    });
    const { SeatEvents: ReleasedEvents } = await import(
      pathToFileURL(join(release, "seat-events.mjs")).href
    );
    await using server = await new ReleasedEvents({
      socket: seat.socket,
      store: join(root, "events.json"),
      log: () => {},
    }).listen(0);
    const tool = async (name, args) => {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/mcp`, {
        method: "POST",
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name, arguments: args },
        }),
        signal: AbortSignal.timeout(3_000),
      });
      const { result, error } = await response.json();
      assert.equal(error, undefined);
      assert.equal(result.isError, false, JSON.stringify(result.content));
      return JSON.parse(result.content[0].text);
    };
    const { game, seat: player } = seat.scope;
    const decision = { type: "decision", value: true };
    seat.boolean(1);
    const observed = await tool("wait", { brief: true });
    assert.equal(observed.prompt.canRemember, true);
    const resultPromise = tool("answer", {
      ...seat.scope,
      prompt: observed.prompt.id,
      answer: decision,
      remember: true,
      waitSeconds: 0,
    });
    await eventually(() => seat.sent.some(({ promptId }) => promptId === 1));
    const result = await resultPromise;
    assert.equal(result.answer.outcome, "accepted");
    assert.equal(result.answer.remembered, false);
    assert.equal(result.answer.confirmedBy, "state");
    assert.equal(result.timing.waitMs, 0);
    assert.ok(result.timing.ipcMs >= result.timing.seatMs && result.timing.nativeAckMs >= 0);
    assert.equal((await tool("remembered", seat.scope))[0].status, "pending");
    seat.prompt(2);
    seat.boolean(3);
    await eventually(() => seat.sent.some(({ promptId }) => promptId === 3));
    const [{ key }] = await tool("remembered", seat.scope);
    assert.deepEqual(await seat.command("forget", game, player, key), { forgotten: true });
    seat.boolean(4);
    const next = await tool("wait", { brief: true });
    assert.equal(next.prompt.id, "abcdef01-4");
    const cliAnswer = seat.command(
      "answer",
      next.prompt.id,
      JSON.stringify(decision),
      "--remember",
      "--game",
      game,
      "--seat",
      player,
      "--wait",
      "0",
    );
    await eventually(() => seat.sent.some(({ promptId }) => promptId === 4));
    const cliResult = await cliAnswer;
    assert.equal(cliResult.answer.outcome, "accepted");
    assert.equal(cliResult.answer.remembered, false);
    assert.equal(cliResult.answer.confirmedBy, "state");
    seat.prompt(5);
    await eventually(
      async () => (await seat.command("remembered", game, player))[0]?.status === "saved",
    );
    assert.deepEqual(await tool("forget", { ...seat.scope, key }), { forgotten: true });
    assert.deepEqual(await tool("remembered", seat.scope), []);
  },
);

function browserMock(post) {
  const sent = [];
  const channel = {
    readyState: "connecting",
    send: (text) => sent.push(JSON.parse(text)),
    close() {},
  };
  const track = {
    stopped: false,
    stop() {
      this.stopped = true;
    },
  };
  const peer = {
    addTrack(input) {
      assert.equal(input, track);
    },
    createDataChannel(name) {
      assert.equal(name, "oai-events");
      return channel;
    },
    createOffer: async () => ({ type: "offer", sdp: SDP }),
    setLocalDescription: async () => {},
    setRemoteDescription: async ({ type, sdp }) => assert.deepEqual([type, sdp], ["answer", SDP]),
    close() {},
  };
  const played = [];
  const voice = new SeatVoiceBrowser({
    post,
    createPeer: () => peer,
    getAudio: async () => ({ getAudioTracks: () => [track], getTracks: () => [track] }),
    play: (stream) => played.push(stream),
  });
  const event = (event) => channel.onmessage({ data: JSON.stringify(event) });
  return {
    voice,
    peer,
    sent,
    track,
    played,
    ready() {
      channel.readyState = "open";
      channel.onopen();
      event({ type: "session.updated" });
    },
    complete() {
      event({ type: "response.done", response: { status: "completed", output: [] } });
    },
    tool(name, args, callId) {
      event({
        type: "response.done",
        response: {
          status: "completed",
          output: [
            { type: "function_call", name, arguments: JSON.stringify(args), call_id: callId },
          ],
        },
      });
      return eventually(() => {
        const item = sent.find(({ item }) => item?.call_id === callId)?.item;
        return item && JSON.parse(item.output);
      });
    },
  };
}

test("voice returns the seat when the model fails or leaves a decision open", async () => {
  const start = (post = async () => new Response("{}")) => {
    const { voice } = browserMock(post);
    const sent = [];
    const session = {
      stop: new AbortController(),
      calls: new Set(),
      followUps: 0,
      configured: true,
      openPrompt: "game-1",
      pendingPrompt: "game-1",
      channel: { readyState: "open", send: (text) => sent.push(JSON.parse(text)), close() {} },
    };
    voice.session = session;
    voice.respond(session);
    const event = (value) => voice.modelEvent(session, JSON.stringify(value));
    const done = (status, output = []) =>
      event({ type: "response.done", response: { status, output } });
    const hear = () => event({ type: "input_audio_buffer.speech_started" });
    const speak = () => event({ type: "input_audio_buffer.committed", item_id: "utterance-1" });
    const asked = () => sent.filter(({ type }) => type === "response.create");
    return { voice, session, done, hear, speak, asked };
  };
  const answer = (id) => ({
    type: "function_call",
    name: "answer",
    id: "call_" + id,
    call_id: id,
    arguments: JSON.stringify({ prompt: "game-1", answer: {} }),
  });
  const outcome = (value) => async () =>
    new Response(JSON.stringify({ answer: { prompt: "game-1", outcome: value } }));

  for (const status of ["failed", "incomplete", "completed"]) {
    const table = start();
    await table.done(status);
    assert.equal(table.voice.session, null, status);
  }

  const silent = start();
  await silent.done("cancelled");
  assert.equal(silent.voice.session, null, "Nothing would ask the model again");

  const talk = start();
  await talk.hear();
  await talk.done("cancelled");
  assert.equal(talk.voice.session, talk.session, "The player interrupted the model");
  await talk.speak();
  const audio = talk.asked()[1].response;
  assert.equal(audio.conversation, "none");
  assert.deepEqual(audio.tools, []);
  assert.deepEqual(audio.input.at(-1), { type: "item_reference", id: "utterance-1" });
  assert.deepEqual(talk.asked()[0].response.output_modalities, ["text"]);
  await talk.done("completed", [answer("not-an-order")]);
  assert.equal(talk.asked().length, 3, "The decision is asked again after the conversation");
  assert.match(talk.asked()[2].response.instructions, /game-1/);
  assert.deepEqual(talk.asked()[2].response.input, []);
  await talk.done("completed");
  assert.equal(talk.voice.session, null);

  const heard = start();
  await heard.hear();
  await heard.done("completed");
  assert.equal(heard.voice.session, heard.session, "The player is speaking");
  await heard.speak();
  assert.equal(heard.asked().length, 2);

  const played = start(outcome("accepted"));
  await played.done("completed", [answer("a")]);
  await played.done("completed");
  assert.equal(played.voice.session, played.session);

  const refused = start(outcome("rejected"));
  await refused.done("completed", [answer("a")]);
  assert.equal(refused.voice.session, refused.session, "The model may correct its answer");
  assert.deepEqual(refused.asked()[1].response.input, [
    { type: "item_reference", id: "call_a" }, { type: "item_reference", id: "seat_1" },
  ]);
  await refused.done("completed");
  assert.equal(refused.voice.session, null);
});

test("voice distinguishes same-ID prompt openings delivered by the seat", async () => {
  let push;
  let finish;
  const body = new ReadableStream({
    start(controller) {
      finish = () => controller.close();
      push = (value) => controller.enqueue(new TextEncoder().encode(`${JSON.stringify(value)}\n`));
    },
  });
  let outcome = "rejected";
  const { voice } = browserMock(async ({ op }) =>
    op === "events"
      ? new Response(body)
      : new Response(JSON.stringify({ answer: { prompt: "game-1", outcome } })),
  );
  const sent = [];
  const session = {
    stop: new AbortController(),
    calls: new Set(),
    followUps: 0,
    configured: true,
    channel: { readyState: "open", send: (text) => sent.push(JSON.parse(text)), close() {} },
  };
  voice.session = session;
  const watching = voice.watch(session).catch(() => {});
  const asked = () => sent.filter(({ type }) => type === "response.create").length;
  const reported = (opening) => {
    push({ prompt: "game-1", opening });
    return eventually(() => session.opening === opening);
  };
  const play = (id) =>
    voice.modelEvent(
      session,
      JSON.stringify({
        type: "response.done",
        response: {
          status: "completed",
          output: [
            {
              type: "function_call",
              name: "answer",
              call_id: id,
              arguments: JSON.stringify({ prompt: "game-1", answer: {} }),
            },
          ],
        },
      }),
    );
  await reported(1);
  assert.equal(asked(), 1);
  await play("a");
  await reported(2);
  assert.equal(session.pendingPrompt, null, "The model already knows about the refusal");
  outcome = "accepted";
  await play("b");
  assert.equal(session.openPrompt, null);
  await reported(3);
  assert.equal(session.pendingPrompt, "game-1");
  finish();
  await watching;
  await voice.end();
});

test("the default voice listener denies a session before reaching the seat socket", async () => {
  const voice = new SeatVoice({ socket: "/unused/seat.sock", origin: ORIGIN, subject: "player" });
  await assert.rejects(
    voice.open({ game: "game", seat: "player-0", sdp: SDP }, AbortSignal.timeout(1000)),
    { code: "grantUnavailable" },
  );
});

test("a voice listener replaces a dead socket but never a live one", async (t) => {
  const directory = mkdtempSync(join(tmpdir(), "seat-voice-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const path = join(directory, "voice.sock");
  const holder = spawn(
    process.execPath,
    [
      "-e",
      'require("node:net").createServer().listen(process.argv[1], () => process.send("listening"))',
      path,
    ],
    { stdio: ["ignore", "ignore", "inherit", "ipc"] },
  );
  const exited = once(holder, "exit");
  try {
    const [ready] = await Promise.race([
      once(holder, "message", { signal: AbortSignal.timeout(5_000) }),
      exited,
    ]);
    assert.equal(ready, "listening");
    assert.ok(holder.kill("SIGKILL"));
    assert.deepEqual(await exited, [null, "SIGKILL"]);
  } finally {
    holder.kill("SIGKILL");
    await exited;
  }
  assert.ok(statSync(path).isSocket());
  const open = () =>
    new SeatVoice({ socket: "/unused/seat.sock", origin: ORIGIN, subject: "player" }).listen(path);
  await using server = await open();
  await assert.rejects(open(), { code: "alreadyServing" });
  const reply = await proxyRequest(path, "player", { op: "check" });
  assert.equal(reply.status, 503);
  assert.deepEqual(await reply.json(), { error: "grantUnavailable" });
});

test(
  "two isolated seats use the CLI, MCP, and mock Realtime entry points",
  { timeout: 15_000 },
  async (t) => {
    const root = mkdtempSync(join(tmpdir(), "seat-voice-"));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const alice = await seatProcess(t, root, "Alice", 0);
    const bob = await seatProcess(t, root, "Bob", 1);
    assert.ok(alice.sent[0].match && bob.sent[0].match);
    assert.notEqual(alice.sent[0].device, bob.sent[0].device);
    const posted = [];
    const events = new SeatEvents({
      socket: alice.socket,
      store: join(alice.directory, "events.json"),
      log: () => {},
      post: async (_url, _headers, body) => {
        const payload = JSON.parse(body);
        if (payload.challenge)
          return { status: 200, text: JSON.stringify({ challenge: payload.challenge }) };
        posted.push(payload);
        return { status: 200 };
      },
    });
    await subscribe(events);
    const loop = events.run();
    t.after(async () => {
      events.stop();
      await loop;
    });
    const mcp = await events.listen(0);
    t.after(() => mcp.close());
    const readContext = async () => {
      const result = await (
        await fetch(`http://127.0.0.1:${mcp.address().port}/mcp`, {
          method: "POST",
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: { name: "context", arguments: alice.scope },
          }),
        })
      ).json();
      return JSON.parse(result.result.content[0].text);
    };
    alice.prompt(11);
    bob.prompt(21);
    alice.prompt(21, bob.scope.seat);
    const firstWake = await eventually(() => posted[0]);
    assert.deepEqual(firstWake.data, { ...alice.scope, prompt: "abcdef01-11" });
    const dot = await readContext();
    assert.deepEqual(await alice.command("context", alice.scope.game, alice.scope.seat), dot);

    let grants = false;
    const voiceFor = async (fixture, subject) => {
      let negotiations = 0;
      let closed = 0;
      const voice = new SeatVoice({
        socket: fixture.socket,
        origin: ORIGIN,
        subject,
        reserve: async (scope) => {
          assert.deepEqual(scope, fixture.scope);
          if (!grants) return null;
          return {
            expiresAt: Date.now() + 30_000,
            close: () => closed++,
            request: async (url, init) => {
              negotiations++;
              assert.equal(url, "https://api.openai.com/v1/realtime/calls");
              assert.equal(init.redirect, "error");
              assert.equal(init.body.get("sdp"), SDP);
              assert.equal(JSON.parse(init.body.get("session")).type, "realtime");
              return new Response(SDP);
            },
          };
        },
      });
      const path = join(fixture.directory, "voice.sock");
      const server = await voice.listen(path);
      t.after(() => {
        server.closeAllConnections();
        server.close();
      });
      const post = (body, options) => proxyRequest(path, subject, body, options);
      const browser = browserMock(post);
      t.after(() => browser.voice.end());
      return {
        ...browser,
        post,
        path,
        get negotiations() {
          return negotiations;
        },
        get closed() {
          return closed;
        },
      };
    };
    const a = await voiceFor(alice, "user-alice");
    const b = await voiceFor(bob, "user-bob");
    assert.equal(
      (await proxyRequest(a.path, "user-bob", { op: "check", ...alice.scope })).status,
      403,
    );
    assert.equal(
      (await a.post({ op: "check", ...alice.scope }, { origin: "https://other.example" })).status,
      403,
    );
    const unavailable = await a.post({ ...alice.scope, op: "open", sdp: SDP, grantOnly: true });
    assert.equal(unavailable.status, 503);
    assert.deepEqual(await unavailable.json(), { error: "grantUnavailable" });
    assert.equal(a.negotiations, 0);
    assert.equal((await alice.command("status")).game.controller, undefined);
    grants = true;
    await assert.rejects(b.voice.start(alice.scope), /staleScope/);
    await a.voice.start(alice.scope);
    await b.voice.start(bob.scope);
    const stale = a.voice.session.controller;
    a.ready();
    b.ready();
    const crossed = await b.post({ op: "context", controller: stale });
    assert.deepEqual(await crossed.json(), { error: "staleController" });
    await eventually(() =>
      a.sent.find(({ response }) => response?.instructions?.includes("abcdef01-11")),
    );
    await eventually(() =>
      b.sent.find(({ response }) => response?.instructions?.includes("abcdef01-21")),
    );
    a.peer.ontrack({ streams: ["mock-audio"] });
    assert.deepEqual(a.played, ["mock-audio"]);
    const [contextA, contextB] = await Promise.all([
      a.tool("context", {}, "context-a"),
      b.tool("context", {}, "context-b"),
    ]);
    const spoken = await (await a.post({ op: "context", controller: stale, publicOnly: true })).json();
    assert.ok(spoken.public.players.some((player) => player.you));
    assert.doesNotMatch(JSON.stringify(spoken), /private-card|Alice-cast|Bob-cast|fixture-access/);
    assert.equal(contextA.hand[0].name, "Alice-private-card");
    assert.equal(contextB.hand[0].name, "Bob-private-card");
    assert.doesNotMatch(JSON.stringify(contextA), /Bob-private-card|fixture-access/);
    assert.doesNotMatch(JSON.stringify(contextB), /Alice-private-card|fixture-access/);
    assert.deepEqual(contextA.journal.entries, contextB.journal.entries);
    const answer = { prompt: contextA.prompt.id, answer: { type: "act", actionId: "Alice-cast" } };
    const legacy = await call(events, "tools/call", { name: "answer", arguments: answer });
    assert.equal(JSON.parse(legacy.result.content[0].text).code, "controllerBusy");
    assert.equal((await a.tool("answer", answer, "play-a")).answer.outcome, "accepted");
    const repeated = await a.post({ op: "answer", controller: stale, ...answer });
    assert.deepEqual(await repeated.json(), { error: "duplicateAnswer" });
    assert.equal(alice.sent.at(-1).fromPlayer, "player-0");
    assert.equal(bob.sent.length, 1, "Bob must receive only Bob's authentication until Bob plays");
    const answerB = { prompt: contextB.prompt.id, answer: { type: "act", actionId: "Bob-cast" } };
    assert.equal((await b.tool("answer", answerB, "play-b")).answer.outcome, "accepted");
    assert.equal(bob.sent.at(-1).fromPlayer, "player-1");

    b.complete();
    bob.prompt(22, bob.scope.seat, []);
    await eventually(() =>
      b.sent.find(({ response }) => response?.instructions?.includes("abcdef01-22")),
    );
    const switched = await bob.command("mode", "auto");
    assert.equal(switched.mode, "auto");
    assert.equal(switched.game.openPrompt, "abcdef01-22");
    assert.equal(bob.sent.length, 2);
    const passB = { prompt: "abcdef01-22", answer: { type: "pass" } };
    assert.equal((await b.tool("answer", passB, "pass-b")).answer.outcome, "accepted");
    assert.equal(bob.sent.at(-1).fromPlayer, "player-1");

    a.complete();
    alice.prompt(12);
    await eventually(() =>
      a.sent.find(({ response }) => response?.instructions?.includes("abcdef01-12")),
    );
    assert.equal(posted.length, 1);
    a.peer.connectionState = "disconnected";
    a.peer.onconnectionstatechange();
    const wake = await eventually(() => posted[1]);
    assert.equal(a.track.stopped, true);
    assert.equal(a.closed, 1);
    assert.deepEqual(wake.data, { ...alice.scope, prompt: "abcdef01-12" });
    assert.doesNotMatch(JSON.stringify(wake), new RegExp(stale));
    assert.equal((await a.post({ op: "end", controller: stale })).status, 200);
    assert.equal((await alice.command("wait", "--timeout", "0")).prompt.id, "abcdef01-12");
    await a.voice.start(alice.scope);
    a.ready();
    const resumed = await a.tool("context", {}, "resumed");
    assert.deepEqual(
      resumed.journal.entries.map(({ entry }) => entry.id),
      ["2"],
    );
    assert.equal(a.negotiations, 2);
    assert.equal(b.negotiations, 1);
    const waits = alice.waits;
    const waiting = request(alice.socket, { command: "wait", timeoutMs: 10_000, brief: true });
    await eventually(() => alice.waits === waits + 1);
    await a.voice.end();
    const waited = await waiting;
    assert.equal(waited.ok, true);
    assert.equal(waited.result.prompt.id, "abcdef01-12");

    const claimed = await request(alice.socket, {
      command: "controllerClaim",
      ...alice.scope,
      expiresAt: Date.now() + 10_000,
    });
    assert.equal(claimed.ok, true);
    alice.prompt(13);
    await eventually(async () => (await alice.command("status")).game.openPrompt === "abcdef01-13");
    const released = await request(alice.socket, {
      command: "controllerRelease",
      controller: claimed.result.id,
    });
    assert.equal(released.ok, true);
    await eventually(() => posted.some(({ data }) => data.prompt === "abcdef01-13"));
    assert.deepEqual(
      posted.map(({ data }) => data.prompt),
      ["abcdef01-11", "abcdef01-12", "abcdef01-13"],
      "The pending wait carries the second handoff of decision 12",
    );
    assert.doesNotMatch(
      alice.log + bob.log + JSON.stringify(posted),
      /fixture-access|private-card|"sdp"/,
    );

    bob.prompt(23, bob.scope.seat, []);
    await eventually(async () => (await bob.command("status")).game.openPrompt === "abcdef01-23");
    assert.equal(bob.sent.length, 3);
    await b.voice.end();
    await eventually(() => bob.sent.find(({ promptId }) => promptId === 23));
    assert.deepEqual(
      bob.sent.slice(1).map(({ promptId }) => promptId),
      [21, 22, 23],
    );
  },
);

test(
  "three separate CLI players exchange Room chat while API and Dot decide",
  { timeout: 12000 },
  async (t) => {
    const root = mkdtempSync(join(tmpdir(), "seat-dialog-"));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const dialog = [];
    const alex = await seatProcess(t, root, "Alex", 0, dialog);
    const dot = await seatProcess(t, root, "Dot", 1, dialog);
    const ada = await seatProcess(t, root, "Ada", 2, dialog);
    assert.equal(new Set([alex, dot, ada].map((p) => p.sent[0].device)).size, 3);
    const events = new SeatEvents({
      socket: dot.socket,
      store: join(dot.directory, "talk.json"),
      log: () => {},
    });
    const tool = async (name, args) => {
      const result = await events.callTool({ name, arguments: args });
      assert.equal(result.isError, false, JSON.stringify(result.content));
      return JSON.parse(result.content[0].text);
    };
    const chat = (p, text) =>
      request(p.socket, { command: "talk", ...p.scope, text }).then((r) => r.result);
    const post = await chat(alex, "@Ada Wie weit sind wir?");
    assert.ok(post.queued);
    await eventually(async () => (await tool("talk", dot.scope)).messages.length === 2);
    dot.prompt(2);
    ada.prompt(1);
    await eventually(() => ada.sent.length === 2);
    assert.equal(ada.sent[1].fromPlayer, "player-2");
    assert.equal(ada.sent[1].action.output.type, "pass");
    assert.ok((await tool("talk", { ...dot.scope, text: "Hallo zusammen!" })).queued);
    const answer = await request(dot.socket, {
      command: "answer",
      prompt: "abcdef01-2",
      output: { type: "pass" },
      waitMs: 0,
    });
    assert.equal(answer.result.answer.outcome, "accepted");
    for (const player of [alex, dot, ada]) {
      const lines = (await chat(player)).messages;
      assert.deepEqual(
        lines.map((l) => l.from),
        ["Alex", "Ada", "Dot"],
      );
      assert.match(lines[1].text, /@Alex.*Zug 1/);
      assert.doesNotMatch(JSON.stringify(lines), /private-card/);
    }
    assert.equal(ada.sent.length, 2);
    assert.equal(dot.sent.length, 2);
  },
);
