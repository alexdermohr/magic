import { describe, expect, it, vi } from "vitest";
import { isBotSeat, playerDisplayName } from "./game.utils";
import { roomPlayerDisplayName } from "@/lib/username";

describe("isBotSeat", () => {
  it("keeps multiplayer human opponents distinct from bots even when isHuman marks only the viewer", () => {
    const players = [
      { username: "Alice", is_bot: false },
      { username: "Brewy bot", is_bot: true },
    ];
    expect(isBotSeat({ name: "Alice", isHuman: false }, players)).toBe(false);
    expect(isBotSeat({ name: "Brewy bot", isHuman: false }, players)).toBe(true);
  });

  it("falls back to AI without a relay roster, but never misclassifies the local human", () => {
    expect(isBotSeat({ name: "Forge bot", isHuman: false }, undefined)).toBe(true);
    expect(isBotSeat({ name: "You", isHuman: true }, undefined)).toBe(false);
  });
});

describe("roomPlayerDisplayName", () => {
  it("uses the current deck label and leaves stable bot usernames untouched", () => {
    const seat = { username: "Old deck@1234", is_bot: true, selected_deck_name: "New deck" };
    expect(roomPlayerDisplayName(seat)).toBe("New deck");
    expect(roomPlayerDisplayName({ ...seat, selected_deck_name: "Third deck" })).toBe("Third deck");
    expect(seat.username).toBe("Old deck@1234");
    expect(roomPlayerDisplayName({ ...seat, selected_deck_name: " " })).toBe("Old deck");
    expect(roomPlayerDisplayName({ ...seat, is_bot: false })).toBe("Old deck");
  });
});

describe("playerDisplayName", () => {
  it("uses the current deck of a rerolled bot instead of its original relay identity", () => {
    const player = { name: "Old deck@1234", isHuman: false };
    const roster = [{ username: player.name, is_bot: true, selected_deck_name: "New deck" }];
    expect(playerDisplayName(player, roster, "Old deck", true)).toBe("New deck");
    expect(player.name).toBe("Old deck@1234");
  });

  it("names offline bots without renaming humans or unconfirmed multiplayer players", () => {
    const bot = { name: "Forge bot", isHuman: false };
    expect(playerDisplayName(bot, undefined, "Magar", false)).toBe("Magar");
    expect(playerDisplayName(bot, undefined, "Magar", true)).toBe("Forge bot");
    expect(
      playerDisplayName({ name: "Alice@1234", isHuman: true }, undefined, "Magar", false),
    ).toBe("Alice");
    expect(playerDisplayName(bot, [{ username: bot.name, is_bot: false }], "Magar", true)).toBe(
      "Forge bot",
    );
  });
});

// These data/logic tests do not instantiate the browser audio runtime.
vi.mock("@/lib/soundRuntime", () => ({ playSound: vi.fn(), applySoundPreferences: vi.fn() }));
