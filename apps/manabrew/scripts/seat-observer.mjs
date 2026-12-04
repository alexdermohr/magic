// Test-only, passive observer of frames actually delivered to the human seat.
// Keep compatibility with historical releases whose reader posted JSON strings.
// The new notification worker posts null; inspect the buffer synchronously
// before the application's listener acknowledges it. Never write/ACK anything.
export function seatObserverInit(init) {
  return `const observeSeatReader = (${observeSeatReader.toString()})(); (${init.toString()})();`;
}

export function observeSeatReader() {
  const states = new WeakMap();
  return function attach(worker, callback) {
    let buffer, state;
    const post = worker.postMessage.bind(worker);
    worker.postMessage = (data, ...rest) => {
      if (data?.buffer instanceof SharedArrayBuffer && data.buffer.byteLength === 256 * 1024) {
        buffer = data.buffer;
        state = states.get(buffer);
        if (!state) {
          state = { decoder: new TextDecoder(), received: "" };
          states.set(buffer, state);
        }
      }
      return post(data, ...rest);
    };
    worker.addEventListener("message", (event) => {
      try {
        if (typeof event.data === "string" && event.data.startsWith("{")) {
          callback(JSON.parse(event.data));
          return;
        }
        if (event.data !== null || !buffer || !state) return;
        const signal = new Int32Array(buffer, 0, 2);
        const kind = Atomics.load(signal, 0);
        const length = Atomics.load(signal, 1);
        const data = new Uint8Array(buffer, 8);
        if ((kind !== 1 && kind !== 4) || length < 1 || length > data.length) return;
        state.received += state.decoder.decode(data.slice(0, length), { stream: kind === 4 });
        if (kind === 4) return;
        const json = state.received;
        state.received = "";
        callback(JSON.parse(json));
      } catch {
        // Observations must never interrupt the real application listener.
      }
    });
  };
}
