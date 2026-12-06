// @vitest-environment jsdom
import { act, createElement, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Deck } from "@/protocol/deck";

const fixture = vi.hoisted(() => ({
  cached: vi.fn(),
  assess: vi.fn(),
}));
vi.mock("@/lib/queueDecks", () => ({
  ANALYSIS_CONCURRENCY: 4,
  cachedDeckBracket: fixture.cached,
  deckBracket: fixture.assess,
}));
vi.mock("@/stores/useDeckAnalysisStore", () => ({
  deckAnalysisSignature: (deck: Deck) => JSON.stringify(deck.cards.map((c) => c.identity.name)),
}));
import { useDeckBrackets } from "./useDeckBrackets";

function deck(name: string): Deck {
  return { name: "same deck", format: "commander", cards: [{ identity: { name } }] } as Deck;
}
let root: Root;
let shown: Record<string, number>;
function Probe({ entries, enabled }: { entries: { id: string; deck: Deck }[]; enabled: boolean }) {
  const brackets = useDeckBrackets(entries, enabled);
  useEffect(() => {
    shown = brackets;
  }, [brackets]);
  return null;
}
async function render(entries: { id: string; deck: Deck }[], enabled = true) {
  await act(async () => root.render(createElement(Probe, { entries, enabled })));
}
function deferred() {
  let resolve!: (value: number) => void;
  const promise = new Promise<number>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.clearAllMocks();
  fixture.cached.mockReset().mockReturnValue(undefined);
  fixture.assess.mockReset().mockResolvedValue(3);
  root = createRoot(document.createElement("div"));
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

describe("deck revision bracket display", () => {
  it("immediately drops an old rating for an edited deck with the same id", async () => {
    await render([{ id: "local", deck: deck("old") }]);
    expect(shown).toEqual({ local: 3 });
    const next = deferred();
    fixture.assess.mockReturnValueOnce(next.promise);
    await render([{ id: "local", deck: deck("new") }]);
    expect(shown).toEqual({});
    await act(async () => next.resolve(4));
    expect(shown).toEqual({ local: 4 });
  });

  it("ignores an obsolete in-flight response", async () => {
    const old = deferred();
    const next = deferred();
    fixture.assess.mockReturnValueOnce(old.promise).mockReturnValueOnce(next.promise);
    await render([{ id: "local", deck: deck("old") }]);
    await render([{ id: "local", deck: deck("new") }]);
    await act(async () => next.resolve(4));
    await act(async () => old.resolve(2));
    expect(shown).toEqual({ local: 4 });
  });

  it("uses only the current revision cache and does not show removed decks", async () => {
    await render([{ id: "local", deck: deck("old") }]);
    fixture.cached.mockReturnValue(4);
    await render([{ id: "local", deck: deck("new") }], false);
    expect(shown).toEqual({ local: 4 });
    await render([], false);
    expect(shown).toEqual({});
  });

  it("does not reassess when the exact deck list is recreated", async () => {
    await render([{ id: "local", deck: deck("same") }]);
    await render([{ id: "local", deck: deck("same") }]);
    expect(fixture.assess).toHaveBeenCalledTimes(1);
  });
});
