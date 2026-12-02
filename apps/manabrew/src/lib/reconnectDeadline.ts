export const SELF_RECONNECT_WINDOW_S = 120;

export function selfReconnectWindowS(timeoutS?: number): number {
  return typeof timeoutS === "number" && Number.isFinite(timeoutS)
    ? Math.min(24 * 60 * 60, Math.max(SELF_RECONNECT_WINDOW_S, timeoutS))
    : SELF_RECONNECT_WINDOW_S;
}

export function resumeReconnectDeadline(
  deadline: number | null,
  hiddenSince: number,
  now: number,
): number | null {
  return deadline === null ? null : deadline + Math.max(0, now - hiddenSince);
}
