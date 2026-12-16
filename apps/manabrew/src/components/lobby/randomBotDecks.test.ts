import { describe, expect, it } from "vitest";
import type { Deck } from "@/protocol/deck";
import {
  BOT_BRACKET_FILTERS,
  botUsername,
  chooseRandomBotDecks,
  chooseRandomBracketBotDecks,
  recentBotDeckNames,
  recordBotGame,
} from "./randomBotDecks";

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
  it("labels the existing bracket 3 bot filter as Clash", () => {
    expect(BOT_BRACKET_FILTERS.find(({ value }) => value === "3")?.label).toBe("3 · Clash");
  });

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

  it("matches an exact numeric bracket rather than the manual low/high bands", async () => {
    const decks = [1, 2, 3, 4, 5].map((n) => choice(String(n)));
    for (const bracket of [1, 2, 3, 4, 5] as const) {
      const result = await chooseRandomBracketBotDecks(
        [...decks, decks[bracket - 1]], 3, [], [], bracket,
        async (deck) => Number(deck.name), 2, () => 0,
      );
      expect(result.chosen).toEqual([decks[bracket - 1]]);
    }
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

  it("never substitutes a nearby bracket or duplicates an occupied list when exact rating fails", async () => {
    const occupied = choice("Occupied");
    const alias = { ...occupied, name: "Alias" };
    const exact = choice("Exact");
    const result = await chooseRandomBracketBotDecks(
      [alias, choice("Unknown"), choice("Nearby"), exact, exact], 3, [], [occupied.deck], 2,
      async (deck) => {
        if (deck.name === "Unknown") throw new Error("provider unavailable");
        return deck.name === "Nearby" ? 1 : 2;
      }, 2, () => 0,
    );
    expect(result).toEqual({ chosen: [exact], unrated: 1 });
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

  it("moderately downweights repeated opponents without excluding them", () => {
    const a = choice("Frequent");
    const b = choice("Fresh");
    const recent = Array(12).fill(" FREQUENT ");
    expect(chooseRandomBotDecks([a, b], 1, [], [], () => 0.4)).toEqual([a]);
    expect(chooseRandomBotDecks([a, b], 1, [], [], () => 0.4, recent)).toEqual([b]);
    expect(chooseRandomBotDecks([a, b], 1, [], [], () => 0.1, recent)).toEqual([a]);
    expect(chooseRandomBotDecks([a], 3, [], [], () => 0.99, recent)).toEqual([a]);
  });

  it("favors distinct nonland strategies but never makes similarity a restriction", () => {
    const make = (name: string, cards: string[]) => ({
      name,
      deck: {
        ...choice(name).deck,
        cards: cards.map((name) => ({ identity: { name }, types: ["Creature"] })),
      } as Deck,
    });
    const occupied = make("Existing", ["A", "B", "C", "D"]);
    const similar = make("Similar", ["A", "B", "C", "E"]);
    const distinct = make("Distinct", ["W", "X", "Y", "Z"]);
    expect(chooseRandomBotDecks([similar, distinct], 1, [], [occupied.deck], () => 0.45)).toEqual([
      distinct,
    ]);
    expect(chooseRandomBotDecks([similar], 3, [], [occupied.deck], () => 0.99)).toEqual([similar]);
  });

  it("keeps recent-history weighting inside strict bracket selection", async () => {
    const a = choice("Frequent");
    const b = choice("Fresh");
    const out = await chooseRandomBracketBotDecks(
      [a, b, choice("High")],
      1,
      [],
      [],
      "3",
      async (deck) => (deck.name === "High" ? 4 : 3),
      1,
      () => 0.4,
      Array(12).fill("Frequent"),
    );
    expect(out.chosen).toEqual([b]);
  });

  it("handles invalid concurrency without hanging and does not relax the bracket", async () => {
    const decks = [choice("Low"), choice("Mid")];
    const out = await chooseRandomBracketBotDecks(
      decks,
      2,
      [],
      [],
      "3",
      async (deck) => (deck.name === "Low" ? 2 : 3),
      0,
      () => 0,
    );
    expect(out.chosen).toEqual([decks[1]]);
  });

  it("stores only a bounded per-game history and tolerates corrupt or unavailable storage", () => {
    let value = "";
    const storage = {
      getItem: () => value,
      setItem: (_key: string, next: string) => {
        value = next;
      },
    } as unknown as Storage;
    expect(recentBotDeckNames(storage)).toEqual([]);
    recordBotGame(["old"], storage);
    for (let i = 0; i < 12; i++) recordBotGame([" Fresh ", "fresh", "Other"], storage);
    expect(recentBotDeckNames(storage)).toEqual(
      Array.from({ length: 12 }, () => ["fresh", "other"]).flat(),
    );
    value = "{invalid";
    expect(recentBotDeckNames(storage)).toEqual([]);
    recordBotGame(["new"], storage);
    expect(recentBotDeckNames(storage)).toEqual(["new"]);
    const blocked = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    } as unknown as Storage;
    expect(() => recordBotGame(["new"], blocked)).not.toThrow();
    expect(recentBotDeckNames(blocked)).toEqual([]);
  });

  it("uses the deck name and keeps usernames distinct", () => {
    const first = botUsername("The Master Multiplied", []);
    expect(first).toMatch(/^The Master Multiplied@\d{4}$/);
    expect(botUsername("The Master Multiplied", [first])).not.toBe(first);
  });
});
