// Only classify evidence from the local seat and observed worker events.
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

export function browsingDialog(title, isInspector, hasClose) {
  // Never dismiss a required decision just because it has a close button.
  return (
    hasClose &&
    (isInspector ||
      /^(?:Your|(?:Brewy bot(?: \d+)?|Forge AI|Forge bot(?: \d+)?)'s) (?:Command Zone|Graveyard|Exile|Library)$/.test(
        title,
      ))
  );
}
