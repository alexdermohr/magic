import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";

const pause = () => new Promise((resolve) => setTimeout(resolve, 5));

export function harness({ java = "java", jar, forgeHome, sessionId, javaOptions = [], native }) {
  const child = spawn(
    native || java,
    native
      ? ["--forge-engine-worker", forgeHome]
      : [
          "-Xmx1g",
          ...javaOptions,
          "-cp",
          jar,
          "forge.harness.Main",
          "--interactive-server",
          "--forge-home",
          forgeHome,
        ],
    { stdio: ["pipe", "pipe", "pipe"] },
  );
  let pending,
    terminalError,
    stderr = "";
  function fail(error) {
    terminalError ??= error;
    const current = pending;
    pending = null;
    if (current) {
      clearTimeout(current.timer);
      current.reject(terminalError);
    }
  }
  child.stderr.on("data", (bytes) => {
    stderr = (stderr + bytes).slice(-8192);
  });
  const lines = createInterface({ input: child.stdout });
  lines.on("line", (line) => {
    if (!pending) return;
    let response;
    try {
      response = JSON.parse(line);
    } catch {
      return;
    }
    if (typeof response.ok !== "boolean") return;
    const current = pending;
    pending = null;
    clearTimeout(current.timer);
    if (response.ok) current.resolve(response.result);
    else current.reject(new Error(response.error));
  });
  child.on("error", fail);
  child.stdin.on("error", fail);
  child.on("exit", (code, signal) => fail(new Error(`harness exited ${code ?? signal}: ${stderr}`)));
  return {
    call(command, extra = {}) {
      if (terminalError) return Promise.reject(terminalError);
      assert(!pending, "serialize harness calls");
      return new Promise((resolve, reject) => {
        const timer = setTimeout(
          () => {
            fail(new Error(`timeout in ${command}: ${stderr}`));
            child.kill("SIGKILL");
          },
          60_000,
        );
        pending = { resolve, reject, timer };
        child.stdin.write(JSON.stringify({ command, sessionId, ...extra }) + "\n");
      });
    },
    async prompt(after) {
      const deadline = performance.now() + 30_000;
      while (performance.now() < deadline) {
        const raw = await this.call("getPrompt", { playerIndex: 0 });
        if (raw) {
          const prompt = JSON.parse(raw);
          if (prompt.promptId !== after) return prompt;
        }
        await this.call("getGameOver");
        await pause();
      }
      throw new Error("next prompt did not arrive");
    },
    async consumed() {
      const deadline = performance.now() + 10_000;
      while (performance.now() < deadline) {
        const batch = await this.drain();
        if (batch) return batch;
        await pause();
      }
      throw new Error("consumed decision did not arrive");
    },
    async drain() {
      const raw = await this.call("drainDecisionJournal");
      return raw ? JSON.parse(raw) : null;
    },
    async waitForExit() {
      if (child.pid !== undefined && child.exitCode === null && child.signalCode === null) {
        await new Promise((resolve) => child.once("exit", resolve));
      }
      lines.close();
      return { code: child.exitCode, signal: child.signalCode };
    },
    async killAndWait() {
      fail(new Error("harness killed"));
      child.kill("SIGKILL");
      return this.waitForExit();
    },
    close() {
      fail(new Error("harness closed"));
      if (native) {
        child.stdin.end();
        const timer = setTimeout(() => child.kill("SIGKILL"), 2000);
        timer.unref();
        child.once("exit", () => clearTimeout(timer));
      } else {
        child.kill("SIGKILL");
      }
      lines.close();
    },
  };
}
