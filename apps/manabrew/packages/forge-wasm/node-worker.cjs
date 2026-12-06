/**
 * Runs `forge-engine.worker.js` on a Node worker thread.
 *
 * That file and the generated launcher are classic scripts written for a web
 * worker: they read `self`, call `postMessage` bare, and load each other with
 * `importScripts`. This supplies all three, then evaluates them as scripts.
 *
 * They cannot be `require`d. Both are `.js` inside a `"type": "module"`
 * package, so Node parses them as ESM, and the launcher needs the CommonJS
 * `require` and `__filename` in scope: that is how it finds `fs` to read the
 * WebAssembly module, and how it locates itself.
 */
const fs = require("fs");
const path = require("path");
const { parentPort, workerData, Worker } = require("worker_threads");

const workerScript = workerData.workerScript;

function runScript(file) {
  const code = fs.readFileSync(file, "utf8");
  const script = new Function("require", "__filename", "__dirname", code);
  script(require, file, path.dirname(file));
}

globalThis.self = globalThis;
const events = new EventTarget();
globalThis.addEventListener = events.addEventListener.bind(events);
globalThis.removeEventListener = events.removeEventListener.bind(events);
process.on("unhandledRejection", (reason, promise) => {
  const event = new Event("unhandledrejection", { cancelable: true });
  Object.defineProperties(event, { reason: { value: reason }, promise: { value: promise } });
  if (events.dispatchEvent(event)) throw reason;
});
globalThis.location = { href: workerScript };
globalThis.Worker = class {
  constructor(script) {
    this.worker = new Worker(__filename, {
      workerData: { workerScript: script },
      argv: ["--serve"],
    });
    this.worker.on("message", (data) => this.onmessage?.({ data }));
    this.terminated = false;
    let failed = false;
    const fail = (error) => {
      if (this.terminated || failed) return;
      failed = true;
      const event = new Event("error", { cancelable: true });
      Object.defineProperties(event, {
        message: { value: error instanceof Error ? error.message : String(error) },
        error: { value: error },
      });
      this.onerror?.(event);
      if (!event.defaultPrevented) throw error;
    };
    this.worker.on("error", fail);
    this.worker.on("exit", (code) =>
      fail(new Error(`Forge child worker exited unexpectedly (code ${code}).`)),
    );
  }
  postMessage(message) {
    this.worker.postMessage(message);
  }
  terminate() {
    this.terminated = true;
    void this.worker.terminate();
  }
};
globalThis.postMessage = (message) => parentPort.postMessage(message);
globalThis.importScripts = (location) => {
  const file = location.startsWith("file:") ? new URL(location).pathname : location;
  runScript(path.resolve(path.dirname(workerScript), file));
};

parentPort.on("message", (message) => {
  if (typeof globalThis.onmessage === "function") globalThis.onmessage({ data: message });
});

runScript(workerScript);
