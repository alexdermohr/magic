/** @vitest-environment jsdom */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  spawn: vi.fn(),
  resync: vi.fn(),
  on: vi.fn(),
  current: true,
  abandon: false,
  state: {} as Record<string, unknown>,
  session: { roomId: "room", gameId: "game", username: "human", isHost: false },
  bot: { roomId: "room", username: "bot-a", deckName: "Deck", deck: {} },
}));
vi.mock("react-router-dom", () => ({ useNavigate: () => mocks.navigate }));
vi.mock("sonner", () => ({ toast: { info: vi.fn(), error: vi.fn() } }));
vi.mock("@/platform", () => ({
  getPlatform: () => ({
    type: "web",
    events: { on: mocks.on },
    server: { spawnAiBot: mocks.spawn, requestResync: mocks.resync },
  }),
}));
vi.mock("@/game/engineGameLaunch", () => ({ buildEngineGameRouteState: vi.fn() }));
vi.mock("@/game/hostedAiPlay", () => ({
  stopLocalHostedAiRelay: vi.fn(),
  teardownForgeAiSession: vi.fn(),
}));
vi.mock("@/lib/activeGameSession", () => ({
  activeGameSessionAtPageLoad: () => mocks.session,
  clearActiveGameSession: vi.fn(),
  isActiveGameSessionAtPageLoadCurrent: () => mocks.current,
  isActiveGameSessionAbandonmentPending: () => mocks.abandon,
}));
vi.mock("@/lib/spawnedBots", () => ({ peekSpawnedBots: () => [mocks.bot] }));
vi.mock("@/lib/debugPrompts", () => ({ isPromptLoggingEnabled: () => false }));
vi.mock("@/stores/useServerStore", () => ({
  useServerStore: Object.assign(
    (selector: (state: Record<string, unknown>) => unknown) => selector(mocks.state),
    { getState: () => mocks.state, setState: vi.fn() },
  ),
}));
vi.mock("@/stores/useGameStore", () => ({
  useGameStore: { getState: () => ({ isGameActive: false }) },
}));
vi.mock("@/stores/usePreferencesStore", () => ({ usePreferencesStore: { getState: () => ({}) } }));
vi.mock("@/stores/useMultiplayerLimitedStore", () => ({
  useMultiplayerLimitedStore: (selector: (state: { matchReturn: null }) => unknown) =>
    selector({ matchReturn: null }),
}));
import { useGameSessionResume } from "./useGameSessionResume";
function Harness() {
  useGameSessionResume();
  return null;
}
function room(botConnected = false) {
  return {
    room_id: "room",
    status: "InGame",
    host: "forge-node",
    players: [
      { username: "human", connected: true, is_bot: false },
      { username: "bot-a", connected: botConnected, is_bot: true },
    ],
  };
}
describe("resume transient bot start", () => {
  let root: Root;
  let element: HTMLDivElement;
  beforeEach(() => {
    vi.useFakeTimers();
    mocks.spawn.mockReset().mockResolvedValue(undefined);
    mocks.on.mockReset().mockReturnValue(() => {});
    mocks.current = true;
    mocks.abandon = false;
    mocks.state = {
      connected: true,
      currentRoom: room(),
      username: "human",
      gameStarted: false,
      gameRoomId: "room",
    };
    element = document.createElement("div");
    document.body.append(element);
    root = createRoot(element);
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    element.remove();
    vi.clearAllTimers();
    vi.useRealTimers();
  });
  it("retries a failed spawn without any room update, then leaves socket retry ownership to the bot", async () => {
    mocks.spawn.mockRejectedValueOnce(new Error("temporary WASM initialization failure"));
    await act(async () => root.render(createElement(Harness)));
    expect(mocks.spawn).toHaveBeenCalledTimes(1);
    await act(async () => vi.advanceTimersByTimeAsync(2000));
    expect(mocks.spawn).toHaveBeenCalledTimes(2);
    await act(async () => vi.advanceTimersByTimeAsync(6000));
    expect(mocks.spawn).toHaveBeenCalledTimes(2);
  });
  it("never retries when the saved game is no longer current", async () => {
    mocks.spawn.mockRejectedValueOnce(new Error("temporary failure"));
    await act(async () => root.render(createElement(Harness)));
    mocks.current = false;
    await act(async () => vi.advanceTimersByTimeAsync(6000));
    expect(mocks.spawn).toHaveBeenCalledTimes(1);
  });
  it("does not respawn an already connected bot or a bot from a different room", async () => {
    mocks.state.currentRoom = room(true);
    await act(async () => root.render(createElement(Harness)));
    expect(mocks.spawn).not.toHaveBeenCalled();
    mocks.state.currentRoom = { ...room(), room_id: "other-room" };
    await act(async () => root.render(createElement(Harness)));
    await act(async () => vi.advanceTimersByTimeAsync(6000));
    expect(mocks.spawn).not.toHaveBeenCalled();
  });
});
