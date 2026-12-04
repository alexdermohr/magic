// Node-only transport regression: real worker threads and SharedArrayBuffer,
// without compiling the full (86 MB) Forge WebImage.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { Worker } from "node:worker_threads";
import { test } from "node:test";
import {
  SAB_SIZE,
  SIGNAL_IDLE,
  SIGNAL_PROMPT_READY,
  SIGNAL_PROMPT_PART,
  SIGNAL_PROMPT_ACKNOWLEDGED,
  createSeat,
  readSeatMessage,
} from "../packages/forge-wasm/seat.js";

const HEARTBEAT = "__manabrew_seat_reader_alive__";
const script = stripTypeScriptTypes(
  readFileSync(new URL("../src/workers/seat-reader.worker.ts", import.meta.url), "utf8"),
  { mode: "strip" },
).replace(/^import .*;$/gm, "");
assert.ok(!script.includes("MessageEvent<"), "reader TypeScript types were not stripped");

function startReader(buffer, deliveryControl = new SharedArrayBuffer(4)) {
  // Execute the checked-in browser worker loop unchanged, with only its Vite
  // imports and one type annotation replaced by their compiled constants.
  const shim = [
    'const { parentPort } = require("node:worker_threads");',
    "const SAB_SIZE = 256 * 1024;",
    "const SIGNAL_PROMPT_READY = 1;",
    "const SIGNAL_PROMPT_PART = 4;",
    'const SEAT_READER_HEARTBEAT = "__manabrew_seat_reader_alive__";',
    "const self = { postMessage: (message) => parentPort.postMessage(message), onmessage: null };",
    "parentPort.on('message', (data) => self.onmessage({ data }));",
  ].join("\n");
  const worker = new Worker(shim + "\n" + script, { eval: true });
  worker.postMessage({ buffer, deliveryControl });
  return { worker, delivery: new Int32Array(deliveryControl) };
}

function writeFrame(seat, value) {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  seat.data.set(bytes);
  Atomics.store(seat.signal, 1, bytes.length);
  Atomics.store(seat.signal, 0, SIGNAL_PROMPT_READY);
  Atomics.notify(seat.signal, 0);
}

async function nextNotification(worker) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      cleanup();
      reject(new Error("no Forge seat frame was delivered"));
    }, 6000);
    function cleanup() {
      clearTimeout(timeout);
      worker.off("message", onMessage);
      worker.off("error", onError);
      worker.off("exit", onExit);
    }
    function onMessage(message) {
      if (message === HEARTBEAT) return;
      cleanup();
      assert.equal(message, null);
      resolve();
    }
    function onError(error) {
      cleanup();
      reject(error);
    }
    function onExit(code) {
      cleanup();
      reject(new Error("reader exited: " + code));
    }
    worker.on("message", onMessage);
    worker.on("error", onError);
    worker.on("exit", onExit);
  });
}

function advanceDelivery(delivery) {
  Atomics.add(delivery, 0, 1);
  Atomics.notify(delivery, 0);
}

function consume(seat, delivery) {
  const json = readSeatMessage(seat);
  advanceDelivery(delivery);
  return json;
}

test("a worker killed after notification does not consume the unread Forge prompt", async () => {
  const seat = createSeat(new SharedArrayBuffer(SAB_SIZE));
  writeFrame(seat, { kind: "prompt", promptId: 41 });
  const first = startReader(seat.buffer);
  try {
    await nextNotification(first.worker);
    // Simulate page suspension before main thread processes the queued frame.
    assert.equal(Atomics.load(seat.signal, 0), SIGNAL_PROMPT_READY);
    await first.worker.terminate();
    const replacement = startReader(seat.buffer);
    try {
      await nextNotification(replacement.worker);
      assert.deepEqual(JSON.parse(consume(seat, replacement.delivery)), {
        kind: "prompt",
        promptId: 41,
      });
      assert.equal(Atomics.load(seat.signal, 0), SIGNAL_PROMPT_ACKNOWLEDGED);
    } finally {
      await replacement.worker.terminate();
    }
  } finally {
    await first.worker.terminate();
  }
});

test("ACK->READY in the same event turn cannot eat the next frame", async () => {
  const seat = createSeat(new SharedArrayBuffer(SAB_SIZE));
  const reader = startReader(seat.buffer);
  try {
    const first = nextNotification(reader.worker);
    writeFrame(seat, { kind: "prompt", promptId: 51 });
    await first;
    // Forge can publish its next frame before the seat reader is scheduled.
    // The separate delivery sequence must still make it read prompt 52.
    const second = nextNotification(reader.worker);
    assert.deepEqual(JSON.parse(readSeatMessage(seat)), { kind: "prompt", promptId: 51 });
    writeFrame(seat, { kind: "prompt", promptId: 52 });
    advanceDelivery(reader.delivery);
    await second;
    assert.deepEqual(JSON.parse(consume(seat, reader.delivery)), { kind: "prompt", promptId: 52 });
  } finally {
    await reader.worker.terminate();
  }
});

