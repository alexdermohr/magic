import { describe, expect, it } from "vitest";
import type { Deck } from "@/protocol/deck";
import { botUsername, chooseRandomBotDecks, chooseRandomBracketBotDecks } from "./randomBotDecks";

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

  it("filters both single-seat and multi-seat draws without relaxing the bracket", async () => {
    const decks = [choice("Low"), choice("Mid"), choice("High"), choice("Other mid")];
    const ratings = new Map([
      ["Low", 2],
      ["Mid", 3],
      ["High", 4],
      ["Other mid", 3],
    ]);
    const assess = async (deck: Deck) => ratings.get(deck.name)!;
    for (const count of [1, 3]) {
      const result = await chooseRandomBracketBotDecks(
        decks,
        count,
        [],
        [],
        "3",
        assess,
        2,
        () => 0,
      );
      expect(result.chosen.map((d) => d.name)).toEqual(
        count === 1 ? ["Mid"] : ["Mid", "Other mid"],
      );
    }
    expect(
      (await chooseRandomBracketBotDecks(decks, 3, [], [], "low", assess, 2, () => 0)).chosen,
    ).toEqual([decks[0]]);
    expect(
      (await chooseRandomBracketBotDecks(decks, 3, [], [], "high", assess, 2, () => 0)).chosen,
    ).toEqual([decks[2]]);
  });

  it("excludes occupied decks and unknown ratings without falling back", async () => {
    const decks = [choice("Occupied"), choice("Unknown"), choice("High"), choice("Mid")];
    const assess = async (deck: Deck) => {
      if (deck.name === "Unknown") throw new Error("offline");
      return deck.name === "High" ? 4 : 3;
    };
    const result = await chooseRandomBracketBotDecks(
      decks,
      3,
      ["Occupied"],
      [decks[3].deck],
      "3",
      assess,
      2,
      () => 0,
    );
    expect(result).toEqual({ chosen: [], unrated: 1 });
  });

  it("does not analyze decks for an unrestricted draw", async () => {
    const decks = [choice("Low"), choice("High")];
    const assess = async () => {
      throw new Error("must not run");
    };
    expect(await chooseRandomBracketBotDecks(decks, 2, [], [], "all", assess, 2, () => 0)).toEqual({
      chosen: decks,
      unrated: 0,
    });
  });

  it("uses the deck name and keeps usernames distinct", () => {
    const first = botUsername("The Master Multiplied", []);
    expect(first).toMatch(/^The Master Multiplied@\d{4}$/);
    expect(botUsername("The Master Multiplied", [first])).not.toBe(first);
  });
});
