import assert from "node:assert/strict";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Worker } from "node:worker_threads";
import { test } from "node:test";

const adapter = new URL("./node-worker.cjs", import.meta.url);
const forge = fileURLToPath(new URL("./forge-engine.worker.js", import.meta.url));

async function fixture(
  t,
  source,
  workerScript = forge,
  childSource = 'throw new Error("child failure");',
) {
  const dir = await mkdtemp(join(tmpdir(), "forge-node-worker-"));
  const script = join(dir, "fixture.js");
  await writeFile(script, source);
  await writeFile(script + ".child", childSource);
  const worker = new Worker(adapter, {
    workerData: { workerScript: workerScript ?? script },
  });
  const messages = [];
  let failure;
  let hasFailure = false;
  let exitCode;
  let wake;
  worker.on("message", (message) => {
    messages.push(message);
    wake?.();
  });
  worker.on("error", (error) => {
    failure = error;
    hasFailure = true;
    wake?.();
  });
  worker.on("exit", (code) => {
    exitCode = code;
    wake?.();
  });
  t.after(async () => {
    await worker.terminate();
    await rm(dir, { recursive: true, force: true });
  });
  async function until(predicate, expectError = false) {
    for (;;) {
      const result = messages.find(predicate);
      if (result !== undefined) return result;
      if (hasFailure && expectError) return failure;
      // The error and message events can arrive in either order. The worker's
      // exit event is the delivery boundary: all posted messages precede it.
      // Do not discard a real onerror-handler message just because the expected
      // uncaught error reached this thread first.
      if (exitCode !== undefined) {
        if (hasFailure) throw failure;
        throw new Error(`Worker exited (${exitCode}) before the expected event`);
      }
      await new Promise((resolve) => {
        wake = resolve;
      });
    }
  }
  return { worker, script, messages, until };
}

function start(f, journalRewind = false) {
  f.worker.postMessage({
    type: "command",
    command: "start_game",
    requestId: 1,
    args: {
      forgeLauncherUrl: f.script,
      deck: { cards: [] },
      forgeAi: true,
      journalRewind,
    },
  });
  return f.until((m) => m.type === "response" && m.requestId === 1);
}

test(
  "real Node Forge worker boots and removes its rejection listener on ready",
  { timeout: 6000 },
  async (t) => {
    const f = await fixture(
      t,
      [
        'self.__forgeStartGame = () => "";',
        "self.__forgeBootResolve();",
        'setTimeout(() => Promise.reject(new Error("after-ready")), 100);',
      ].join("\n"),
    );
    assert.equal((await start(f)).payload, "game-started");
    await f.until((m) => m.event === "game:over");
    assert.equal((await f.until(() => false, true)).message, "after-ready");
  },
);

for (const [label, launcher] of [
  ["asynchronous", 'Promise.reject(new WebAssembly.CompileError("bad fixture"));'],
  ["synchronous", 'throw new WebAssembly.CompileError("bad fixture");'],
]) {
  test(
    "real Node Forge worker reports " + label + " boot failure",
    { timeout: 6000 },
    async (t) => {
      const f = await fixture(
        t,
        'setTimeout(() => Promise.reject(new Error("after-failure")), 100);\n' + launcher,
      );
      const response = await start(f);
      assert.equal(response.error, "bad fixture");
      assert.equal(response.errorName, "CompileError");
      assert.equal((await f.until(() => false, true)).message, "after-failure");
    },
  );
}

test(
  "rejection event exposes reason and promise, respects removal and cancellation",
  { timeout: 6000 },
  async (t) => {
    const f = await fixture(
      t,
      [
        'const reason = new Error("handled");',
        "let promise;",
        'const removed = () => { throw new Error("removed listener called"); };',
        'self.addEventListener("unhandledrejection", removed);',
        'self.removeEventListener("unhandledrejection", removed);',
        'self.addEventListener("unhandledrejection", (event) => {',
        "  postMessage({sameReason: event.reason === reason, samePromise: event.promise === promise, cancelable: event.cancelable});",
        "  event.preventDefault();",
        "}, { once: true });",
        "promise = Promise.reject(reason);",
        'setTimeout(() => Promise.reject(new Error("unhandled")), 100);',
      ].join("\n"),
      null,
    );
    assert.deepEqual(await f.until((m) => m.sameReason !== undefined), {
      sameReason: true,
      samePromise: true,
      cancelable: true,
    });
    assert.equal((await f.until(() => false, true)).message, "unhandled");
  },
);

test(
  "supervisor receives cancelable child error and forwards one failure",
  { timeout: 6000 },
  async (t) => {
    const f = await fixture(t, 'setImmediate(() => { throw new Error("child fixture crash"); });');
    const response = await start(f, true);
    assert.equal(response.error, "child fixture crash");
    const forced = await f.until((m) => m.event === "game:forced_end");
    assert.equal(forced.payload.message, "child fixture crash");
    assert.equal(forced.payload.name, "Error");
    assert.match(forced.payload.stack, /child fixture crash/);
    f.worker.postMessage({ type: "command", command: "end_game", requestId: 2 });
    await f.until((m) => m.requestId === 2);
    assert.equal(f.messages.filter((m) => m.event === "game:forced_end").length, 1);
  },
);

