/**
 * Small, local-only event history for Safari/PWA lifecycle failures.
 * No deck names, card identities, prompts, secrets or server requests.
 * The persistent active flag distinguishes a frozen document from a page reload.
 */
const KEY = "manabrew.offlineResumeDiagnostics.v1";
const ACTIVE_TAB_KEY = `${KEY}:active-tab-game`;
const CAPACITY = 32;
const instanceId =
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : String(Date.now());

export type OfflineResumeEvent =
  | "document_start"
  | "document_restarted_with_active_game"
  | "offline_game_started"
  | "offline_game_ended"
  | "offline_start_requested"
  | "offline_start_acknowledged"
  | "offline_start_failed"
  | "offline_launch_cancelled"
  | "offline_end_requested"
  | "offline_release_observed"
  | "offline_worker_created"
  | "offline_worker_selected"
  | "offline_engine_ready"
  | "app_hidden"
  | "app_visible"
  | "pagehide"
  | "pageshow"
  | "engine_worker_error"
  | "engine_forced_end"
  | "seat_reader_restarted";

interface LifecycleEntry {
  at: string;
  event: OfflineResumeEvent;
  instanceId: string;
  reason?: string;
  clientBuild?: string;
  selectedRelease?: string;
  forgeWorkerAsset?: string;
}

interface LifecycleLog {
  version: 1;
  activeOfflineGame: boolean;
  events: LifecycleEntry[];
}

function tabHasActiveOfflineGame(): boolean {
  try {
    return sessionStorage.getItem(ACTIVE_TAB_KEY) === "true";
  } catch {
    return false;
  }
}

function recordTabActiveOfflineGame(active: boolean): void {
  try {
    sessionStorage.setItem(ACTIVE_TAB_KEY, String(active));
  } catch {
    return;
  }
}

const SAFE_REASONS = new Set([
  "worker_error",
  "message_error",
  "no_heartbeat_after_foreground",
  "no_heartbeat_while_visible",
  "bfcache",
  "navigation",
  "unknown",
  "startup_abort",
  "startup_timeout",
  "wasm_compile_error",
  "release_mismatch",
  "worker_terminated",
  "ownership_conflict",
  "launch_pending",
  "active_game",
  "route_cleanup",
  "cancelled",
]);

function safeBuildAsset(value: string): string | undefined {
  try {
    const url = new URL(value, document.baseURI);
    if (url.origin !== location.origin) return undefined;
    const file = url.pathname.split("/").pop() ?? "";
    return /^[a-zA-Z0-9_.-]+-[a-zA-Z0-9_-]{6,}\.js$/.test(file) && file.length <= 160
      ? file
      : undefined;
  } catch {
    return undefined;
  }
}
const clientBuild =
  typeof document === "undefined"
    ? undefined
    : safeBuildAsset(
        document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.src ?? "",
      );
let selectedRelease: string | undefined;
let forgeWorkerAsset: string | undefined;

export function offlineDiagnosticIdentity() {
  return { clientBuild, selectedRelease, forgeWorkerAsset };
}

export function noteOfflineSelectedRelease(value: string): void {
  if (!/^[a-f0-9]{20,64}$/.test(value) || selectedRelease === value) return;
  selectedRelease = value;
  noteOfflineResumeEvent("offline_release_observed");
}

export function noteOfflineWorkerAsset(
  value: string,
  event: "offline_worker_created" | "offline_worker_selected" = "offline_worker_created",
): void {
  if (!tabHasActiveOfflineGame()) return;
  forgeWorkerAsset = safeBuildAsset(value);
  noteOfflineResumeEvent(event);
}

export function classifyOfflineStartupFailure(error: unknown): string {
  if (!(error instanceof Error)) return "unknown";
  if (error.name === "AbortError" || error.message === "Game ended before startup completed.")
    return "startup_abort";
  if (error.message === "engine did not start in time") return "startup_timeout";
  if (
    error.name === "CompileError" ||
    error.message.startsWith("WebAssembly.Module doesn't parse at byte ")
  )
    return "wasm_compile_error";
  if (error.message === "Offline release mismatch; opening the repair installer.")
    return "release_mismatch";
  if (error.message === "Game worker terminated.") return "worker_terminated";
  if (
    error.message ===
      "A previous game or another tab still owns the Forge save; finish closing it or reopen Manabrew." ||
    error.message === "Finish the current Forge game first." ||
    error.message === "A saved Forge game is still present. Resume it or use the offline setup to save the checkpoint and start a new game."
  )
    return "ownership_conflict";
  return "unknown";
}

