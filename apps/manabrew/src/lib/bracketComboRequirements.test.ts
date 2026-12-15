import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Deck } from "@/protocol/deck";
import {
  comboCardCount,
  isConcreteTwoCardCombo,
  type SpellbookCombo,
} from "@/api/commanderSpellbook";
import { fetchComboVotes } from "@/api/edhrec";
import { assessBracket } from "@/lib/brackets";
import { completeDeckBracket } from "@/lib/queueDecks";

const fixture = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock("@/lib/platformFetch", () => ({ platformFetch: fixture.fetch }));
vi.mock("@/platform", () => ({ getPlatformType: () => "web" }));
vi.mock("@/lib/gameChangers", () => ({
  normalizeCardName: (name: string) => name.toLowerCase(),
  PERMANENT_FAST_MANA: new Set<string>(),
  fetchExtraTurnCards: async () => new Set<string>(),
  fetchGameChangers: async () => new Set(["seedborn muse"]),
}));

function combo(id: string, names: string[], templates: string[] = []): SpellbookCombo {
  return {
    id,
    identity: "G",
    description: "",
    status: "OK",
    popularity: 1,
    manaNeeded: "",
    manaValueNeeded: 0,
    easyPrerequisites: "",
    notablePrerequisites: "",
    uses: names.map((name) => ({ card: { name }, quantity: 1 })),
    requires: templates.map((name, index) => ({ template: { id: index + 1, name }, quantity: 1 })),
    produces: [{ feature: { name: "Infinite creature tokens" } }],
  };
}

const baba = combo(
  "3875-5702--143",
  ["Springheart Nantuko", "Tireless Provisioner"],
  ["Card that Earthbends"],
);
const krark = combo(
  "1704-2719--221--232",
  ["Krark, the Thumbless", "Sakashima of a Thousand Faces"],
  ["Instant or Sorcery that Creates One or More Copies of a Creature You Control", "Mana Ritual"],
);
const actualPair = combo("1-2", ["Actual Card A", "Actual Card B"]);
const wildcardPair = combo("7--3", ["Named Card"], ["Required Card"]);

const deck = {
  format: "commander",
  name: "Example",
  commanders: [],
  cards: [{ identity: { name: "Seedborn Muse" } }],
  sideboard: [],
} as unknown as Deck;
const gameChangers = new Set(["seedborn muse"]);

describe("actual Spellbook combo requirements", () => {
  beforeEach(() => {
    fixture.fetch.mockReset();
    const cache = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => cache.get(key) ?? null,
      setItem: (key: string, value: string) => cache.set(key, value),
    });
  });

  it("counts required wildcard cards and quantities, not just named entries", () => {
    expect(comboCardCount(baba)).toBe(3);
    expect(comboCardCount(krark)).toBe(4);
    expect(comboCardCount(wildcardPair)).toBe(2);
    expect(
      comboCardCount({
        ...baba,
        requires: [{ ...baba.requires![0], quantity: 2 }],
      }),
    ).toBe(4);
    expect(isConcreteTwoCardCombo(actualPair)).toBe(true);
    expect(isConcreteTwoCardCombo(wildcardPair)).toBe(false);
  });

  it("does not fetch an unrelated concrete vote for a template variant", async () => {
    const { votes, unavailable } = await fetchComboVotes([baba, krark, wildcardPair]);
    expect(votes.size).toBe(0);
    expect(unavailable).toBe(false);
    expect(fixture.fetch).not.toHaveBeenCalled();
  });

  it("does not treat a three- or four-piece variant as an early two-card combo", () => {
    const result = assessBracket(deck, gameChangers, new Set(), [baba, krark]);
    expect(result.bracket).toBe(3);
    expect(result.twoCardCombos).toBe(0);
    expect(assessBracket(deck, gameChangers, new Set(), [wildcardPair]).bracket).toBe(4);
    expect(assessBracket(deck, gameChangers, new Set(), [actualPair]).bracket).toBe(4);
  });

  it("rejects malformed or missing template metadata instead of lowering a bracket", async () => {
    const malformed = { ...baba, requires: undefined };
    expect(() => comboCardCount(malformed)).toThrow("Missing required cards");
    expect(() => assessBracket(deck, gameChangers, new Set(), [malformed])).toThrow();
    await expect(fetchComboVotes([malformed])).rejects.toThrow();
    expect(fixture.fetch).not.toHaveBeenCalled();
  });

  it("retains concrete EDHREC votes and distinguishes actual provider failures", async () => {
    fixture.fetch.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          combo: {
            combo_id: actualPair.id,
            comboVote: { bracket: "4-5", voteCount: 23, controversial: false },
          },
        }),
        { status: 200 },
      ),
    );
    const result = await fetchComboVotes([actualPair, baba]);
    expect(fixture.fetch).toHaveBeenCalledTimes(1);
    expect(fixture.fetch.mock.calls[0][0]).toBe("/edhrec-api/combos/mono-green/1-2.json");
    expect(result.unavailable).toBe(false);
    expect(assessBracket(deck, gameChangers, new Set(), [actualPair, baba], result.votes).bracket).toBe(4);

    fixture.fetch.mockResolvedValueOnce(new Response(null, { status: 403 }));
    const failure = await fetchComboVotes([combo("10-11", ["Other A", "Other B"])]);
    expect(failure.unavailable).toBe(true);
  });

  it("strict matchmaking can rate a deck with template variants and no concrete pair", async () => {
    fixture.fetch.mockImplementation(async (path: string) => {
      if (path === "/spellbook-api/find-my-combos") {
        return new Response(
          JSON.stringify({ results: { included: [baba, krark], almostIncluded: [] } }),
        );
      }
      throw new Error("Unexpected EDHREC lookup for a generic variant");
    });
    expect(await completeDeckBracket(deck)).toBe(3);
    expect(fixture.fetch).toHaveBeenCalledTimes(1);
  });
});
