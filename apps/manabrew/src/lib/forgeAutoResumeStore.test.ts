import { describe, expect, it, vi } from "vitest";
import { commitForgeRecoveryDelta, createForgeRecoveryCommitQueue, verifyForgeRecoveryDelta, waitForForgeRecoveryWrites, type ForgeRecoveryDelta, type ForgeRecoveryLaunch } from "./forgeAutoResumeStore";
import { FORGE_LAUNCHER_URL, FORGE_WASM_URL } from "./forgeWasm";

vi.mock("./forgeWasm", () => ({
  FORGE_LAUNCHER_URL: "/assets/test-forgeharness.js",
  FORGE_WASM_URL: "/assets/test-forgeharness.wasm",
}));

const engineFiles = [
  { url: "/index.html" }, { url: FORGE_LAUNCHER_URL }, { url: FORGE_WASM_URL },
];

const witness = { state: "a".repeat(64), rng: "123:abcdef0123456789" };
const prompt = { decidingPlayerId: "player-0", input: { type: "chooseAction" } };
const startRequest = JSON.stringify({
  gameId: "autoresume-1",
  decisionJournal: true,
  journalRewind: true,
  experimentalInternalAiReplay: true,
  players: [{ ai: false }, { ai: true }],
});
const boundary = (): ForgeRecoveryDelta => ({
  version: 1,
  gameId: "autoresume-1",
  nextSequence: 1,
  startRequest,
  entries: [],
  prompt,
  verification: witness,
});
const action = (sequence: number) => ({
  sequence,
  playerIndex: 0,
  prompt,
  action: { type: "chooseAction", output: { type: "pass" } },
  verification: witness,
});

