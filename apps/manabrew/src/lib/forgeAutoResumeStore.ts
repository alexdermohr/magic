/**
 * Private device-only Forge journal. The complete new decision prefix and
 * its verified prompt/RNG boundary are committed atomically. A killed WebKit
 * process never observes a half-written game.
 */
import type { Deck } from "@/protocol/deck";
import type { EngineKind } from "@/types/server";
import { FORGE_LAUNCHER_URL, FORGE_WASM_URL } from "@/lib/forgeWasm";

const DB_NAME = "manabrew-forge-autoresume-v1";
const META = "current";
const ENTRIES = "entries";
const KEY = "active";
const MAX_DELTA_CHARS = 3_000_000;
const MAX_REWIND_CHARS = 64_000_000;
const RECOVERY_OWNER_LOCK = "manabrew:forge-autoresume:v1:owner";

export async function acquireForgeRecoveryOwnership(): Promise<(() => Promise<void>) | null> {
  if (typeof navigator === "undefined" || !navigator.locks) return null;
  let settle!: (release: (() => Promise<void>) | null) => void;
  const acquired = new Promise<(() => Promise<void>) | null>((resolve) => { settle = resolve; });
  let unlock!: () => void;
  const held = new Promise<void>((resolve) => { unlock = resolve; });
  let request!: Promise<unknown>;
  try {
    request = navigator.locks.request(RECOVERY_OWNER_LOCK, { ifAvailable: true }, async (lock) => {
      if (!lock) {
        settle(null);
        return;
      }
      let released = false;
      settle(async () => {
        if (!released) {
          released = true;
          unlock();
        }
        await request;
      });
      await held;
    });
  } catch {
    return null;
  }
  void request.catch(() => settle(null));
  return acquired;
}


export interface ForgeRecoveryLaunch {
  deck: Deck;
  opponentDecks: Deck[] | null;
  formatId: string;
  commanderName: string | null;
  gauntletId?: string | null;
  engine: EngineKind;
  aiController: "forge";
}
export interface ForgeRecoveryEntry {
  sequence: number;
  playerIndex: number;
  prompt: { decidingPlayerId: string; [key: string]: unknown };
  action: Record<string, unknown>;
  verification: { state: string; rng: number | string };
}
export interface ForgeRecoveryDelta {
  version: 1;
  gameId: string;
  nextSequence: number;
  startRequest?: string;
  entries: ForgeRecoveryEntry[];
  prompt: ForgeRecoveryEntry["prompt"];
  verification: ForgeRecoveryEntry["verification"];
  unavailableReason?: string;
  replaceHistory?: boolean;
}
interface StoredMeta {
  version: 1;
  gameId: string;
  releaseId: string;
  launch: ForgeRecoveryLaunch;
  startRequest: string;
  nextSequence: number;
  prompt: ForgeRecoveryDelta["prompt"];
  verification: ForgeRecoveryDelta["verification"];
  updatedAt: number;
}
export interface ForgeRecoverySave {
  launch: ForgeRecoveryLaunch;
  gameId: string;
  updatedAt: number;
  replaySnapshot: {
    version: 1;
    nextSequence: number;
    journal: { version: 2; startRequest: string; entries: ForgeRecoveryEntry[] };
    prompt: ForgeRecoveryDelta["prompt"];
    verification: ForgeRecoveryDelta["verification"];
  };
}

function validWitness(value: unknown): value is ForgeRecoveryDelta["verification"] {
  if (!value || typeof value !== "object") return false;
  const obj = value as ForgeRecoveryDelta["verification"];
  return typeof obj.state === "string" && /^[a-f0-9]{64}$/.test(obj.state) &&
    typeof obj.rng === "string" && /^[0-9]+:[0-9a-f]{1,16}$/.test(obj.rng);
}

