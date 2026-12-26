// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => {
  const handlers = new Map<string, (payload: unknown) => void>();
  return {
    handlers,
    platform: {
      events: {
        on: (event: string, handler: (payload: unknown) => void) => {
          handlers.set(event, handler);
          return () => handlers.delete(event);
        },
      },
      server: {
        listRooms: vi.fn().mockResolvedValue(undefined),
        listPlayers: vi.fn().mockResolvedValue(undefined),
      },
    },
  };
});
vi.mock("@/platform", () => ({ getPlatform: () => mock.platform }));

import { useServerStore } from "./useServerStore";
import type { RoomInfo } from "@/types/server";

const emit = (event: string, payload: unknown) => mock.handlers.get(event)!(payload);
const authenticate = () => emit("server:auth_result", { success: true, player_id: "alex" });
const seenAt = (room_id: string | null) =>
  emit("server:player_list", { players: [{ player_id: "alex", username: "alex", room_id }] });
const table = (status: string) =>
  ({ room_id: "table", status, players: [], max_players: 4 }) as unknown as RoomInfo;

beforeEach(() => {
  mock.handlers.clear();
  useServerStore.getState().setupListeners();
  useServerStore.setState({ currentRoom: table("Lobby"), leavingRoomId: null });
});

it("drops a lobby table whose seat the relay gave away during an absence", () => {
  authenticate();
  seenAt(null);
  expect(useServerStore.getState().currentRoom).toBeNull();
});

it("keeps the table while the relay still holds the seat", () => {
  authenticate();
  seenAt("table");
  expect(useServerStore.getState().currentRoom?.room_id).toBe("table");
});

it("trusts a join that is newer than the player list", () => {
  authenticate();
  seenAt("table");
  seenAt(null);
  expect(useServerStore.getState().currentRoom?.room_id).toBe("table");
});

it("leaves a running game to its own recovery", () => {
  useServerStore.setState({ currentRoom: table("InGame") });
  authenticate();
  seenAt(null);
  expect(useServerStore.getState().currentRoom?.room_id).toBe("table");
});
