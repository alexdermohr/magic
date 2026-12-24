import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { SeatEvents, isPublic } from "./seat-events.mjs";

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
    store,
    deliveries: () => posts.filter(({ payload }) => payload.type !== "verification"),
  };
}

async function eventually(check) {
  for (let turn = 0; turn < 400; turn++) {
    const value = check();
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
  assert.ok(open.againInMs > 350_000 && open.againInMs <= 360_000);
  open.reply(decision("game-1"));
  const spent = await eventually(() => table.blocked.shift());
  assert.deepEqual([spent.after, spent.againInMs], ["game-1", undefined]);
  assert.deepEqual(ids(table), [FIRST, RESCUE]);
  assert.deepEqual(table.deliveries()[1].payload.data, decision("game-1"));
  spent.reply(decision("game-2"));
  assert.ok((await eventually(() => table.blocked.shift())).againInMs > 350_000);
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
  events.subscription.refreshBefore = new Date(0).toISOString();
  open.reply(decision("game-1"));
  await new Promise((done) => setTimeout(done, 30));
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
  const tool = await rpc("tools/call", {
    name: "answer",
    arguments: { prompt: "game-1", answer: { type: "pass" } },
  });
  assert.equal(tool.result.isError, false);
  assert.deepEqual(JSON.parse(tool.result.content[0].text).echoed, {
    command: "answer",
    prompt: "game-1",
    output: { type: "pass" },
    waitMs: 25_000,
    brief: false,
  });
  assert.equal(
    (await rpc("tools/call", { name: "wait", arguments: { timeoutSeconds: 51 } })).error.code,
    -32602,
  );
  assert.equal((await post({ jsonrpc: "2.0", method: "notifications/initialized" })).status, 202);
  assert.equal((await post({}, { origin: "https://evil.example" })).status, 403);
  assert.equal((await fetch(`${base}/healthz`)).status, 200);
});
