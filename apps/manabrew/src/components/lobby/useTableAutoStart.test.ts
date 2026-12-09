// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RoomInfo } from "@/types/server";

import { useTableAutoStart } from "./useTableAutoStart";

const start = vi.fn(async () => {});
const fillBots = vi.fn(async (_bracket: number) => {});
let root: Root;
function Probe({
  room, username = "Alex", canAct = true, canFillBots = true,
}: { room: RoomInfo; username?: string; canAct?: boolean; canFillBots?: boolean }) {
  useTableAutoStart({ room, username, start, fillBots, canAct, canFillBots });
  return null;
}
function table(overrides: Partial<RoomInfo> = {}): RoomInfo {
  return {
    room_id: "table",
    room_name: "Table",
    host: "Alex",
    format: "Commander",
    status: "Lobby",
    engine: "Forge",
    max_players: 2,
    auto_start: true,
    matchmade_bracket: 3,
    hosted: false,
    password_protected: false,
    players: ["Alex", "Sam"].map((username) => ({
      username,
      ready: true,
      connected: true,
      selected_deck_name: "Elves",
    })),
    ...overrides,
  } as RoomInfo;
}
async function render(
  room: RoomInfo, username?: string, canAct = true, canFillBots = true,
) {
  await act(async () => root.render(createElement(Probe, { room, username, canAct, canFillBots })));
}
beforeEach(() => {
  vi.clearAllMocks();
  root = createRoot(document.createElement("div"));
});
afterEach(async () => {
  await act(async () => root.unmount());
});

describe("automatic table startup", () => {
  it("starts a full ready table once", async () => {
    await render(table());
    await render(table());
    expect(start).toHaveBeenCalledTimes(1);
  });
  it("waits for an empty seat to fill", async () => {
    await render(table({ max_players: 4 }));
    expect(start).not.toHaveBeenCalled();
  });
  it.each(["disconnected", "unready", "no deck"])(
    "waits when a player is %s",
    async (condition) => {
      const room = table();
      if (condition === "disconnected") room.players[1].connected = false;
      if (condition === "unready") room.players[1].ready = false;
      if (condition === "no deck") room.players[1].selected_deck_name = undefined;
      await render(room);
      expect(start).not.toHaveBeenCalled();
      await render(table());
      expect(start).toHaveBeenCalledTimes(1);
    },
  );
  it("leaves manual startup to the host", async () => {
    await render(table({ auto_start: false }));
    expect(start).not.toHaveBeenCalled();
  });
  it.each([false, true])("never starts a manually filled table (hosted=%s), even with a legacy auto-start flag", async (hosted) => {
    const room = table({ hosted, host: hosted ? "Node" : "Alex", matchmade_bracket: undefined, max_players: 4 });
    await render(room);
    const full = { ...room, players: [...room.players,
      { ...room.players[0], username: "Bot1", is_bot: true },
      { ...room.players[1], username: "Bot2", is_bot: true },
    ] };
    await render(full, "Alex", false);
    await render(full);
    await render({ ...full, players: full.players.map((player) => player.username === "Bot1" ? { ...player, selected_deck_name: "New deck" } : player) });
    expect(start).not.toHaveBeenCalled();
    expect(fillBots).not.toHaveBeenCalled();
  });
  it.each(["Any", "Draft", "Sealed"] as const)("does not auto-start %s", async (format) => {
    await render(table({ format }));
    expect(start).not.toHaveBeenCalled();
  });
  it("requests one strict fill for the exact bracket and waits for ready seats", async () => {
    const room = table({ max_players: 4, matchmade_bot_fill: true, matchmade_bracket: 2 });
    await render(room);
    await render(room);
    expect(fillBots).toHaveBeenCalledExactlyOnceWith(2);
    expect(start).not.toHaveBeenCalled();
    await render({ ...room, players: [...room.players,
      { ...room.players[0], username: "Bot1", is_bot: true },
      { ...room.players[1], username: "Bot2", is_bot: true },
    ] }, "Alex", false);
    expect(start).not.toHaveBeenCalled();
    await render({ ...room, players: [...room.players,
      { ...room.players[0], username: "Bot1", is_bot: true },
      { ...room.players[1], username: "Bot2", is_bot: true },
    ] });
    expect(start).toHaveBeenCalledTimes(1);
    expect(fillBots).toHaveBeenCalledTimes(1);
  });
  it("waits for the controller, an available deck pool and an idle action", async () => {
    const room = table({ max_players: 4, matchmade_bot_fill: true, matchmade_bracket: 4 });
    await render(room, "Sam");
    await render(room, "Alex", false);
    await render(room, "Alex", true, false);
    expect(fillBots).not.toHaveBeenCalled();
    await render(room);
    expect(fillBots).toHaveBeenCalledExactlyOnceWith(4);
  });
  it.each([undefined, 0, 6, 2.5])("does not fill an invalid or missing bracket %s", async (bracket) => {
    await render(table({ max_players: 4, matchmade_bot_fill: true, matchmade_bracket: bracket }));
    expect(fillBots).not.toHaveBeenCalled();
  });
  it("leaves hosted bot fill to the native node without sending competing requests", async () => {
    await render(table({ hosted: true, host: "Node", max_players: 4, matchmade_bot_fill: true, matchmade_bracket: 3 }));
    expect(fillBots).not.toHaveBeenCalled();
    expect(start).not.toHaveBeenCalled();
  });
  it("never fills a public table with bots without opt-in", async () => {
    await render(table({ max_players: 4, matchmade_bracket: undefined }));
    expect(fillBots).not.toHaveBeenCalled();
  });
});
