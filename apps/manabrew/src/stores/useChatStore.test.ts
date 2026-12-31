/** @vitest-environment jsdom */
import { beforeEach, expect, it, vi } from "vitest";
import { useServerStore } from "@/stores/useServerStore";
import { useChatStore } from "./useChatStore";

const relay = vi.hoisted(() => new Map<string, (payload: object) => void>());
vi.mock("@/platform", () => ({
  getPlatform: () => ({
    server: {},
    events: {
      on: (event: string, handler: (payload: object) => void) => {
        relay.set(event, handler);
        return () => relay.delete(event);
      },
    },
  }),
}));
vi.mock("@/lib/soundRuntime", () => ({ playSound: vi.fn() }));

const line = (session: string, text: string, at: number) => ({
  scope: "Room",
  room_id: "room",
  from: "Alex",
  session,
  text,
  sent_at_ms: at,
});
const room = (chat_session: string, room_id = "room") =>
  useServerStore.setState({ currentRoom: { room_id, chat_session } } as never);
const texts = () => useChatStore.getState().room.map((entry) => entry.text);

beforeEach(() => {
  useServerStore.setState({ currentRoom: null, username: "Dot" } as never);
  useChatStore.setState({ room: [], roomId: null, unread: { Lobby: 0, Room: 0 } });
  const stop = useChatStore.getState().setupListeners();
  room("first");
  return stop;
});

it("keeps lines after a reconnect without repeating them", () => {
  relay.get("server:chat_message")!(line("first", "Eins", 1));
  relay.get("server:chat_history")!({
    scope: "Room",
    room_id: "room",
    messages: [line("first", "Eins", 1), line("first", "Verpasst", 2)],
  });
  expect(texts()).toEqual(["Eins", "Verpasst"]);
  relay.get("server:chat_history")!({ scope: "Room", room_id: "room", messages: [] });
  expect(texts()).toEqual(["Eins", "Verpasst"]);
});

it("a new game at the table drops the unread count and marks the old lines", () => {
  relay.get("server:chat_message")!(line("first", "Alte Partie", 1));
  expect(useChatStore.getState().unread.Room).toBe(1);
  room("second");
  expect(useChatStore.getState().unread.Room).toBe(0);
  relay.get("server:chat_message")!(line("second", "Neue Partie", 2));
  expect(useChatStore.getState().room.map((entry) => entry.session)).toEqual(["first", "second"]);
  room("third", "elsewhere");
  expect(texts()).toEqual([]);
});
