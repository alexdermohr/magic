import { describe, expect, it } from "vitest";
import type { PlayerInfo, RoomInfo } from "@/types/server";
import { canResumeHostedGame } from "./tables.utils";

const room = {
  room_id: "room",
  hosted: true,
  engine: "Forge",
  status: "InGame",
  players: [{ username: "Alex", connected: true, is_bot: false }],
} as RoomInfo;
const player = {
  player_id: "owner-id",
  username: "Alex",
  connected: true,
  room_id: "room",
} as PlayerInfo;

describe("hosted game resume", () => {
  it("uses the relay's authenticated room membership without browser storage", () => {
    expect(canResumeHostedGame(room, "owner-id", [player], "Alex", true, null)).toBe(true);
  });

  it("does not grant a matching display name another player's seat", () => {
    expect(canResumeHostedGame(room, "other-id", [player], "Alex", true, null)).toBe(false);
  });

  it("requires current membership, not only a remembered room", () => {
    expect(canResumeHostedGame(room, "owner-id", [], "Alex", true, null)).toBe(false);
    expect(
      canResumeHostedGame(room, "owner-id", [{ ...player, room_id: "other" }], "Alex", true, null),
    ).toBe(false);
  });

  it("excludes spectators, bots, departures and disconnected players", () => {
    expect(
      canResumeHostedGame({ ...room, players: [] }, "owner-id", [player], "Alex", true, null),
    ).toBe(false);
    expect(
      canResumeHostedGame(
        { ...room, players: [{ ...room.players[0], is_bot: true }] },
        "owner-id",
        [player],
        "Alex",
        true,
        null,
      ),
    ).toBe(false);
    expect(canResumeHostedGame(room, "owner-id", [player], "Alex", true, "room")).toBe(false);
    expect(canResumeHostedGame(room, "owner-id", [player], "Alex", false, null)).toBe(false);
    expect(
      canResumeHostedGame(room, "owner-id", [{ ...player, connected: false }], "Alex", true, null),
    ).toBe(false);
  });

  it("excludes non-hosted, limited and non-running tables", () => {
    for (const other of [
      { ...room, hosted: false },
      { ...room, status: "Lobby" as const },
      { ...room, status: "Finished" as const },
      { ...room, engine: "Manabrew" as const },
      { ...room, draft_config: {} as RoomInfo["draft_config"] },
      { ...room, sealed_config: {} as RoomInfo["sealed_config"] },
    ]) {
      expect(canResumeHostedGame(other, "owner-id", [player], "Alex", true, null)).toBe(false);
    }
  });
});
