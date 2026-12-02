/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SpawnAiBotParams } from "./types";
const mocks = vi.hoisted(() => ({ initialize: vi.fn(), free: vi.fn(), config: vi.fn() }));
vi.mock("@/wasm/wasm", () => ({
  default: mocks.initialize,
  WasmBot: class {
    constructor(config: string) {
      mocks.config(JSON.parse(config));
    }
    on_open() {
      return [];
    }
    on_server_message() {
      return [];
    }
    failure() {
      return null;
    }
    free() {
      mocks.free();
    }
  },
}));
import { WebPlatform } from "./web";
import { peekSpawnedBots } from "@/lib/spawnedBots";
class Socket extends EventTarget {
  static instances: Socket[] = [];
  static CLOSED = 3;
  static OPEN = 1;
  static failNext = false;
  readyState = 1;
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(_url: string) {
    super();
    if (Socket.failNext) {
      Socket.failNext = false;
      throw new Error("temporary socket constructor failure");
    }
    Socket.instances.push(this);
  }
  close() {
    this.readyState = 3;
  }
  send() {}
  deliverClose() {
    this.onclose?.();
    this.dispatchEvent(new Event("close"));
  }
  deliverRoom(deckName: string) {
    const event = new MessageEvent("message", {
      data: JSON.stringify({
        type: "RoomUpdate",
        room: {
          room_id: params.roomId,
          players: [
            {
              username: params.username,
              is_bot: true,
              connected: true,
              selected_deck_name: deckName,
              ready: true,
            },
          ],
        },
      }),
    });
    this.onmessage?.(event);
    this.dispatchEvent(event);
  }
}
const params = {
  roomId: "room-test",
  username: "test-bot",
  deckName: "Deck",
  deck: { cards: [], commanders: [], name: "Deck", format: "commander" },
} as unknown as SpawnAiBotParams;
function adapter() {
  const platform = new WebPlatform();
  const server = platform.server;
  const internals = server as unknown as {
    relayUrl: string | null;
    serverPassword: string | null;
    bots: Map<string, unknown>;
    currentRoomId: string | null;
  };
  const connect = () => {
    internals.relayUrl = "ws://127.0.0.1:29443";
    internals.serverPassword = "test";
    internals.currentRoomId = params.roomId;
  };
  connect();
  return { server, internals, connect };
}
describe("browser bot transport recovery", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("WebSocket", Socket);
    Socket.instances = [];
    Socket.failNext = false;
    mocks.initialize.mockReset().mockResolvedValue(undefined);
    mocks.free.mockClear();
    mocks.config.mockClear();
    localStorage.clear();
  });
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  it("preserves persisted bots on disconnect and ignores a late close from the old socket", async () => {
    const { server, internals, connect } = adapter();
    await server.spawnAiBot(params);
    const old = Socket.instances[0];
    expect(peekSpawnedBots(params.roomId)).toEqual([params]);
    await server.disconnect();
    expect(peekSpawnedBots(params.roomId)).toEqual([params]);
    expect(internals.bots.size).toBe(0);
    connect();
    await server.spawnAiBot(params);
    const replacement = internals.bots.get(params.username);
    old.deliverClose();
    expect(internals.bots.get(params.username)).toBe(replacement);
    expect(peekSpawnedBots(params.roomId)).toEqual([params]);
    await server.removeAiBot(params.username);
    Socket.instances[1].deliverClose();
    expect(peekSpawnedBots(params.roomId)).toEqual([]);
  });
  it("does not reserve a failed socket spawn and frees the WASM handle", async () => {
    const { server, internals } = adapter();
    Socket.failNext = true;
    await expect(server.spawnAiBot(params)).rejects.toThrow("temporary socket");
    expect(internals.bots.size).toBe(0);
    expect(mocks.free).toHaveBeenCalledOnce();
    expect(peekSpawnedBots(params.roomId)).toEqual([params]);
    await server.spawnAiBot(params);
    expect(internals.bots.size).toBe(1);
    await server.removeAiBot(params.username);
  });
  it("retries a transient constructor failure in the already-started bot reconnect loop", async () => {
    const { server, internals } = adapter();
    await server.spawnAiBot(params);
    Socket.failNext = true;
    Socket.instances[0].deliverClose();
    await vi.advanceTimersByTimeAsync(1000);
    expect(internals.bots.size).toBe(1);
    expect(Socket.instances).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(2000);
    expect(Socket.instances).toHaveLength(2);
    await server.removeAiBot(params.username);
  });
  it("preserves the newly confirmed deck across disconnect and reconnect", async () => {
    const { server, connect } = adapter();
    await server.spawnAiBot(params);
    const next = { ...params, deckName: "Replacement" };
    const update = server.updateAiBotDeck(next);
    Socket.instances[0].deliverRoom(next.deckName);
    await update;
    expect(peekSpawnedBots(params.roomId)).toEqual([next]);
    await server.disconnect();
    connect();
    await server.spawnAiBot(peekSpawnedBots(params.roomId)[0]);
    expect(mocks.config).toHaveBeenLastCalledWith(
      expect.objectContaining({ deckName: "Replacement" }),
    );
    await server.removeAiBot(params.username);
  });
  it("rejects a late deck-change acknowledgement from the displaced bot socket", async () => {
    const { server, connect } = adapter();
    await server.spawnAiBot(params);
    const old = Socket.instances[0];
    const next = { ...params, deckName: "Obsolete" };
    const update = server.updateAiBotDeck(next);
    const rejected = expect(update).rejects.toThrow("Bot connection changed");
    await server.disconnect();
    connect();
    await server.spawnAiBot(params);
    old.deliverRoom(next.deckName);
    await rejected;
    expect(peekSpawnedBots(params.roomId)).toEqual([params]);
    old.deliverClose();
    await server.removeAiBot(params.username);
  });
  it("supports passwordless relays with an empty password, but not a disconnected null", async () => {
    const { server, internals } = adapter();
    internals.serverPassword = "";
    await server.spawnAiBot(params);
    expect(mocks.config).toHaveBeenLastCalledWith(expect.objectContaining({ password: "" }));
    await server.removeAiBot(params.username);
    internals.serverPassword = null;
    await expect(server.spawnAiBot(params)).rejects.toThrow("not connected to relay");
    expect(internals.bots.size).toBe(0);
  });
  it("rejects a stale room or a room switch during WASM initialization", async () => {
    const { server, internals } = adapter();
    internals.currentRoomId = null;
    await expect(server.spawnAiBot(params)).rejects.toThrow("not in the requested room");
    internals.currentRoomId = params.roomId;
    const starting = server.spawnAiBot(params);
    internals.currentRoomId = "other-room";
    await expect(starting).rejects.toThrow("room changed during initialization");
    expect(internals.bots.size).toBe(0);
    expect(peekSpawnedBots(params.roomId)).toEqual([]);
  });
});
