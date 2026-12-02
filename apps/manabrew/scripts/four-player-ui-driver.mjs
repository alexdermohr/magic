export function classifyEnd({ prompt, board, events, failures, loopGuards }) {
  if (
    failures.length ||
    events.includes("forge:engine_crash") ||
    events.includes("game:forced_end") ||
    events.includes("game:error")
  )
    return "failed";
  if (loopGuards.length) return "loop-guard";
  if (!events.includes("game:over") || prompt?.type !== "gameOver") return "pending";
  if (!board?.gameOver || board.players?.length !== 4) return "inconsistent";
  const winner = board.players.find((p) => p.id === board.winnerId);
  if (
    !winner ||
    winner.status !== "playing" ||
    board.players.filter((p) => p.status === "lost").length !== 3
  )
    return "inconclusive";
  return "natural";
}

export function observeEnd(state, since, now, graceMs = 10000) {
  const classification = classifyEnd(state);
  if (["failed", "loop-guard", "natural"].includes(classification))
    return { outcome: classification, since };
  const terminalEvidence =
    since !== null ||
    state.board?.gameOver ||
    state.prompt?.type === "gameOver" ||
    state.events.includes("game:over");
  if (!terminalEvidence) return { outcome: "playing", since: null };
  const started = since ?? now;
  return {
    outcome: now - started >= graceMs ? "terminal-timeout" : "settling",
    since: started,
    classification,
  };
}

export function progressKey(s) {
  const b = s.board;
  return JSON.stringify([
    s.promptId,
    s.type,
    b?.turn,
    b?.step,
    b?.activePlayerId,
    b?.players?.map((p) => [p.id, p.life, p.status]),
    b?.gameOver,
    b?.winnerId,
    s.hand,
  ]);
}

export function browsingDialog(title, inspectorLabel, hasClose) {
  return (
    hasClose &&
    ((!!title && inspectorLabel === "Inspect " + title) ||
      /^(?:Your|(?:Brewy bot(?: \d+)?|Forge AI|Forge bot(?: \d+)?)'s) (?:Command Zone|Graveyard|Exile|Library)$/.test(
        title,
      ))
  );
}
