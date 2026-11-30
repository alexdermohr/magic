/** Waits for seat frames without polling on the main thread. */

import { SAB_SIZE, SIGNAL_PROMPT_READY, SIGNAL_PROMPT_PART } from "@forge-wasm/seat.js";
import { SEAT_READER_HEARTBEAT } from "@/lib/seatReaderProtocol";

self.onmessage = (
  event: MessageEvent<{ buffer: SharedArrayBuffer; deliveryControl: SharedArrayBuffer }>,
) => {
  const { buffer, deliveryControl } = event.data;
  if (!(buffer instanceof SharedArrayBuffer) || buffer.byteLength !== SAB_SIZE) {
    console.error(`[seat-reader] seat buffer is not a ${SAB_SIZE}-byte SharedArrayBuffer`);
    return;
  }
  if (!(deliveryControl instanceof SharedArrayBuffer) || deliveryControl.byteLength !== 4) {
    console.error("[seat-reader] invalid delivery control");
    return;
  }
  const signal = new Int32Array(buffer, 0, 2);
  const delivery = new Int32Array(deliveryControl);
  // Never returns: the seat lives until the bridge terminates this worker.
  for (;;) {
    for (;;) {
      const current = Atomics.load(signal, 0);
      if (current === SIGNAL_PROMPT_READY || current === SIGNAL_PROMPT_PART) break;
      Atomics.wait(signal, 0, current, 1_500);
      // Let the page distinguish a suspended reader from a dead one.
      self.postMessage(SEAT_READER_HEARTBEAT);
    }
    const sequence = Atomics.load(delivery, 0);
    self.postMessage(null);
    // A separate control word distinguishes an acknowledged frame from a
    // brand-new READY frame written immediately after it. Reusing signal[0]
    // for this would miss a READY->ACK->READY transition and hang the game.
    while (Atomics.load(delivery, 0) === sequence) {
      Atomics.wait(delivery, 0, sequence, 1_500);
    }
  }
};
