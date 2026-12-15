import { describe, expect, it } from "vitest";
import type { PromptInput, PromptRequest } from "@/protocol";
import { GAME_CARD_DEFAULTS } from "@/lib/gameCard";
import { isAiCardSuitabilityNotice } from "./informational";
import { resolvePrompt } from "./promptHandlers";

type RevealPrompt = PromptRequest<Extract<PromptInput, { type: "revealCards" }>>;

const paperCard = { ...GAME_CARD_DEFAULTS, id: "java-paper-card-0-0" };
const liveCard = { ...GAME_CARD_DEFAULTS, id: "card-123" };
const notice: RevealPrompt = {
  promptId: "7",
  decidingPlayerId: "player-0",
  input: {
    type: "revealCards",
    presentation: { title: "AI can't play these cards well from Alice's deck", targets: [] },
    zone: "library",
    ownerPlayerId: "player-1",
    cards: [paperCard],
  },
};

describe("AI card suitability notice", () => {
  it("acknowledges only the startup diagnostic regardless of reveal preference", () => {
    for (const show of [{}, { revealCards: true }, { revealCards: false }]) {
      expect(isAiCardSuitabilityNotice(notice)).toBe(true);
      expect(resolvePrompt(notice, { prefs: { show } })).toMatchObject({
        kind: "auto",
        respond: { type: "revealCardsAcknowledged" },
      });
    }
  });

  it("recognizes consecutive notices without changing their identity", () => {
    const next: RevealPrompt = {
      ...notice,
      promptId: "8",
      input: { ...notice.input, ownerPlayerId: "player-2" },
    };
    for (const prompt of [notice, next]) {
      expect(isAiCardSuitabilityNotice(prompt)).toBe(true);
      expect(resolvePrompt(prompt, { prefs: { show: {} } }).kind).toBe("auto");
    }
    expect([notice.promptId, next.promptId]).toEqual(["7", "8"]);
  });

  it.each([
    {
      ...notice,
      input: {
        ...notice.input,
        presentation: { title: "Look at these cards", targets: [] },
        cards: [liveCard],
      },
    },
    { ...notice, input: { ...notice.input, cards: [liveCard] } },
    { ...notice, sourceCard: liveCard },
    { ...notice, input: { ...notice.input, zone: "hand" as const } },
    {
      ...notice,
      input: {
        ...notice.input,
        presentation: { title: "Removed from Alice's deck: unsupported card", targets: [] },
        cards: [],
      },
    },
    {
      ...notice,
      input: {
        ...notice.input,
        presentation: { title: "Ante from Alice's deck", targets: [] },
        cards: [],
      },
    },
  ] satisfies RevealPrompt[])(
    "preserves the normal reveal preference for other prompts",
    (prompt) => {
      expect(isAiCardSuitabilityNotice(prompt)).toBe(false);
      expect(resolvePrompt(prompt, { prefs: { show: {} } }).kind).toBe("force-show");
      expect(resolvePrompt(prompt, { prefs: { show: { revealCards: true } } }).kind).toBe(
        "force-show",
      );
      expect(resolvePrompt(prompt, { prefs: { show: { revealCards: false } } })).toMatchObject({
        kind: "auto",
        respond: { type: "revealCardsAcknowledged" },
      });
    },
  );
});