export function verifyForgeRecoveryDelta(raw: unknown, previousCount: number, initial = previousCount === 0): asserts raw is ForgeRecoveryDelta {
  if (!raw || typeof raw !== "object") throw Error("Invalid Forge recovery boundary");
  const item = raw as Partial<ForgeRecoveryDelta>;
  if (item.version !== 1 || !item.gameId ||
      !/^[A-Za-z0-9._-]{1,160}$/.test(item.gameId) ||
      !Number.isSafeInteger(item.nextSequence) ||
      !Array.isArray(item.entries) || item.entries.length > 50000 ||
      !item.prompt || typeof item.prompt.decidingPlayerId !== "string" ||
      !validWitness(item.verification) || item.unavailableReason ||
      item.nextSequence !== previousCount + item.entries.length + 1) {
    throw Error("Forge recovery boundary is invalid, stale or incomplete");
  }
  if (initial) {
    if (typeof item.startRequest !== "string" || item.startRequest.length > 1_000_000) {
      throw Error("Forge recovery start request missing");
    }
    let start: { gameId?: string; decisionJournal?: boolean; journalRewind?: boolean };
    try { start = JSON.parse(item.startRequest); } catch { throw Error("Invalid Forge recovery start JSON"); }
    if (start.gameId !== item.gameId || start.decisionJournal !== true || start.journalRewind !== true) {
      throw Error("Forge recovery game identity mismatched");
    }
  } else if (item.startRequest !== undefined) {
    throw Error("Forge recovery start changed midgame");
  }
  for (const [index, entry] of item.entries.entries()) {
    if (!entry || entry.sequence !== previousCount + index + 1 ||
        !Number.isSafeInteger(entry.playerIndex) || entry.playerIndex < 0 ||
        !entry.prompt || entry.prompt.decidingPlayerId !== "player-" + entry.playerIndex ||
        !entry.action || typeof entry.action !== "object" || !validWitness(entry.verification)) {
      throw Error("Forge recovery journal entry is malformed or reordered");
    }
  }
}

let opened: Promise<IDBDatabase> | null = null;
function openDb(): Promise<IDBDatabase> {
  if (opened) return opened;
  opened = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(Error("IndexedDB unavailable"));
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => {
      if (!r.result.objectStoreNames.contains(META)) r.result.createObjectStore(META);
      if (!r.result.objectStoreNames.contains(ENTRIES)) r.result.createObjectStore(ENTRIES);
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error ?? Error("Cannot open Forge save database"));
    r.onblocked = () => reject(Error("Other tab blocks Forge recovery storage"));
  }).catch((error) => { opened = null; throw error; });
  return opened;
}
function transact<T>(
  db: IDBDatabase,
  mode: IDBTransactionMode,
  fn: (tx: IDBTransaction, assign: (value: T) => void, fail: (error: unknown) => void) => void,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction([META, ENTRIES], mode, {
      durability: mode === "readwrite" ? "strict" : "default",
    });
    let value!: T;
    let validationError: unknown = null;
    tx.oncomplete = () => resolve(value);
    tx.onerror = () => reject(validationError ?? tx.error ?? Error("Forge save transaction failed"));
    tx.onabort = () => reject(validationError ?? tx.error ?? Error("Forge save was not committed"));
    const fail = (error: unknown) => {
      validationError = error;
      tx.abort();
    };
    try { fn(tx, (next) => { value = next; }, fail); }
    catch (error) { fail(error); }
  });
}

/** Serialize all writes; no later prompt may be overwritten by an old one. */
let writes: Promise<unknown> = Promise.resolve();