for (const handler of ["absent", "uncanceled", "canceled"]) {
  test("child worker error: " + handler, { timeout: 6000 }, async (t) => {
    const f = await fixture(
      t,
      [
        'const child = new Worker(__filename + ".child");',
        handler === "absent" ? "" : "child.onerror = (event) => {",
        handler === "absent"
          ? ""
          : "  postMessage({message: event.message, original: event.error instanceof Error, cancelable: event.cancelable});",
        handler === "canceled" ? "  event.preventDefault(); postMessage({done: true});" : "",
        handler === "absent" ? "" : "};",
        "self.onmessage = () => postMessage({alive: true});",
      ].join("\n"),
      null,
    );
    if (handler !== "absent") {
      assert.deepEqual(await f.until((m) => m.original !== undefined), {
        message: "child failure",
        original: true,
        cancelable: true,
      });
    }
    if (handler === "canceled") {
      await f.until((m) => m.done);
      f.worker.postMessage({});
      await f.until((m) => m.alive);
    } else {
      assert.equal((await f.until(() => false, true)).message, "child failure");
    }
  });
}

test(
  "non-Error child rejection preserves its reason and cancelable event",
  { timeout: 6000 },
  async (t) => {
    const f = await fixture(
      t,
      [
        'const child = new Worker(__filename + ".child");',
        "child.onerror = (event) => {",
        "  postMessage({message: event.message, original: event.error === null, cancelable: event.cancelable});",
        "  event.preventDefault();",
        "};",
        "self.onmessage = () => postMessage({alive: true});",
      ].join("\n"),
      null,
      "Promise.reject(null);",
    );
    assert.deepEqual(await f.until((m) => m.original !== undefined), {
      message: "null",
      original: true,
      cancelable: true,
    });
    f.worker.postMessage({});
    await f.until((m) => m.alive);
  },
);

test("unhandled non-Error rejection propagates to the parent", { timeout: 6000 }, async (t) => {
  const f = await fixture(t, "Promise.reject(null);", null);
  assert.equal(await f.until(() => false, true), null);
});


test("supervisor forwards a silent child exit as one failure", { timeout: 6000 }, async (t) => {
  const f = await fixture(t, 'process.exit(17);');
  const response = await start(f, true);
  assert.match(response.error, /child worker exited unexpectedly \(code 17\)/);
  const forced = await f.until((m) => m.event === "game:forced_end");
  assert.equal(forced.payload.message, response.error);
  f.worker.postMessage({ type: "command", command: "end_game", requestId: 2 });
  await f.until((m) => m.requestId === 2);
  assert.equal(f.messages.filter((m) => m.event === "game:forced_end").length, 1);
});

for (const crash of ["process.exit(17);", 'throw new Error("post-ready failure");']) {
  test("Node engine rejects pending requests and reports post-ready failure once: " + crash,
    { timeout: 6000 }, async (t) => {
      const { ForgeEngine } = await import("./node.js");
      const dir = await mkdtemp(join(tmpdir(), "forge-node-engine-loss-"));
      const workerUrl = join(dir, "worker.js");
      await writeFile(workerUrl, `postMessage({type:"event",event:"worker:init",payload:{stage:"ready"}}); self.onmessage=()=>{${crash}};`);
      const errors = [];
      const engine = new ForgeEngine({ workerUrl, onError: (error) => errors.push(error) });
      t.after(async () => { engine.dispose(); await rm(dir, { recursive: true, force: true }); });
      await engine.init();
      const request = engine.command("start_game");
      await assert.rejects(request, /exited unexpectedly|post-ready failure/);
      assert.equal(errors.length, 1);
      assert.equal(engine.pending.size, 0);
      assert.equal(engine.worker, null);
      await assert.rejects(engine.command("start_game"), /not initialised/);
      engine.dispose();
      assert.equal(errors.length, 1);
    });
}

test("Node engine rejects silent exit before ready", { timeout: 6000 }, async (t) => {
  const { ForgeEngine } = await import("./node.js");
  const dir = await mkdtemp(join(tmpdir(), "forge-node-engine-start-loss-"));
  const workerUrl = join(dir, "worker.js");
  await writeFile(workerUrl, "process.exit(0);");
  const errors = [];
  const engine = new ForgeEngine({ workerUrl, onError: (error) => errors.push(error) });
  t.after(async () => { engine.dispose(); await rm(dir, { recursive: true, force: true }); });
  await assert.rejects(engine.init(), /exited unexpectedly \(code 0\)/);
  assert.equal(engine.worker, null);
  assert.equal(errors.length, 0);
});

test("explicit Node engine disposal does not report a worker failure", { timeout: 6000 }, async (t) => {
  const { ForgeEngine } = await import("./node.js");
  const dir = await mkdtemp(join(tmpdir(), "forge-node-engine-dispose-"));
  const workerUrl = join(dir, "worker.js");
  await writeFile(workerUrl, 'postMessage({type:"event",event:"worker:init",payload:{stage:"ready"}});');
  const errors = [];
  const engine = new ForgeEngine({ workerUrl, onError: (error) => errors.push(error) });
  t.after(async () => { engine.dispose(); await rm(dir, { recursive: true, force: true }); });
  await engine.init();
  engine.dispose();
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(errors.length, 0);
});
