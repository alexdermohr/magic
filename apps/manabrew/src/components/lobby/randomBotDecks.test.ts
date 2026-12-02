import { describe, expect, it } from "vitest";
import type { Deck } from "@/protocol/deck";
import { botUsername, chooseRandomBotDecks } from "./randomBotDecks";

function choice(name: string) {
  return {
    name,
    deck: {
      name,
      format: "commander",
      cards: [{ identity: { name } }],
      sideboard: [],
    } as unknown as Deck,
  };
}

describe("random bot decks", () => {
  it("fills only from distinct, unoccupied decks without replacement", () => {
    const a = choice("Magar");
    const b = choice("Pirates");
    const c = choice("Gahiji");
    expect(chooseRandomBotDecks([a, b, b, c], 3, [" MAGAR "], [], () => 0)).toEqual([b, c]);
  });

  it("excludes the previous deck when rerolling and detects an exhausted pool", () => {
    const a = choice("Magar");
    const b = choice("Pirates");
    expect(chooseRandomBotDecks([a, b], 1, [], [a.deck], () => 0)).toEqual([b]);
    expect(chooseRandomBotDecks([a, b], 1, ["Magar", "Pirates"], [], () => 0)).toEqual([]);
  });

  it("recognizes the same card list under a different deck name", () => {
    const first = choice("Magar");
    const renamed = { ...first, name: "Copy", deck: { ...first.deck, name: "Copy" } };
    expect(chooseRandomBotDecks([renamed], 1, [], [first.deck])).toEqual([]);
  });

  it("uses the deck name and keeps usernames distinct", () => {
    const first = botUsername("The Master Multiplied", []);
    expect(first).toMatch(/^The Master Multiplied@\d{4}$/);
    expect(botUsername("The Master Multiplied", [first])).not.toBe(first);
  });
});