export async function waitForForgeRecoveryWrites(): Promise<void> {
  await writes.catch(() => {});
}
export function commitForgeRecoveryDelta(packet: ForgeRecoveryDelta, releaseId: string, launch: ForgeRecoveryLaunch): Promise<void> {
  const job = writes.catch(() => {}).then(async () => {
    if (!/^[a-f0-9]{20,64}$/.test(releaseId) || launch.engine !== "Forge" || launch.aiController !== "forge") {
      throw Error("Forge recovery requires a pinned local engine");
    }
    if (JSON.stringify(packet).length > (packet.replaceHistory ? MAX_REWIND_CHARS : MAX_DELTA_CHARS)) {
      throw Error("Forge recovery delta too large");
    }
    const db = await openDb();
    return transact<void>(db, "readwrite", (tx, done, fail) => {
      const meta = tx.objectStore(META);
      const journal = tx.objectStore(ENTRIES);
      const r = meta.get(KEY);
      r.onsuccess = () => {
        try {
          const previous = r.result as StoredMeta | undefined;
          const continuing = previous?.gameId === packet.gameId && previous.releaseId === releaseId;
          const replacing = packet.replaceHistory === true;
          if (replacing && previous && !continuing) throw Error("Cannot rewind another Forge game");
          const count = replacing ? 0 : continuing ? previous.nextSequence - 1 : 0;
          // A committed game can still have zero consumed decisions: its
          // first action must not be mistaken for a second initial manifest.
          verifyForgeRecoveryDelta(packet, count, !continuing || replacing);
          if (replacing && previous && previous.startRequest !== packet.startRequest) {
            throw Error("Forge rewind does not match the stored game history");
          }
          if (!continuing || replacing) journal.clear();
          for (const entry of packet.entries) journal.put(entry, entry.sequence);
          meta.put({
            version: 1, gameId: packet.gameId, releaseId,
            launch: continuing ? previous.launch : launch,
            startRequest: continuing ? previous.startRequest : packet.startRequest!,
            nextSequence: packet.nextSequence, prompt: packet.prompt,
            verification: packet.verification, updatedAt: Date.now(),
          } satisfies StoredMeta, KEY);
          done(undefined);
        } catch (error) {
          // The transaction must remain atomic. Preserve the exact validation
          // failure for test diagnosis, without logging private card content.
          fail(error);
        }
      };
    });
  });
  writes = job;
  return job as Promise<void>;
}

/**
 * Retry uncommitted boundaries with their missing prefix. The Forge JVM
 * advances its send cursor before IndexedDB has acknowledged durability:
 * sending the next boundary alone would permanently strand the saved game.
 * Only remove a prefix after a successful, atomic storage transaction.
 */
export function createForgeRecoveryCommitQueue(
  persist: (delta: ForgeRecoveryDelta) => Promise<void>,
  onError: (error: unknown) => void,
  initiallyPaused = false,
) {
  let paused = initiallyPaused;
  let pending: ForgeRecoveryDelta[] = [];
  let epoch = 0;
  let active: Promise<void> | null = null;
  let disposed = false;

  const flush = (): Promise<void> => {
    if (disposed || paused) return Promise.resolve();
    if (active) return active;
    active = (async () => {
      while (!disposed && pending.length) {
        const batchEpoch = epoch;
        const observedCount = pending.length;
        const first = pending[0]!;
        const batch: ForgeRecoveryDelta[] = [];
        let merged: ForgeRecoveryDelta | null = null;
        const limit = first.replaceHistory ? MAX_REWIND_CHARS : MAX_DELTA_CHARS;
        for (const item of pending) {
          // A rewind is itself a verified full prefix. Commit it separately
          // before appending decisions from the new timeline.
          if (first.replaceHistory && batch.length) break;
          const candidate: ForgeRecoveryDelta = {
            ...item,
            entries: [...(merged?.entries ?? []), ...item.entries],
            ...(first.startRequest === undefined ? {} : { startRequest: first.startRequest }),
            ...(first.replaceHistory ? { replaceHistory: true } : {}),
          };
          if (batch.length && JSON.stringify(candidate).length > limit) break;
          batch.push(item);
          merged = candidate;
        }
        try {
          await persist(merged!);
          if (epoch === batchEpoch) pending.splice(0, batch.length);
        } catch (error) {
          onError(error);
          // Retry on a new player decision, not continuously while IndexedDB
          // is unavailable. Older queued boundaries remain intact.
          if (epoch === batchEpoch && pending.length === observedCount) break;
        }
      }
    })().finally(() => { active = null; });
    return active;
  };

  return {
    enqueue(delta: ForgeRecoveryDelta) {
      if (disposed) return;
      if (delta.replaceHistory) {
        pending = [delta];
        epoch++;
      } else {
        pending.push(delta);
      }
      void flush();
    },
    flush,
    // A fresh start may generate seeded/automatic boundaries before its
    // first playable prompt. Never persist an abandoned pre-prompt launch.
    resume() {
      if (disposed || !paused) return;
      paused = false;
      void flush();
    },
    dispose() {
      disposed = true;
      pending = [];
    },
  };
}

