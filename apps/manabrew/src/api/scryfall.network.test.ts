import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/platformFetch", () => ({
  platformFetch: (...args: Parameters<typeof fetch>) => globalThis.fetch(...args),
}));
vi.mock("@/platform", () => ({ getPlatformType: () => "web" }));
vi.mock("@/lib/scryfallImageSource", () => ({ loadScryfallImage: vi.fn() }));
vi.mock("@/lib/localCardRecords", () => ({
  localCardNames: vi.fn(async () => null),
  localCardRecord: vi.fn(async () => null),
  localCardRecords: vi.fn(async () => new Map()),
  localRulings: vi.fn(async () => null),
  localSets: vi.fn(async () => null),
}));
vi.mock("@/lib/scryfallAssets", () => ({
  scryfallAssetUrl: (url: string) => url,
  scryfallAssetsMirrored: false,
}));
vi.mock("@/api/scryfallBatch", () => ({
  enqueueCardLookup: vi.fn(),
  matchesIdentifier: vi.fn(),
  normalizeIdentifierForRequest: vi.fn(),
}));

const okList = () =>
  new Response(JSON.stringify({ object: "list", total_cards: 0, has_more: false, data: [] }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });

// WebKit reports a refused cross-origin response (for example a 429 without
// CORS headers) only as this TypeError (#334).
const loadFailed = () => Promise.reject(new TypeError("Load failed"));

// The request queue and its cooldown live in module state; start each test fresh.
async function freshScryfall() {
  vi.resetModules();
  return import("@/api/scryfall");
}

describe("Scryfall network failures", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("retries a transient failure after a short pause", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn().mockImplementationOnce(loadFailed).mockImplementation(okList);
    vi.stubGlobal("fetch", fetchMock);

    const { fetchCardCollection } = await freshScryfall();
    const search = fetchCardCollection([{ name: "Sol Ring" }]);
    await vi.advanceTimersByTimeAsync(1_999);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    await expect(search).resolves.toBeInstanceOf(Map);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("waits out a 30 second block before the last attempt", async () => {
    vi.useFakeTimers();
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(loadFailed)
      .mockImplementationOnce(loadFailed)
      .mockImplementation(okList);
    vi.stubGlobal("fetch", fetchMock);

    const { fetchCardCollection } = await freshScryfall();
    const search = fetchCardCollection([{ name: "Sol Ring" }]);
    await vi.advanceTimersByTimeAsync(2_000 + 29_999);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    await expect(search).resolves.toBeInstanceOf(Map);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("explains a persistent failure instead of showing the bare browser error", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(loadFailed);
    vi.stubGlobal("fetch", fetchMock);

    const { fetchCardCollection } = await freshScryfall();
    const lookup = fetchCardCollection([{ name: "Forest" }]);
    const rejected = expect(lookup).rejects.toThrow(/Scryfall could not be reached/);
    await vi.advanceTimersByTimeAsync(32_000);
    await rejected;
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("answers from a cache at once instead of waiting", async () => {
    const fetchMock = vi.fn(loadFailed);
    vi.stubGlobal("fetch", fetchMock);
    const { fetchCardCollection } = await freshScryfall();
    const { localCardRecords } = await import("@/lib/localCardRecords");
    const forest = { name: "Forest" } as never;
    vi.mocked(localCardRecords).mockResolvedValueOnce(new Map([["forest", forest]]));
    const { matchesIdentifier } = await import("@/api/scryfallBatch");
    vi.mocked(matchesIdentifier).mockReturnValue(true);

    await expect(fetchCardCollection([{ name: "Forest" }])).resolves.toEqual(
      new Map([["forest", forest]]),
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("fails at once while the browser is offline", async () => {
    vi.stubGlobal("navigator", { onLine: false });
    const fetchMock = vi.fn(loadFailed);
    vi.stubGlobal("fetch", fetchMock);

    const { fetchCardCollection } = await freshScryfall();
    await expect(fetchCardCollection([{ name: "Forest" }])).rejects.toThrow("Load failed");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does not retry an aborted request", async () => {
    const controller = new AbortController();
    const fetchMock = vi.fn(async () => {
      controller.abort();
      throw new TypeError("Load failed");
    });
    vi.stubGlobal("fetch", fetchMock);

    const { fetchCardCollection } = await freshScryfall();
    await expect(fetchCardCollection([{ name: "Forest" }], controller.signal)).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