test("idle reader announces a liveness heartbeat after its wait timeout", async () => {
  const seat = createSeat(new SharedArrayBuffer(SAB_SIZE));
  const reader = startReader(seat.buffer);
  try {
    const message = await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("seat heartbeat missing")), 5_000);
      reader.worker.on("message", (value) => {
        if (value !== HEARTBEAT) return;
        clearTimeout(timeout);
        resolve(value);
      });
      reader.worker.on("error", reject);
    });
    assert.equal(message, HEARTBEAT);
    assert.equal(Atomics.load(seat.signal, 0), SIGNAL_IDLE);
  } finally {
    await reader.worker.terminate();
  }
});

function javaSender() {
  const java = readFileSync(
    new URL(
      "../forge-harness/native/wasm-src/forge/harness/wasm/SabTransport.java",
      import.meta.url,
    ),
    "utf8",
  );
  const annotation =
    /@JS\(((?:"(?:\\.|[^"\\])*"\s*(?:\+\s*)?)+)\)\s*static native (?:boolean|void) send\(int seat, String json\);/.exec(
      java,
    );
  assert.ok(annotation, "Forge send annotation not found");
  return annotation[1]
    .match(/"(?:\\.|[^"\\])*"/g)
    .map((part) => JSON.parse(part))
    .join("");
}

function startSender(seat, messages) {
  return new Worker(
    'const { workerData, parentPort } = require("node:worker_threads");' +
      "globalThis.__mbSeats = [{sig:new Int32Array(workerData.buffer,0,2),data:new Uint8Array(workerData.buffer,8)}];" +
      "globalThis.__mbSeatOf = () => 0;" +
      'const send = new Function("seat", "json", workerData.source);' +
      'for (const json of workerData.messages) { if (send(0, json) === false) throw new Error("Forge dropped frame"); }' +
      'parentPort.postMessage("sent");',
    { eval: true, workerData: { buffer: seat.buffer, source: javaSender(), messages } },
  );
}

function waitForFrame(seat, sender) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      cleanup();
      reject(new Error("Forge frame was not published"));
    }, 3000);
    const interval = setInterval(() => {
      const current = Atomics.load(seat.signal, 0);
      if (current === 1 || current === 4) {
        cleanup();
        resolve(current);
      }
    }, 1);
    function onError(error) {
      cleanup();
      reject(error);
    }
    function cleanup() {
      clearTimeout(timeout);
      clearInterval(interval);
      sender.off("error", onError);
    }
    sender.on("error", onError);
  });
}

test("actual Forge sender preserves a multi-part UTF-8 prompt and subsequent frame", async () => {
  const seat = createSeat(new SharedArrayBuffer(SAB_SIZE));
  const prefix = '{"kind":"prompt","promptId":100,"padding":"';
  const json =
    prefix +
    "a".repeat(seat.data.length - prefix.length - 1) +
    "😀" +
    "ß".repeat(seat.data.length / 2 + 20) +
    '"}';
  const next = '{"kind":"prompt","promptId":101}';
  const bytes = new TextEncoder().encode(json);
  assert.deepEqual(
    bytes.slice(seat.data.length - 1, seat.data.length + 3),
    new TextEncoder().encode("😀"),
  );
  assert.ok(bytes.length > seat.data.length * 2);
  const sender = startSender(seat, [json, next]);
  try {
    let parts = 0;
    for (;;) {
      const signal = await waitForFrame(seat, sender);
      const message = readSeatMessage(seat);
      if (signal === 4) {
        assert.equal(message, null);
        parts++;
      } else {
        assert.equal(message, json);
        break;
      }
    }
    assert.equal(parts, 2);
    assert.equal(await waitForFrame(seat, sender), 1);
    assert.equal(readSeatMessage(seat), next);
  } finally {
    await sender.terminate();
  }
});

