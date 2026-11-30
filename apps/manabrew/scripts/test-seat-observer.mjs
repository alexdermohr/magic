import test from "node:test";
import assert from "node:assert/strict";
import { observeSeatReader, seatObserverInit } from "./seat-observer.mjs";
import { createSeat, readSeatMessage, SIGNAL_PROMPT_READY, SIGNAL_PROMPT_PART } from "../packages/forge-wasm/seat.js";

class FakeWorker {
  listeners = [];
  postMessage() {}
  addEventListener(type, cb) { assert.equal(type, "message"); this.listeners.push(cb); }
  deliver(data) { for (const cb of this.listeners) cb({ data }); }
}
test("legacy messages and heartbeats", () => {
  const w = new FakeWorker(), got = [];
  observeSeatReader()(w, m => got.push(m));
  w.deliver("__manabrew_seat_reader_alive__");
  w.deliver(JSON.stringify({ kind: "prompt", prompt: { promptId: 7 } }));
  assert.deepEqual(got, [{ kind: "prompt", prompt: { promptId: 7 } }]);
});
test("fragmented notification survives reader replacement without modifying seat", () => {
  const seat = createSeat(new SharedArrayBuffer(256 * 1024));
  const observe = observeSeatReader(), got = [];
  const attach = () => {
    const w = new FakeWorker();
    observe(w, m => got.push(m));
    w.postMessage({buffer: seat.buffer});
    return w;
  };
  let w = attach();
  const prefix = '{"kind":"prompt","text":"';
  const json = prefix + "x".repeat(seat.data.length - prefix.length - 1) + '😀","prompt":{"promptId":9}}';
  const bytes = new TextEncoder().encode(json);
  assert.equal(bytes[seat.data.length - 1], 0xf0);
  function frame(chunk, signal) {
    seat.data.set(chunk);
    Atomics.store(seat.signal, 1, chunk.length);
    Atomics.store(seat.signal, 0, signal);
    const before = Buffer.from(new Uint8Array(seat.buffer));
    w.deliver(null);
    assert.deepEqual(Buffer.from(new Uint8Array(seat.buffer)), before);
    return readSeatMessage(seat);
  }
  assert.equal(frame(bytes.slice(0,seat.data.length), SIGNAL_PROMPT_PART), null);
  assert.deepEqual(got, []);
  w = attach();
  assert.equal(frame(bytes.slice(seat.data.length), SIGNAL_PROMPT_READY), json);
  assert.deepEqual(got, [JSON.parse(json)]);
  const next = '{"kind":"prompt","prompt":{"promptId":10}}';
  assert.equal(frame(new TextEncoder().encode(next), SIGNAL_PROMPT_READY), next);
  assert.deepEqual(got.at(-1), JSON.parse(next));
});
test("serialized init exposes the passive observer", () => {
  const src = seatObserverInit(() => { if(typeof observeSeatReader !== "function") throw Error("missing"); });
  new Function(src)();
});
