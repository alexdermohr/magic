import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const driver = fileURLToPath(new URL("./forge-wasm-game.mjs", import.meta.url));

function run(mode, games = 1) {
  const dir = mkdtempSync(join(tmpdir(), "forge-bench-test-"));
  try {
    writeFileSync(join(dir, "package.json"), '{"type":"module"}');
    writeFileSync(join(dir, "forgeharness.js.wasm"), "");
    writeFileSync(join(dir, "node.js"), `
      import assert from "node:assert/strict";
      export const VERSION = "test";
      export const BUILD_COMMIT = "test";
      export async function createForgeEngine(options) {
        return {
          async startGame(args) {
            assert.equal(args.forgeAi, true, "must request internal Forge AI");
            assert.equal(args.opponentDecks.length, 3);
            const prompt = { promptId: "dice", input: { type: "diceRolled" } };
            switch (process.env.BENCH_FIXTURE) {
              case "remote":
                options.onPrompt(prompt, "player-3");
                return;
              case "error":
                options.onError(new Error("seat failure"), "player-3");
                return;
              case "forced":
                options.onEvent("game:forced_end", { reason: "worker_error" });
                return;
              case "harness-error":
                options.onEvent("forge:log", { text: "[mana-brew] interactive game error: fixture" });
                return;
              case "unsupported":
                options.onPrompt({ ...prompt, input: { type: "newPrompt" } });
                return;
            }
            options.onPrompt(prompt);
            options.onState({ gameView: { turn: 8, gameOver: true, winnerId: "player-2" } });
            options.onPrompt({ promptId: "end", input: { type: "gameOver" } });
            options.onEvent("game:over", {});
          },
          respond(id, action, slot) {
            assert.equal(id, "dice");
            assert.deepEqual(action, { type: "diceRolled", output: { type: "diceRolledAcknowledged" } });
            assert.equal(slot, undefined);
          },
          directive() { throw new Error("benchmark must not concede on error"); },
        };
      }
    `);
    const out = join(dir, "game.jsonl");
    const result = spawnSync(process.execPath, [
      driver, "--engine", dir, "--seats", "4", "--games", String(games),
      "--timeout", "5", "--out", out,
    ], { env: { ...process.env, BENCH_FIXTURE: mode }, encoding: "utf8", timeout: 10000 });
    assert.ifError(result.error);
    const rows = readFileSync(out, "utf8").trim().split("\n").map(JSON.parse);
    return { status: result.status, rows, stderr: result.stderr };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("requests Forge AI, handles the local dice prompt, and records natural endings", () => {
  const r = run("natural", 2);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.rows[0].forgeAi, true);
  const ends = r.rows.filter((row) => row.ev === "end");
  assert.equal(ends.length, 2);
  for (const end of ends) {
    assert.equal(end.why, "game:over");
    assert.equal(end.winnerId, "player-2");
    assert.equal(end.terminalViewObserved, true);
  }
});

for (const [mode, why] of [
  ["remote", "unexpected_remote_prompt"],
  ["error", "engine_error"],
  ["forced", "game:forced_end"],
  ["harness-error", "engine_error"],
  ["unsupported", "unhandled_prompt_or_loop"],
]) {
  test(`rejects ${mode} instead of reporting a natural game`, () => {
    const r = run(mode);
    assert.equal(r.status, 1, r.stderr);
    const ends = r.rows.filter((row) => row.ev === "end");
    assert.equal(ends.length, 1);
    assert.equal(ends[0].why, why);
    if (mode === "remote") assert.equal(ends[0].slot, "player-3");
    if (mode === "error") assert.equal(ends[0].error, "seat failure");
  });
}
