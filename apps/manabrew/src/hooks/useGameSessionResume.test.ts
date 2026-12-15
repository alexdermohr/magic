/** @vitest-environment jsdom */

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const marker = { roomId: "room-1", gameId: "game-1", isHost: false, username: "human" };
  return {
    session: { ...marker } as typeof marker & { ownsForgeHost?: boolean; relayHost?: string },
    markerCurrent: true,
    navigate: vi.fn(),
    clear: vi.fn(),
    leave: vi.fn().mockResolvedValue(undefined),
    end: vi.fn().mockResolvedValue(undefined),
    teardown: vi.fn().mockResolvedValue(undefined),
    listRooms: vi.fn().mockResolvedValue(undefined),
    listPlayers: vi.fn().mockResolvedValue(undefined),
    resync: vi.fn().mockResolvedValue(undefined),
    launch: vi.fn(),
    setState: vi.fn(),
    server: {
      connected: true,
      connecting: false,
      username: "human",
      currentRoom: null as null | {
        room_id: string;
        status: string;
        host: string;
        players: Array<{ username: string; connected: boolean; is_bot: boolean }>;
      },
      gameStarted: false,
      gameRoomId: "room-1",
      gameId: "game-1",
      playerOrder: ["human"],
      playerDecks: [],
      startingLife: 40,
    },
  };
});

vi.mock("react-router-dom", () => ({ useNavigate: () => mocks.navigate }));
vi.mock("sonner", () => ({ toast: { info: vi.fn(), error: vi.fn() } }));
vi.mock("@/platform", () => ({
  getPlatform: () => ({
    type: "web",
    server: { requestResync: mocks.resync },
    events: { on: () => () => undefined },
  }),
}));
vi.mock("@/game/engineGameLaunch", () => ({
  buildEngineGameRouteState: mocks.launch,
}));
vi.mock("@/game/hostedAiPlay", () => ({
  stopLocalHostedAiRelay: vi.fn(),
  teardownForgeAiSession: mocks.teardown,
}));
vi.mock("@/lib/activeGameSession", () => ({
  activeGameSessionAtPageLoad: () => mocks.session,
  isActiveGameSessionAtPageLoadCurrent: () => mocks.markerCurrent,
  isActiveGameSessionAbandonmentPending: () => false,
  clearActiveGameSession: mocks.clear,
}));
vi.mock("@/lib/spawnedBots", () => ({ peekSpawnedBots: () => [] }));
vi.mock("@/lib/debugPrompts", () => ({ isPromptLoggingEnabled: () => false }));
vi.mock("@/stores/useGameStore", () => ({
  useGameStore: { getState: () => ({ isGameActive: false }) },
}));
vi.mock("@/stores/usePreferencesStore", () => ({
  usePreferencesStore: { getState: () => ({}) },
}));
vi.mock("@/stores/useServerStore", () => ({
  useServerStore: Object.assign(
    (selector: (state: typeof mocks.server) => unknown) => selector(mocks.server),
    {
      getState: () => ({
        ...mocks.server,
        leaveRoom: mocks.leave,
        endGame: mocks.end,
        listRooms: mocks.listRooms,
        listPlayers: mocks.listPlayers,
      }),
      setState: mocks.setState,
    },
  ),
}));
vi.mock("@/stores/useMultiplayerLimitedStore", () => ({
  useMultiplayerLimitedStore: (selector: (state: object) => unknown) => selector({}),
}));

import { useGameSessionResume } from "./useGameSessionResume";

function Harness() {
  useGameSessionResume();
  return null;
}

function recoveredRoom() {
  return {
    room_id: "room-1",
    status: "InGame",
    host: "native-forge",
    players: [{ username: "human", connected: true, is_bot: false }],
  };
}

describe("remote guest resume is not abandonment", () => {
  let root: Root;
  let container: HTMLDivElement;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    mocks.session = { roomId: "room-1", gameId: "game-1", isHost: false, username: "human" };
    mocks.markerCurrent = true;
    mocks.server.connected = true;
    mocks.server.currentRoom = null;
    mocks.server.gameStarted = false;
    mocks.launch.mockReturnValue({ state: { multiplayer: true } });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.useRealTimers();
  });

  async function render() {
    await act(async () => root.render(createElement(Harness)));
  }

  it("preserves the seat when room membership arrives after the five-second timeout", async () => {
    await render();
    await act(async () => vi.advanceTimersByTimeAsync(5001));
    expect(mocks.teardown).not.toHaveBeenCalled();
    expect(mocks.leave).not.toHaveBeenCalled();
    expect(mocks.clear).not.toHaveBeenCalled();
    expect(mocks.listRooms).toHaveBeenCalledOnce();
    expect(mocks.listPlayers).toHaveBeenCalledOnce();
    mocks.server.currentRoom = recoveredRoom();
    await render();
    expect(mocks.resync).toHaveBeenCalledOnce();
    mocks.server.gameStarted = true;
    await render();
    expect(mocks.navigate).toHaveBeenLastCalledWith("/play", { state: { multiplayer: true } });
    expect(mocks.leave).not.toHaveBeenCalled();
  });

  it("does not leave the server room when a local marker was replaced or forgotten", async () => {
    mocks.markerCurrent = false;
    mocks.server.currentRoom = recoveredRoom();
    await render();
    expect(mocks.leave).not.toHaveBeenCalled();
    expect(mocks.teardown).not.toHaveBeenCalled();
  });

  it("keeps the original marker after a locally rejected resync launch", async () => {
    mocks.server.currentRoom = recoveredRoom();
    mocks.server.gameStarted = true;
    mocks.launch.mockReturnValue({ error: "Server player order does not match the current room." });
    await render();
    expect(mocks.clear).not.toHaveBeenCalled();
    expect(mocks.teardown).not.toHaveBeenCalled();
    expect(mocks.leave).not.toHaveBeenCalled();
    expect(mocks.navigate).toHaveBeenLastCalledWith("/lobby", { replace: true });
  });

  it("requests a fresh resync after a socket interruption while loading", async () => {
    mocks.server.currentRoom = recoveredRoom();
    await render();
    expect(mocks.resync).toHaveBeenCalledOnce();
    mocks.server.connected = false;
    await render();
    mocks.server.connected = true;
    await render();
    expect(mocks.resync).toHaveBeenCalledTimes(2);
    expect(mocks.leave).not.toHaveBeenCalled();
  });

  it("retries a retained game after an incomplete resync and resumes on valid data", async () => {
    mocks.server.currentRoom = recoveredRoom();
    mocks.server.gameStarted = true;
    mocks.launch.mockReturnValueOnce({ error: "Incomplete launch" });
    await render();
    mocks.server.gameStarted = false;
    await render();
    await act(async () => vi.advanceTimersByTimeAsync(5001));
    expect(mocks.resync).toHaveBeenCalledTimes(2);
    mocks.server.gameStarted = true;
    await render();
    expect(mocks.navigate).toHaveBeenLastCalledWith("/play", { state: { multiplayer: true } });
    expect(mocks.leave).not.toHaveBeenCalled();
    expect(mocks.clear).not.toHaveBeenCalled();
  });

  it("retains the existing local-owned host timeout behavior", async () => {
    mocks.session.ownsForgeHost = true;
    await render();
    await act(async () => vi.advanceTimersByTimeAsync(5001));
    expect(mocks.clear).toHaveBeenCalledOnce();
    expect(mocks.teardown).toHaveBeenCalledOnce();
  });
});
