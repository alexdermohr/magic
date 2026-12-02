import test from "node:test";
import assert from "node:assert/strict";
import { classifyEnd, observeEnd, progressKey, browsingDialog } from "./four-player-ui-driver.mjs";

const board = {
  gameOver: true,
  winnerId: "p2",
  players: [
    { id: "p0", life: 0, status: "lost" },
    { id: "p1", life: 22, status: "lost" },
    { id: "p2", life: 29, status: "playing" },
    { id: "p3", life: 0, status: "lost" },
  ],
};
const valid = {
  board,
  prompt: { type: "gameOver" },
  events: ["game:over"],
  failures: [],
  loopGuards: [],
};
test("natural requires final local board, prompt and engine completion", () => {
  assert.equal(classifyEnd(valid), "natural");
  assert.equal(classifyEnd({ ...valid, events: [] }), "pending");
  assert.equal(classifyEnd({ ...valid, prompt: { type: "chooseAction" } }), "pending");
  assert.equal(classifyEnd({ ...valid, board: { ...board, gameOver: false } }), "inconsistent");
  assert.equal(classifyEnd({ ...valid, board: { ...board, winnerId: null } }), "inconclusive");
  assert.equal(
    classifyEnd({ ...valid, board: { ...board, players: board.players.slice(1) } }),
    "inconsistent",
  );
});
test("waits for terminal evidence in either order without issuing another action", () => {
  const live = {
    ...valid,
    board: { ...board, gameOver: false },
    events: [],
    prompt: { type: "chooseAction" },
  };
  assert.deepEqual(observeEnd(live, null, 100), { outcome: "playing", since: null });
  for (const first of [
    { ...live, events: ["game:over"] },
    { ...live, prompt: valid.prompt },
    { ...live, board },
  ]) {
    const waiting = observeEnd(first, null, 100);
    assert.equal(waiting.outcome, "settling");
    assert.equal(waiting.since, 100);
    const intermediate = { ...valid, board: live.board };
    assert.equal(observeEnd(intermediate, waiting.since, 200).outcome, "settling");
    assert.equal(observeEnd(valid, waiting.since, 300).outcome, "natural");
    assert.equal(observeEnd(intermediate, waiting.since, 10100).outcome, "terminal-timeout");
    assert.equal(observeEnd(live, waiting.since, 10100).outcome, "terminal-timeout");
    assert.equal(
      observeEnd({ ...intermediate, failures: ["worker error"] }, waiting.since, 200).outcome,
      "failed",
    );
    assert.equal(
      observeEnd({ ...intermediate, loopGuards: ["loop guard"] }, waiting.since, 200).outcome,
      "loop-guard",
    );
  }
  assert.equal(
    observeEnd({ ...valid, board: { ...board, winnerId: null } }, 100, 10100).outcome,
    "terminal-timeout",
  );
});

test("crashes, forced endings and loop guard cannot pass", () => {
  for (const event of ["forge:engine_crash", "game:forced_end", "game:error"])
    assert.equal(classifyEnd({ ...valid, events: [event, "game:over"] }), "failed");
  assert.equal(classifyEnd({ ...valid, failures: ["worker error"] }), "failed");
  assert.equal(classifyEnd({ ...valid, loopGuards: ["loop guard"] }), "loop-guard");
});
test("progress ignores checkpoint churn but sees turns and elimination", () => {
  const s = { promptId: 1, type: "chooseAction", board: { ...board, turn: 5 }, hand: 7 };
  assert.equal(progressKey(s), progressKey({ ...s, board: { ...s.board, checkpointId: 3 } }));
  assert.notEqual(progressKey(s), progressKey({ ...s, board: { ...s.board, turn: 6 } }));
  assert.notEqual(
    progressKey(s),
    progressKey({
      ...s,
      board: {
        ...s.board,
        players: s.board.players.map((p) => (p.id === "p1" ? { ...p, status: "playing" } : p)),
      },
    }),
  );
});
test("dismiss only recognizable browsing or inspection dialogs", () => {
  assert.equal(browsingDialog("Brewy bot 3's Command Zone", null, true), true);
  assert.equal(browsingDialog("Your Graveyard", null, true), true);
  assert.equal(
    browsingDialog("Anowon, the Ruin Thief", "Inspect Anowon, the Ruin Thief", true),
    true,
  );
  for (const title of ["Choose cards", "Choose a target", "Fight!", "Game over"])
    assert.equal(browsingDialog(title, null, true), false);
  assert.equal(browsingDialog("Your Command Zone", null, false), false);
  assert.equal(browsingDialog("Choose cards", "Inspect Anowon, the Ruin Thief", true), false);
});
