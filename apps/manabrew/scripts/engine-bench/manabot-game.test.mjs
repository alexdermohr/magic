import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const driver = fileURLToPath(new URL("./manabot-game.mjs", import.meta.url));

function run(mode) {
  const dir = mkdtempSync(join(tmpdir(), "manabot-bench-latency-"));
  try {
    writeFileSync(join(dir, "package.json"), '{"type":"module"}');
    writeFileSync(join(dir, "forgeharness.js.wasm"), "");
    writeFileSync(join(dir, "wasm_bg.wasm"), "");
    writeFileSync(join(dir, "deck.json"), JSON.stringify({
      label: "Fixture", format: "commander", commander: "Ghalta, Primal Hunger",
      cards: [{ name: "Forest", count: 99 }, { name: "Ghalta, Primal Hunger", count: 1 }],
    }));
    writeFileSync(join(dir, "wasm.js"), `
      export default async function initialize() {}
      export class WasmManabot {
        decide(raw) {
          const prompt = JSON.parse(raw);
          if (prompt.input.type === "gameOver") throw new Error("terminal notification must not request bot action");
          return JSON.stringify({ type: "chooseAction", output: { type: "pass" } });
        }
        free() {}
      }
    `);
    writeFileSync(join(dir, "node.js"), `
      import assert from "node:assert/strict";
      export async function createForgeEngine(options) {
        const responses = [];
        return {
          async startMultiplayerGame() {
            const prompt = { promptId: 1, input: { type: "chooseAction", actions: [] } };
            options.onPrompt(prompt);
            options.onPrompt({ ...prompt, promptId: 2 });
            assert.deepEqual(responses, [1, 2]);
            options.onState({ gameView: {
              turn: 8, gameOver: true, winnerId: "player-1", players: [],
            }});
            if (process.env.BENCH_FIXTURE === "broadcast") {
              for (let seat = 0; seat < 4; seat++) {
                options.onPrompt({ promptId: 3 + seat, input: { type: "gameOver" } },
                  seat === 0 ? undefined : "player-" + seat);
              }
            }
            options.onEvent("game:over", {});
            assert.deepEqual(responses, [1, 2]);
          },
          respond(id) { responses.push(id); },
          dispose() {},
        };
      }
    `);
    const out = join(dir, "game.json");
    const result = spawnSync(process.execPath, [
      driver, "--engine", dir, "--wasm", dir, "--decks",
      Array(4).fill(join(dir, "deck.json")).join(","),
      "--timeout", "5", "--out", out,
    ], { env: { ...process.env, BENCH_FIXTURE: mode }, encoding: "utf8", timeout: 10000 });
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(readFileSync(out, "utf8"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

for (const mode of ["broadcast", "event-only"]) {
  test(`one response contributes exactly one latency sample at ${mode} completion`, () => {
    const row = run(mode);
    assert.equal(row.outcome.reason, "game:over");
    assert.equal(row.winnerId, "player-1");
    assert.equal(row.latency.measurement, "answer-to-first-signal-v2");
    assert.equal(row.latency.samples, 2);
    assert.ok(Number.isInteger(row.latency.terminalMs) && row.latency.terminalMs >= 0);
    assert.equal(row.terminalPrompts.length, mode === "broadcast" ? 4 : 0);
    assert.equal(row.bot.samples, 2);
  });
}