export async function forgeRecoveryStoredReleaseId(): Promise<string | null> {
  await writes.catch(() => {});
  const db = await openDb();
  return transact<string | null>(db, "readonly", (tx, done) => {
    const request = tx.objectStore(META).get(KEY);
    request.onsuccess = () => {
      const saved = request.result as StoredMeta | undefined;
      done(saved?.version === 1 &&
        typeof saved.gameId === "string" &&
        typeof saved.releaseId === "string" &&
        /^[a-f0-9]{20,64}$/.test(saved.releaseId)
          ? saved.releaseId
          : null);
    };
  });
}

export async function readForgeRecoverySave(releaseId: string): Promise<ForgeRecoverySave | null> {
  await writes.catch(() => {});
  const db = await openDb();
  return transact<ForgeRecoverySave | null>(db, "readonly", (tx, done) => {
    const r = tx.objectStore(META).get(KEY);
    r.onsuccess = () => {
      const saved = r.result as StoredMeta | undefined;
      if (!saved || saved.version !== 1 || saved.releaseId !== releaseId || !validWitness(saved.verification)) {
        done(null);
        return;
      }
      const all = tx.objectStore(ENTRIES).getAll();
      all.onsuccess = () => {
        const entries = all.result as ForgeRecoveryEntry[];
        if (entries.length !== saved.nextSequence - 1 ||
            entries.some((e, i) => e.sequence !== i + 1 || !validWitness(e.verification))) {
          done(null);
          return;
        }
        done({ launch: saved.launch, gameId: saved.gameId, updatedAt: saved.updatedAt,
          replaySnapshot: {
            version: 1, nextSequence: saved.nextSequence,
            journal: { version: 2, startRequest: saved.startRequest, entries },
            prompt: saved.prompt, verification: saved.verification,
          },
        });
      };
    };
  });
}

export async function clearForgeRecoverySave(): Promise<void> {
  const job = writes.catch(() => {}).then(async () =>
    transact<void>(await openDb(), "readwrite", (tx, done) => {
      tx.objectStore(META).delete(KEY);
      tx.objectStore(ENTRIES).clear();
      done(undefined);
    }));
  writes = job;
  return job as Promise<void>;
}

/**
 * Pin replay to the WebImage actually installed in the offline cache.
 * The cache version must match the running WebImage even when the server
 * publishes a newer manifest.
 */
type InstalledForgeRelease =
  | { kind: "absent" }
  | { kind: "inconsistent" }
  | { kind: "ready"; version: string };

