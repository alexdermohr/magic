import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  platform: "web",
  prefetchCards: vi.fn(async (_cards: unknown[]) => {}),
  emit: vi.fn(),
  init: vi.fn(async () => {}),
  presetDecks: [] as unknown[],
  savedDecks: [] as unknown[],
}));
vi.mock("@/stores/useScryfallStore", () => ({
  prefetchCards: mocks.prefetchCards,
  prefetchTokenArchive: vi.fn(async () => {}),
  useScryfallStore: { getState: () => ({ sets: [] }) },
}));
vi.mock("@/stores/useDeckStore", () => ({
  useDeckStore: { getState: () => ({ savedDecks: mocks.savedDecks }) },
}));
vi.mock("@/stores/usePresetDecksStore", () => ({
  prefetchPresetDecks: vi.fn(async () => {}),
  usePresetDecksStore: { getState: () => ({ decks: mocks.presetDecks }) },
}));
vi.mock("@/stores/useForgeRoomAvailabilityStore", () => ({
  initializeForgeRoomAvailability: vi.fn(async () => {}),
}));
vi.mock("@/platform", () => ({
  getPlatformType: () => mocks.platform,
  getPlatform: () => ({ init: mocks.init }),
  getEventBus: () => ({ emit: mocks.emit }),
}));

function card(name: string, url: string) {
  return {
    identity: { name, setCode: "tst", cardNumber: "1" },
    uris: { normal: url, border_crop: url, art_crop: url.replace(".webp", "-art.jpg") },
  };
}

describe("startup deck cover prefetch", () => {
  const local = card("Local", "/a/local.webp");
  const remote = card("Remote", "https://cards.scryfall.io/remote.webp");

  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    mocks.platform = "web";
    mocks.presetDecks = [{ cards: [remote] }];
    mocks.savedDecks = [{ deck: { cards: [], commanders: [local] } }];
    vi.stubGlobal("navigator", { onLine: false, serviceWorker: { controller: {} } });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("does not warm redundant packaged full-card textures in a controlled web document", async () => {
    const { initApp } = await import("./appInit");
    await initApp();
    expect(mocks.prefetchCards).toHaveBeenCalledWith([remote]);
    expect(mocks.emit).toHaveBeenLastCalledWith("app:init", { stage: "ready" });
    expect(mocks.init).toHaveBeenCalledOnce();
  });

  it("preserves startup prefetch in a web document without service worker control", async () => {
    vi.stubGlobal("navigator", { onLine: false, serviceWorker: { controller: null } });
    const { initApp } = await import("./appInit");
    await initApp();
    expect(mocks.prefetchCards).toHaveBeenCalledWith([remote, local]);
  });

  it("preserves desktop prefetch", async () => {
    mocks.platform = "tauri";
    const { initApp } = await import("./appInit");
    await initApp();
    expect(mocks.prefetchCards).toHaveBeenCalledWith([remote, local]);
  });

  it("does not skip a local normal URI with a remote full-card URI", async () => {
    const mixed = { ...local, uris: { ...local.uris, border_crop: remote.uris.border_crop } };
    mocks.savedDecks = [{ deck: { cards: [], commanders: [mixed] } }];
    const { initApp } = await import("./appInit");
    await initApp();
    expect(mocks.prefetchCards).toHaveBeenCalledWith([remote, mixed]);
  });
});
