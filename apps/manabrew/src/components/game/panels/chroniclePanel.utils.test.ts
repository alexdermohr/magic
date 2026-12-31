import { expect, it, vi } from "vitest";
import type { ChronicleTurnDto } from "@/protocol/game";
import { playerDisplayName } from "../game.utils";
import { namedChronicle } from "./chroniclePanel.utils";

vi.mock("@/lib/soundRuntime", () => ({ playSound: vi.fn(), applySoundPreferences: vi.fn() }));

it("the log follows a bot's confirmed deck through every reroll", () => {
  const bot = { id: "player-3", name: "Trazyn the Infinite@2104", isHuman: false };
  const human = { id: "player-0", name: "Alice", isHuman: true };
  const text = `${bot.name} cast Cultivate, ${human.name} passed, ${bot.name} drew`;
  const log = [
    { id: "turn-1", turn: 1, entries: [{ id: "1", text }] },
  ] as never as ChronicleTurnDto[];
  for (const deck of ["Miirym $& Dragons", "Talrand"]) {
    const roster = [{ username: bot.name, is_bot: true, selected_deck_name: deck }];
    const names = new Map(
      [bot, human].map((p) => [p.id, playerDisplayName(p, roster, undefined, true)]),
    );
    expect(namedChronicle(log, [bot, human], names)[0]!.entries[0]!.text).toBe(
      `${deck} cast Cultivate, Alice passed, ${deck} drew`,
    );
  }
  expect(namedChronicle(log, [human], new Map([[human.id, "Alice"]]))).toBe(log);
});
