const KEY = "manabrew.activeMultiplayerGame";

export interface ActiveGameSession {
  roomId: string;
  gameId: string;
  gauntletId?: string;
  isHost: boolean;
  spectator?: boolean;
  username: string;
  ownsForgeHost?: boolean;
  reconnectTimeoutS?: number;
  relayHost?: string;
  relayPort?: number;
  relayPassword?: string;
}

export function armActiveGameSession(session: ActiveGameSession): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(session));
  } catch {
    // ignore
  }
}

export function peekActiveGameSession(): ActiveGameSession | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    return JSON.parse(raw) as ActiveGameSession;
  } catch {
    return null;
  }
}

export function clearActiveGameSession(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // ignore
  }
}

const sessionAtPageLoad = peekActiveGameSession();
let abandonmentPending = false;

export function activeGameSessionAtPageLoad(): ActiveGameSession | null {
  return sessionAtPageLoad;
}

export function isActiveGameSessionAtPageLoadCurrent(): boolean {
  const current = peekActiveGameSession();
  return (
    sessionAtPageLoad !== null &&
    current?.roomId === sessionAtPageLoad.roomId &&
    current.gameId === sessionAtPageLoad.gameId
  );
}

// A remote guest's original seat is the first connection target after a
// reload. Do not apply a stale marker to a replacement game or to an explicit
// abandonment, and leave desktop-owned and host recovery to their own paths.
export function remoteGuestResumeAtPageLoad(): ActiveGameSession | null {
  const session = sessionAtPageLoad;
  if (!session || abandonmentPending || !isActiveGameSessionAtPageLoadCurrent()) return null;
  if (session.isHost || session.ownsForgeHost || session.relayHost) return null;
  return session;
}

export function beginActiveGameSessionAbandonment(): void {
  abandonmentPending = true;
}

export function endActiveGameSessionAbandonment(): void {
  abandonmentPending = false;
}

export function isActiveGameSessionAbandonmentPending(): boolean {
  return abandonmentPending;
}