test("accepted UTF-8 fragments survive reader replacement, undelivered fragments are retried", async () => {
  const seat = createSeat(new SharedArrayBuffer(SAB_SIZE));
  const prefix = '{"kind":"prompt","promptId":100,"padding":"';
  const json =
    prefix +
    "a".repeat(seat.data.length - prefix.length - 1) +
    "😀" +
    "ß".repeat(seat.data.length / 2 + 20) +
    '"}';
  const next = '{"kind":"prompt","promptId":101}';
  const sender = startSender(seat, [json, next]);
  let reader = startReader(seat.buffer);
  try {
    await nextNotification(reader.worker);
    assert.equal(Atomics.load(seat.signal, 0), SIGNAL_PROMPT_PART);
    assert.equal(consume(seat, reader.delivery), null);
    await reader.worker.terminate();

    reader = startReader(seat.buffer);
    await nextNotification(reader.worker);
    assert.equal(Atomics.load(seat.signal, 0), SIGNAL_PROMPT_PART);
    const undelivered = seat.data.slice(0, Atomics.load(seat.signal, 1));
    await reader.worker.terminate();

    reader = startReader(seat.buffer);
    await nextNotification(reader.worker);
    assert.equal(Atomics.load(seat.signal, 0), SIGNAL_PROMPT_PART);
    assert.deepEqual(seat.data.slice(0, Atomics.load(seat.signal, 1)), undelivered);
    let waiting = nextNotification(reader.worker);
    assert.equal(consume(seat, reader.delivery), null);
    await waiting;
    assert.equal(Atomics.load(seat.signal, 0), SIGNAL_PROMPT_READY);
    waiting = nextNotification(reader.worker);
    assert.equal(consume(seat, reader.delivery), json);
    await waiting;
    assert.equal(consume(seat, reader.delivery), next);
  } finally {
    await reader.worker.terminate();
    await sender.terminate();
  }
});

test("raw offline and deck-matrix diagnostic readers handle partial UTF-8 frames", () => {
  for (const path of ["public/offline-setup.html", "scripts/test-ipad-deck-start-matrix.mjs"]) {
    const source = readFileSync(new URL("../" + path, import.meta.url), "utf8");
    const block =
      /const signal = new Int32Array\(data\.payload\.buffer, 0, 2\);[\s\S]*?\}, (?:35|40)\);/.exec(
        source,
      );
    assert.ok(block, path);
    const seat = createSeat(new SharedArrayBuffer(SAB_SIZE));
    const { signal, data: body } = seat;
    const encoder = new TextEncoder();
    const decoder = new TextDecoder();
    const finishCalls = [];
    const doneCalls = [];
    const sent = [];
    const stages = [];
    let callback;
    const make = new Function(
      "data",
      "setInterval",
      "finish",
      "done",
      "worker",
      "stage",
      "setTimeout",
      "endRequestId",
      "let reader, ending=false, endTimer;" + block[0] + ";return reader;",
    );
    make(
      { payload: { buffer: seat.buffer } },
      (fn) => {
        callback = fn;
        return 1;
      },
      (e) => finishCalls.push(e),
      (e) => doneCalls.push(e),
      { postMessage: (value) => sent.push(value) },
      (value) => stages.push(value),
      () => 1,
      "end-test",
    );
    function publish(bytes, kind) {
      body.set(bytes);
      Atomics.store(signal, 1, bytes.length);
      Atomics.store(signal, 0, kind);
      callback();
    }
    const prefix =
      '{"kind":"prompt","prompt":{"promptId":100,"input":{"type":"diceRolled"}},"padding":"';
    const bytes = encoder.encode(
      prefix + "a".repeat(body.length - prefix.length - 1) + "😀" + "ß".repeat(12) + '"}',
    );
    assert.deepEqual(bytes.slice(body.length - 1, body.length + 3), encoder.encode("😀"));
    publish(bytes.slice(0, body.length), SIGNAL_PROMPT_PART);
    assert.equal(Atomics.load(signal, 0), SIGNAL_PROMPT_ACKNOWLEDGED);
    assert.deepEqual(finishCalls, []);
    assert.deepEqual(doneCalls, []);
    assert.deepEqual(sent, []);
    publish(bytes.slice(body.length), SIGNAL_PROMPT_READY);
    assert.equal(Atomics.load(signal, 0), 2);
    assert.deepEqual(JSON.parse(decoder.decode(body.slice(0, Atomics.load(signal, 1)))), {
      kind: "response",
      promptId: 100,
      action: { type: "diceRolled", output: { type: "diceRolledAcknowledged" } },
    });
    publish(encoder.encode('{"kind":"state","state":{"turn":1}}'), SIGNAL_PROMPT_READY);
    assert.equal(Atomics.load(signal, 0), SIGNAL_PROMPT_ACKNOWLEDGED);
    assert.deepEqual(finishCalls, []);
    assert.deepEqual(doneCalls, []);
    publish(
      encoder.encode('{"kind":"prompt","prompt":{"promptId":101,"input":{"type":"mulligan"}}}'),
      SIGNAL_PROMPT_READY,
    );
    if (path.endsWith(".html")) {
      assert.deepEqual(finishCalls, [undefined]);
      assert.deepEqual(sent, []);
    } else {
      assert.deepEqual(stages, ["mulligan"]);
      assert.deepEqual(sent, [{ type: "command", command: "end_game", requestId: "end-test" }]);
      assert.deepEqual(doneCalls, []);
    }
  }
});