describe("single writable Forge game across tabs", () => {
  it("holds an exclusive browser lock until explicit release", async () => {
    const { acquireForgeRecoveryOwnership } = await import("./forgeAutoResumeStore");
    let occupied = false;
    const locks = {
      request: async (_name: string, options: { ifAvailable: boolean },
        callback: (lock: { name: string } | null) => Promise<void>) => {
        expect(options.ifAvailable).toBe(true);
        if (occupied) return callback(null);
        occupied = true;
        try { await callback({ name: _name }); }
        finally { occupied = false; }
      },
    };
    vi.stubGlobal("navigator", { locks });
    try {
      const first = await acquireForgeRecoveryOwnership();
      expect(first).not.toBeNull();
      expect(await acquireForgeRecoveryOwnership()).toBeNull();
      await first!();
      expect(occupied).toBe(false);
      const second = await acquireForgeRecoveryOwnership();
      expect(second).not.toBeNull();
      await second!();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("does not enable a durable game without a cross-tab lock manager", async () => {
    const { acquireForgeRecoveryOwnership } = await import("./forgeAutoResumeStore");
    vi.stubGlobal("navigator", {});
    try {
      expect(await acquireForgeRecoveryOwnership()).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("Forge write drain", () => {
  it("waits for the existing write but does not open a second storage transaction", async () => {
    const request = { onerror: null as (() => void) | null, error: Error("storage failed") };
    const open = vi.fn(() => request);
    vi.stubGlobal("indexedDB", { open });
    try {
      const launch = { engine: "Forge", aiController: "forge" } as ForgeRecoveryLaunch;
      const write = commitForgeRecoveryDelta(boundary(), "a".repeat(20), launch);
      const rejected = expect(write).rejects.toThrow("storage failed");
      const settled = vi.fn();
      const drain = waitForForgeRecoveryWrites().then(settled);
      await Promise.resolve();
      await Promise.resolve();
      expect(open).toHaveBeenCalledTimes(1);
      expect(settled).not.toHaveBeenCalled();
      request.onerror!();
      await rejected;
      await drain;
      expect(settled).toHaveBeenCalledTimes(1);
      expect(open).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("fresh Forge checkpoint publication", () => {
  it("does not commit any startup boundaries until the first playable prompt", async () => {
    const persist = vi.fn(async (_packet: ForgeRecoveryDelta) => {});
    const queue = createForgeRecoveryCommitQueue(persist, vi.fn(), true);
    queue.enqueue(boundary());
    queue.enqueue({ ...boundary(), startRequest: undefined, nextSequence: 2, entries: [action(1)] });
    await queue.flush();
    expect(persist).not.toHaveBeenCalled();
    queue.resume();
    await queue.flush();
    expect(persist).toHaveBeenCalledTimes(1);
    expect(persist.mock.calls[0]![0]).toMatchObject({
      gameId: "autoresume-1", startRequest, nextSequence: 2, entries: [action(1)],
    });
    queue.resume();
    await queue.flush();
    expect(persist).toHaveBeenCalledTimes(1);
  });

  it("cannot publish an abandoned fresh launch after disposal", async () => {
    const persist = vi.fn(async (_packet: ForgeRecoveryDelta) => {});
    const queue = createForgeRecoveryCommitQueue(persist, vi.fn(), true);
    queue.enqueue(boundary());
    await queue.flush();
    queue.dispose();
    queue.resume();
    await queue.flush();
    expect(persist).not.toHaveBeenCalled();
  });

  it("never pauses a restored game's recovery journal by default", async () => {
    const persist = vi.fn(async (_packet: ForgeRecoveryDelta) => {});
    const queue = createForgeRecoveryCommitQueue(persist, vi.fn());
    queue.enqueue(boundary());
    await queue.flush();
    expect(persist).toHaveBeenCalledWith(boundary());
  });
});

describe("Forge offline recovery journal integrity", () => {
  it("accepts the first seeded Forge decision boundary", () => {
    expect(() => verifyForgeRecoveryDelta(boundary(), 0)).not.toThrow();
  });
  it("accepts the first consumed action after an empty committed start", () => {
    expect(() => verifyForgeRecoveryDelta({
      ...boundary(), startRequest: undefined, nextSequence: 2,
      entries: [action(1)],
    }, 0, false)).not.toThrow();
    expect(() => verifyForgeRecoveryDelta({
      ...boundary(), startRequest: undefined, nextSequence: 2,
      entries: [action(1)],
    }, 0, true)).toThrow(/start request/);
  });
  it("accepts a contiguous delta after a previously committed boundary", () => {
    expect(() => verifyForgeRecoveryDelta({
      ...boundary(), startRequest: undefined, nextSequence: 3,
      entries: [action(1), action(2)],
    }, 0)).toThrow(/start request/);
    // A delta for already committed decision 1 carries only decision 2.
    expect(() => verifyForgeRecoveryDelta({
      ...boundary(), startRequest: undefined, nextSequence: 3,
      entries: [action(2)],
    }, 1)).not.toThrow();
  });
  it("rejects missing entries and future-sequence holes", () => {
    expect(() => verifyForgeRecoveryDelta({
      ...boundary(), startRequest: undefined, nextSequence: 4,
      entries: [action(2)],
    }, 1)).toThrow(/incomplete/);
    expect(() => verifyForgeRecoveryDelta({
      ...boundary(), startRequest: undefined, nextSequence: 3,
      entries: [action(3)],
    }, 1)).toThrow(/reordered/);
  });
  it("rejects another game and unsafely unjournaled starts", () => {
    expect(() => verifyForgeRecoveryDelta({ ...boundary(), gameId: "other" }, 0)).toThrow(/identity/);
    const wrongStart = JSON.stringify({ ...JSON.parse(startRequest), journalRewind: false });
    expect(() => verifyForgeRecoveryDelta({
      ...boundary(), startRequest: wrongStart,
    }, 0)).toThrow(/identity/);
  });
  it("rejects tampered state witnesses, illegal RNG traces and player-seat mismatch", () => {
    expect(() => verifyForgeRecoveryDelta({
      ...boundary(), verification: { ...witness, rng: "unseeded" },
    }, 0)).toThrow(/invalid/);
    expect(() => verifyForgeRecoveryDelta({
      ...boundary(), verification: { ...witness, state: "corrupt" },
    }, 0)).toThrow(/invalid/);
    expect(() => verifyForgeRecoveryDelta({
      ...boundary(), startRequest: undefined, nextSequence: 2,
      entries: [{ ...action(1), prompt: { decidingPlayerId: "player-2" } }],
    }, 0)).toThrow();
  });
  it("never accepts invalidated journal delivery", () => {
    expect(() => verifyForgeRecoveryDelta({
      ...boundary(), unavailableReason: "journal delivery overflow",
    }, 0)).toThrow(/unavailable|invalid/);
  });
});

describe("installed Forge recovery release pin", () => {
  it("keeps the locally ready engine version when the server has a newer release", async () => {
    const { installedForgeRecoveryReleaseId } = await import("./forgeAutoResumeStore");
    const version = "a".repeat(20);
    const incomplete = "b".repeat(20);
    const cache = {
      match: async (key: string) => {
        if (key === "/offline-ready.json") return { text: async () => version };
        if (key === "/index.html") return { ok: true };
        if (key === "/offline-assets.json") return {
          json: async () => ({ version, files: engineFiles }),
        };
        return undefined;
      },
    };
    const previous = globalThis.caches;
    Object.defineProperty(globalThis, "caches", {
      configurable: true,
      value: {
        keys: async () => ["manabrew-ipad-offline-" + version, "manabrew-ipad-offline-" + incomplete],
        open: async (name: string) => name.endsWith(version) ? cache : { match: async () => undefined },
      },
    });
    try {
      expect(await installedForgeRecoveryReleaseId()).toBe(version);
    } finally {
      if (previous === undefined) delete (globalThis as { caches?: CacheStorage }).caches;
      else Object.defineProperty(globalThis, "caches", { configurable: true, value: previous });
    }
  });

  it("does not label the running Forge engine with an incompatible selected READY release", async () => {
    const { installedForgeRecoveryReleaseId, resolveForgeRecoveryReleaseId } = await import("./forgeAutoResumeStore");
    const version = "a".repeat(20);
    const next = "b".repeat(20);
    const network = vi.fn(async () => ({
      ok: true, json: async () => ({ version: next, files: engineFiles }),
    }));
    vi.stubGlobal("caches", {
      keys: async () => ["manabrew-ipad-selected-release-v1", "manabrew-ipad-offline-" + version],
      open: async (name: string) => ({
        match: async (key: string) => {
          if (name === "manabrew-ipad-selected-release-v1") return { text: async () => version };
          if (key === "/offline-ready.json") return { text: async () => version };
          if (key === "/index.html") return { ok: true };
          if (key === "/offline-assets.json") return {
            json: async () => ({ version, files: [
              {url: "/index.html"}, {url: "/assets/old-forgeharness.js"}, {url: "/assets/old-forgeharness.wasm"},
            ] }),
          };
        },
      }),
    });
    vi.stubGlobal("fetch", network);
    try {
      expect(await installedForgeRecoveryReleaseId()).toBeNull();
      expect(await resolveForgeRecoveryReleaseId()).toBeNull();
      expect(network).not.toHaveBeenCalled();
    } finally { vi.unstubAllGlobals(); }
  });

  it("rejects missing Forge runtime assets before game dispatch", async () => {
    const { inspectInstalledForgeRelease } = await import("./forgeAutoResumeStore");
    const version = "a".repeat(20);
    const worker = "/assets/test-worker.js";
    let missing = FORGE_WASM_URL;
    vi.stubGlobal("caches", {
      keys: async () => ["manabrew-ipad-offline-" + version],
      open: async () => ({
        match: async (key: string) => {
          if (key === "/offline-ready.json") return { text: async () => version };
          if (key === "/offline-assets.json") return {
            json: async () => ({version, files:[...engineFiles,{url:worker}]}),
          };
          return key === missing ? undefined : {ok:true};
        },
      }),
    });
    try {
      expect(await inspectInstalledForgeRelease(worker)).toEqual({kind:"inconsistent"});
      missing = worker;
      expect(await inspectInstalledForgeRelease(worker)).toEqual({kind:"inconsistent"});
      missing = "";
      expect(await inspectInstalledForgeRelease(worker)).toEqual({kind:"ready",version});
      expect(await inspectInstalledForgeRelease("/assets/other-worker.js")).toEqual({kind:"inconsistent"});
    } finally { vi.unstubAllGlobals(); }
  });

  it("refuses an incomplete or mismatched offline cache", async () => {
    const { installedForgeRecoveryReleaseId } = await import("./forgeAutoResumeStore");
    const previous = globalThis.caches;
    Object.defineProperty(globalThis, "caches", {
      configurable: true,
      value: {
        keys: async () => ["manabrew-ipad-offline-" + "a".repeat(20)],
        open: async () => ({
          match: async (key: string) => key === "/offline-ready.json"
            ? { text: async () => "b".repeat(20) }
            : { json: async () => ({ version: "a".repeat(20), files: [] }) },
        }),
      },
    });
    try {
      expect(await installedForgeRecoveryReleaseId()).toBeNull();
    } finally {
      if (previous === undefined) delete (globalThis as { caches?: CacheStorage }).caches;
      else Object.defineProperty(globalThis, "caches", { configurable: true, value: previous });
    }
  });
});

describe("Forge recovery version in an ordinary Safari tab", () => {
  it("pins a browser game to the network manifest when no full offline cache was installed", async () => {
    const { resolveForgeRecoveryReleaseId } = await import("./forgeAutoResumeStore");
    const oldCaches = globalThis.caches;
    const oldFetch = globalThis.fetch;
    const version = "c".repeat(20);
    Object.defineProperty(globalThis, "caches", {
      configurable: true, value: { keys: async () => [] },
    });
    Object.defineProperty(globalThis, "fetch", {
      configurable: true,
      value: async () => ({
        ok: true, json: async () => ({ version, files: engineFiles }),
      }),
    });
    try {
      expect(await resolveForgeRecoveryReleaseId()).toBe(version);
    } finally {
      if (oldCaches === undefined) delete (globalThis as { caches?: CacheStorage }).caches;
      else Object.defineProperty(globalThis, "caches", { configurable: true, value: oldCaches });
      Object.defineProperty(globalThis, "fetch", { configurable: true, value: oldFetch });
    }
  });

  it("rejects a newer network manifest with a different bundled Forge engine", async () => {
    const { resolveForgeRecoveryReleaseId } = await import("./forgeAutoResumeStore");
    vi.stubGlobal("caches", { keys: async () => [] });
    vi.stubGlobal("fetch", async () => ({
      ok: true,
      json: async () => ({
        version: "f".repeat(20),
        files: [{ url: "/index.html" }, { url: FORGE_LAUNCHER_URL }],
      }),
    }));
    try {
      expect(await resolveForgeRecoveryReleaseId()).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("does not replace a fully installed old WebImage with the newer server version", async () => {
    const { resolveForgeRecoveryReleaseId } = await import("./forgeAutoResumeStore");
    const previous = globalThis.caches;
    const oldFetch = globalThis.fetch;
    const version = "d".repeat(20);
    Object.defineProperty(globalThis, "caches", {
      configurable: true,
      value: {
        keys: async () => ["manabrew-ipad-offline-" + version],
        open: async () => ({
          match: async (key: string) =>
            key === "/offline-ready.json" ? { text: async () => version } :
              key === "/index.html" ? { ok: true } :
                key === "/offline-assets.json" ? {
                  json: async () => ({ version, files: engineFiles }),
                } : undefined,
        }),
      },
    });
    Object.defineProperty(globalThis, "fetch", {
      configurable: true, value: () => { throw Error("The installed version must win"); },
    });
    try {
      expect(await resolveForgeRecoveryReleaseId()).toBe(version);
    } finally {
      if (previous === undefined) delete (globalThis as { caches?: CacheStorage }).caches;
      else Object.defineProperty(globalThis, "caches", { configurable: true, value: previous });
      Object.defineProperty(globalThis, "fetch", { configurable: true, value: oldFetch });
    }
  });
  it("retries manifest resolution after a transient network failure", async () => {
    const { forgeRecoveryReleaseId } = await import("./forgeAutoResumeStore");
    const previousCaches = globalThis.caches;
    const previousFetch = globalThis.fetch;
    const version = "e".repeat(20);
    let calls = 0;
    Object.defineProperty(globalThis, "caches", {
      configurable: true, value: { keys: async () => [] },
    });
    Object.defineProperty(globalThis, "fetch", {
      configurable: true,
      value: async () => {
        calls++;
        if (calls === 1) throw Error("temporary network interruption");
        return {
          ok: true, json: async () => ({ version, files: engineFiles }),
        };
      },
    });
    try {
      const first = await Promise.all([forgeRecoveryReleaseId(), forgeRecoveryReleaseId()]);
      expect(first).toEqual([null, null]);
      expect(calls).toBe(1);
      expect(await forgeRecoveryReleaseId()).toBe(version);
      expect(await forgeRecoveryReleaseId()).toBe(version);
      expect(calls).toBe(2);
    } finally {
      if (previousCaches === undefined) delete (globalThis as { caches?: CacheStorage }).caches;
      else Object.defineProperty(globalThis, "caches", { configurable: true, value: previousCaches });
      Object.defineProperty(globalThis, "fetch", { configurable: true, value: previousFetch });
    }
  });
});

describe("Forge recovery durable checkpoint cursor", () => {
  it("retransmits the start manifest and missed decision after a failed initial commit", async () => {
    let first = true;
    let committed = false;
    let count = 0;
    const received: ForgeRecoveryDelta[] = [];
    const errors: unknown[] = [];
    const queue = createForgeRecoveryCommitQueue(async (packet) => {
      received.push(packet);
      verifyForgeRecoveryDelta(packet, count, !committed);
      if (first) { first = false; throw Error("transient IndexedDB abort"); }
      committed = true;
      count = packet.nextSequence - 1;
    }, (error) => { errors.push(error); });

    queue.enqueue(boundary());
    await queue.flush();
    expect(errors).toHaveLength(1);
    expect(committed).toBe(false);
    queue.enqueue({ ...boundary(), startRequest: undefined, nextSequence: 2, entries: [action(1)] });
    await queue.flush();
    expect(received).toHaveLength(2);
    expect(received[1]!.startRequest).toBe(startRequest);
    expect(received[1]!.entries.map((item) => item.sequence)).toEqual([1]);
    expect(count).toBe(1);
    queue.dispose();
  });

  it("drains a failed large prefix in storage-bounded prompt batches", async () => {
    let count = 0;
    let failFirstDecision = true;
    const committed: ForgeRecoveryDelta[] = [];
    const errors: unknown[] = [];
    const queue = createForgeRecoveryCommitQueue(async (packet) => {
      if (JSON.stringify(packet).length > 3_000_000) throw Error("oversized storage delta");
      verifyForgeRecoveryDelta(packet, count, count === 0 && packet.startRequest !== undefined);
      if (packet.nextSequence > 1 && failFirstDecision) {
        failFirstDecision = false;
        throw Error("temporary IndexedDB failure");
      }
      count = packet.nextSequence - 1;
      committed.push(packet);
    }, (error) => errors.push(error));

    queue.enqueue(boundary());
    await queue.flush();
    const large = (sequence: number): ForgeRecoveryDelta => ({
      ...boundary(), startRequest: undefined, nextSequence: sequence + 1,
      entries: [{
        ...action(sequence),
        action: { type: "chooseAction", payload: "x".repeat(1_700_000) },
      }],
    });
    queue.enqueue(large(1));
    await queue.flush();
    expect(count).toBe(0);
    queue.enqueue(large(2));
    await queue.flush();
    expect(count).toBe(2);
    expect(errors).toHaveLength(1);
    expect(committed.map((item) => item.nextSequence)).toEqual([1, 2, 3]);
    expect(committed.flatMap((item) => item.entries.map((entry) => entry.sequence))).toEqual([1, 2]);
    queue.dispose();
  });

  it("replaces an abandoned rewind timeline before saving new decisions", async () => {
    const persisted: ForgeRecoveryDelta[] = [];
    const queue = createForgeRecoveryCommitQueue(async (packet) => {
      const previous = persisted.at(-1);
      verifyForgeRecoveryDelta(packet, packet.replaceHistory ? 0 : (previous?.nextSequence ?? 1) - 1,
        packet.replaceHistory === true || !previous);
      persisted.push(packet);
    }, () => {});

    queue.enqueue(boundary());
    await queue.flush();
    queue.enqueue({ ...boundary(), nextSequence: 4, startRequest: undefined,
      entries: [action(1), action(2), action(3)] });
    await queue.flush();
    queue.enqueue({ ...boundary(), nextSequence: 2, replaceHistory: true, entries: [action(1)] });
    queue.enqueue({ ...boundary(), nextSequence: 3, startRequest: undefined,
      entries: [action(2)] });
    await queue.flush();
    const replacementIndex = persisted.findIndex((packet) => packet.replaceHistory);
    expect(replacementIndex).toBeGreaterThanOrEqual(0);
    expect(persisted.slice(replacementIndex).flatMap((packet) =>
      packet.entries.map((entry) => entry.sequence))).toEqual([1, 2]);
    expect(persisted.at(-1)?.nextSequence).toBe(3);
    queue.dispose();
  });

  it("accepts a complete rewind replacement newer than the last durable boundary", () => {
    const fullPrefix = { ...boundary(), replaceHistory: true, nextSequence: 7,
      entries: Array.from({ length: 6 }, (_, i) => action(i + 1)) };
    expect(() => verifyForgeRecoveryDelta(fullPrefix, 0, true)).not.toThrow();
    expect(fullPrefix.nextSequence).toBeGreaterThan(4);
  });

  it("does not lose a replacement queued while an older save is still in flight", async () => {
    let resolveFirst: (() => void) | undefined;
    const first = new Promise<void>((resolve) => { resolveFirst = resolve; });
    const persisted: ForgeRecoveryDelta[] = [];
    const queue = createForgeRecoveryCommitQueue(async (packet) => {
      if (persisted.length === 0) await first;
      persisted.push(packet);
    }, () => {});
    queue.enqueue(boundary());
    const replacement = { ...boundary(), nextSequence: 2, replaceHistory: true,
      entries: [action(1)] };
    queue.enqueue(replacement);
    resolveFirst!();
    await queue.flush();
    expect(persisted).toHaveLength(2);
    expect(persisted[1]?.replaceHistory).toBe(true);
    expect(persisted[1]?.entries.map((entry) => entry.sequence)).toEqual([1]);
    queue.dispose();
  });

  it("preserves pending checkpoints when an engine exit drains before releasing ownership", async () => {
    let releaseInitialCommit: (() => void) | undefined;
    const initialCommit = new Promise<void>((resolve) => { releaseInitialCommit = resolve; });
    let first = true;
    let ownershipReleased = false;
    const committed: number[] = [];
    const queue = createForgeRecoveryCommitQueue(async (packet) => {
      if (first) { first = false; await initialCommit; }
      expect(ownershipReleased).toBe(false);
      committed.push(packet.nextSequence);
    }, () => { throw new Error("Unexpected IndexedDB failure"); });

    queue.enqueue(boundary());
    // This second checkpoint arrived while the first IndexedDB transaction
    // was still pending. Dispose before flush would silently lose it.
    queue.enqueue({ ...boundary(), startRequest: undefined,
      nextSequence: 2, entries: [action(1)] });
    const shutdown = queue.flush().finally(() => {
      queue.dispose();
      ownershipReleased = true;
    });
    expect(ownershipReleased).toBe(false);
    releaseInitialCommit!();
    await shutdown;
    expect(committed).toEqual([1, 2]);
    expect(ownershipReleased).toBe(true);
  });

  it("retransmits a failed middle journal entry with the next decision, without rewriting a committed prefix", async () => {
    let committed = false;
    let count = 0;
    let failMiddle = true;
    const received: ForgeRecoveryDelta[] = [];
    const queue = createForgeRecoveryCommitQueue(async (packet) => {
      received.push(packet);
      verifyForgeRecoveryDelta(packet, count, !committed);
      if (committed && failMiddle) { failMiddle = false; throw Error("IndexedDB transaction aborted"); }
      committed = true;
      count = packet.nextSequence - 1;
    }, () => {});

    queue.enqueue(boundary());
    await queue.flush();
    queue.enqueue({ ...boundary(), startRequest: undefined, nextSequence: 2, entries: [action(1)] });
    await queue.flush();
    expect(count).toBe(0);
    queue.enqueue({ ...boundary(), startRequest: undefined, nextSequence: 3, entries: [action(2)] });
    await queue.flush();
    expect(count).toBe(2);
    expect(received.at(-1)?.startRequest).toBeUndefined();
    expect(received.at(-1)?.entries.map((item) => item.sequence)).toEqual([1, 2]);
    queue.dispose();
  });
});