function read(): LifecycleLog | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    if (typeof value !== "object" || value === null) return null;
    const candidate = value as Partial<LifecycleLog>;
    if (
      candidate.version !== 1 ||
      typeof candidate.activeOfflineGame !== "boolean" ||
      !Array.isArray(candidate.events)
    )
      return null;
    return {
      version: 1,
      activeOfflineGame: candidate.activeOfflineGame,
      events: candidate.events.slice(-CAPACITY),
    };
  } catch {
    return null;
  }
}

export function noteOfflineResumeEvent(
  event: OfflineResumeEvent,
  active?: boolean,
  reason?: string,
): void {
  if (typeof localStorage === "undefined") return;
  try {
    const previous = read();
    const tabActive = active ?? tabHasActiveOfflineGame();
    if (active !== undefined) recordTabActiveOfflineGame(active);
    if (event === "offline_start_requested") forgeWorkerAsset = undefined;
    const entry: LifecycleEntry = {
      at: new Date().toISOString(),
      event,
      instanceId,
      ...offlineDiagnosticIdentity(),
      ...(reason && SAFE_REASONS.has(reason) ? { reason } : {}),
    };
    const log: LifecycleLog = {
      version: 1,
      activeOfflineGame: tabActive,
      events: [...(previous?.events ?? []), entry].slice(-CAPACITY),
    };
    localStorage.setItem(KEY, JSON.stringify(log));
  } catch {
    // Diagnostics must never affect the running game, even with storage blocked.
  }
}

export function beginOfflineResumeDiagnostics(): () => void {
  const interrupted = tabHasActiveOfflineGame();
  noteOfflineResumeEvent(
    interrupted ? "document_restarted_with_active_game" : "document_start",
    false,
  );

  const visibility = () => noteOfflineResumeEvent(document.hidden ? "app_hidden" : "app_visible");
  const pagehide = (event: PageTransitionEvent) =>
    noteOfflineResumeEvent("pagehide", undefined, event.persisted ? "bfcache" : "navigation");
  const pageshow = (event: PageTransitionEvent) =>
    noteOfflineResumeEvent("pageshow", undefined, event.persisted ? "bfcache" : "navigation");
  document.addEventListener("visibilitychange", visibility);
  window.addEventListener("pagehide", pagehide);
  window.addEventListener("pageshow", pageshow);
  return () => {
    document.removeEventListener("visibilitychange", visibility);
    window.removeEventListener("pagehide", pagehide);
    window.removeEventListener("pageshow", pageshow);
  };
}

export function offlineResumeDiagnosticReport(): string {
  return JSON.stringify(
    {
      ...(read() ?? { version: 1, activeOfflineGame: false, events: [] }),
      activeOfflineGame: tabHasActiveOfflineGame(),
      generatedAt: new Date().toISOString(),
      identity: offlineDiagnosticIdentity(),
      scope: "local-lifecycle-only",
    },
    null,
    2,
  );
}

/**
 * One line for bug reports: document restarts during a game, and how the
 * latest offline start split into worker, engine boot and game setup.
 */
export function offlineLifecycleSummary(): string | null {
  const events = read()?.events ?? [];
  const restarts = events.filter((entry) => entry.event === "document_restarted_with_active_game");
  let start = -1;
  for (let i = events.length - 1; i >= 0 && start < 0; i--)
    if (events[i].event === "offline_start_requested") start = i;
  const parts: string[] = [];
  if (restarts.length)
    parts.push(`Restarted during game: ${restarts.length}× (last ${restarts.at(-1)!.at})`);
  if (start >= 0) {
    const t0 = Date.parse(events[start].at);
    const after = (event: OfflineResumeEvent) => {
      const hit = events.slice(start + 1).find((entry) => entry.event === event);
      return hit ? `${Date.parse(hit.at) - t0} ms` : "–";
    };
    parts.push(
      `Last offline start: worker ${after("offline_worker_created")}, engine ready ${after(
        "offline_engine_ready",
      )}, game ready ${after("offline_start_acknowledged")}`,
    );
  }
  return parts.length ? parts.join(" · ") : null;
}