export async function inspectInstalledForgeRelease(workerUrl?: string): Promise<InstalledForgeRelease> {
  if (typeof caches === "undefined") return { kind: "absent" };
  const prefix = "manabrew-ipad-offline-";
  let foundReady = false;
  try {
    const cacheNames = await caches.keys();
    const selectedName = "manabrew-ipad-selected-release-v1";
    const selectedResponse = cacheNames.includes(selectedName)
      ? await (await caches.open(selectedName)).match("/selected-release")
      : null;
    const selectedVersion = await selectedResponse?.text();
    const names = cacheNames.filter((name) => name.startsWith(prefix)).reverse();
    if (selectedVersion && /^[a-f0-9]{20,64}$/.test(selectedVersion)) {
      const index = names.indexOf(prefix + selectedVersion);
      if (index >= 0) names.unshift(...names.splice(index, 1));
    }
    for (const name of names) {
      const version = name.slice(prefix.length);
      if (!/^[a-f0-9]{20,64}$/.test(version)) continue;
      const cache = await caches.open(name);
      const marker = await cache.match("/offline-ready.json");
      if (!marker) continue;
      foundReady = true;
      if (await marker.text() !== version) return { kind: "inconsistent" };
      const [index, manifestResponse] = await Promise.all([
        cache.match("/index.html"),
        cache.match("/offline-assets.json"),
      ]);
      if (!index || !manifestResponse) return { kind: "inconsistent" };
      const manifest: unknown = await manifestResponse.json();
      if (!manifest || typeof manifest !== "object") return { kind: "inconsistent" };
      const pinned = manifest as { version?: unknown; files?: unknown };
      if (pinned.version !== version || !Array.isArray(pinned.files)) return { kind: "inconsistent" };
      const urls = new Set(pinned.files.map((file) =>
        file && typeof file === "object" ? (file as { url?: unknown }).url : null));
      const required = ["/index.html", FORGE_LAUNCHER_URL, FORGE_WASM_URL];
      if (workerUrl) required.push(workerUrl);
      if (typeof document !== "undefined") {
        const script = document.querySelector<HTMLScriptElement>('script[type="module"][src]');
        if (script) {
          const url = new URL(script.src, document.baseURI);
          if (url.origin !== location.origin) return { kind: "inconsistent" };
          required.push(url.pathname);
        }
      }
      if (!required.every(url => typeof url === "string" && urls.has(url))) {
        return { kind: "inconsistent" };
      }
      // A READY marker is not a guarantee against individual cache eviction.
      if (workerUrl && !(await Promise.all(required.map(url => cache.match(url)))).every(Boolean)) {
        return { kind: "inconsistent" };
      }
      return { kind: "ready", version };
    }
  } catch {
    // Never use another release after identifying an incomplete READY cache.
    if (foundReady) return { kind: "inconsistent" };
  }
  return { kind: "absent" };
}

export async function installedForgeRecoveryReleaseId(): Promise<string | null> {
  const installed = await inspectInstalledForgeRelease();
  return installed.kind === "ready" ? installed.version : null;
}

/**
 * A regular Safari tab may run Forge without a fully prepared Home Screen
 * cache. Pin its decisions to the published manifest instead of silently
 * disabling recovery. A ready offline installation always takes precedence.
 */
export async function resolveForgeRecoveryReleaseId(): Promise<string | null> {
  const installed = await inspectInstalledForgeRelease();
  if (installed.kind === "ready") return installed.version;
  if (installed.kind === "inconsistent") return null;
  try {
    const response = await fetch("/offline-assets.json", { cache: "no-store" });
    if (!response.ok) return null;
    const manifest: unknown = await response.json();
    if (!manifest || typeof manifest !== "object") return null;
    const { version, files } = manifest as { version?: unknown; files?: unknown };
    if (typeof version !== "string" || !/^[a-f0-9]{20,64}$/.test(version) ||
        !Array.isArray(files)) return null;
    const urls = new Set(files.map((file) =>
      file && typeof file === "object" ? (file as { url?: unknown }).url : null));
    return ["/index.html", FORGE_LAUNCHER_URL, FORGE_WASM_URL].every((url) =>
      typeof url === "string" && urls.has(url)) ? version : null;
  } catch {
    return null;
  }
}

let releasePromise: Promise<string | null> | null = null;
export function forgeRecoveryReleaseId(): Promise<string | null> {
  if (!releasePromise) {
    releasePromise = resolveForgeRecoveryReleaseId().then(
      (releaseId) => {
        if (!releaseId) releasePromise = null;
        return releaseId;
      },
      (error) => {
        releasePromise = null;
        throw error;
      },
    );
  }
  return releasePromise;
}
