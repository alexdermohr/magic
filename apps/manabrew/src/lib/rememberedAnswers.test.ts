// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PromptInput, PromptRequest } from "@/protocol";
import { GAME_CARD_DEFAULTS } from "@/lib/gameCard";
import {
  findRememberedAnswer,
  makeRememberedAnswer,
  rememberedAnswerKey,
} from "@/lib/rememberedAnswers";
import { useRememberedAnswersStore } from "@/stores/useRememberedAnswersStore";

const game = vi.hoisted(() => ({ gameInstanceId: "game-1" }));
vi.mock("@/stores/useGameStore", () => ({ useGameStore: { getState: () => game } }));

type BooleanPrompt = PromptRequest<Extract<PromptInput, { type: "chooseBoolean" }>>;

const input: BooleanPrompt["input"] = {
  type: "chooseBoolean",
  presentation: {
    title: "Taurean Mauler",
    description: "Put a +1/+1 counter on Taurean Mauler?",
    text: "An opponent cast a spell.",
    targets: [{ kind: "player", id: "player-2" }],
  },
  confirmLabel: "Yes",
  denyLabel: "No",
};
const prompt: BooleanPrompt = {
  promptId: "1",
  decidingPlayerId: "player-0",
  sourceCard: {
    ...GAME_CARD_DEFAULTS,
    id: "mauler",
    identity: { ...GAME_CARD_DEFAULTS.identity, name: "Taurean Mauler" },
  },
  input,
};

beforeEach(() => {
  game.gameInstanceId = "game-1";
  useRememberedAnswersStore.setState({ gameInstanceId: null, answers: {} });
});

describe("remembered answers", () => {
  it("keeps the existing browser key and matches a new instance of the same question", () => {
    const key = JSON.stringify([
      "player-0",
      "Taurean Mauler",
      input.presentation.title,
      input.presentation.description,
      input.presentation.text,
      "Yes",
      "No",
      ["player-2"],
    ]);
    expect(rememberedAnswerKey(prompt)).toBe(key);
    const store = useRememberedAnswersStore;
    store.getState().remember(prompt, false);
    const repeated: BooleanPrompt = { ...prompt, promptId: "2" };
    expect(findRememberedAnswer(repeated, store.getState().answers)).toEqual(
      makeRememberedAnswer(prompt, false)?.answer,
    );
    expect(store.getState().answers[key].answerLabel).toBe("No");
    expect(JSON.parse(localStorage.getItem("manabrew.rememberedAnswers")!).state).toEqual({
      gameInstanceId: "game-1",
      answers: store.getState().answers,
    });
    store.getState().forget(key);
    expect(findRememberedAnswer(repeated, store.getState().answers)).toBeUndefined();
  });

  it("rejects card and spell targets and keys distinct players and wording separately", () => {
    const variant = (patch: Partial<typeof input.presentation>): BooleanPrompt => ({
      ...prompt,
      input: { ...input, presentation: { ...input.presentation, ...patch } },
    });
    for (const kind of ["card", "spell"] as const)
      expect(rememberedAnswerKey(variant({ targets: [{ kind, id: "player-2" }] }))).toBeNull();
    const entry = makeRememberedAnswer(prompt, true)!;
    const answers = { [entry.key]: entry.answer };
    for (const changed of [
      { ...prompt, decidingPlayerId: "player-1" },
      variant({ text: "Another opponent cast a spell." }),
      variant({ targets: [{ kind: "player", id: "player-0" }] }),
    ])
      expect(findRememberedAnswer(changed, answers)).toBeUndefined();
  });

  it("replaces the browser store contents when a choice is saved in a new game", () => {
    const store = useRememberedAnswersStore;
    store.getState().remember(prompt, true);
    game.gameInstanceId = "game-2";
    const different = { ...prompt, decidingPlayerId: "player-1" };
    store.getState().remember(different, false);
    expect(store.getState().gameInstanceId).toBe("game-2");
    expect(findRememberedAnswer(prompt, store.getState().answers)).toBeUndefined();
    expect(findRememberedAnswer(different, store.getState().answers)?.value).toBe(false);
  });
});
