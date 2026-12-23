import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Prompt } from "@/protocol";
import {
  rememberedAnswerKey,
  type RememberedAnswer,
  type RememberedAnswers,
} from "@/lib/rememberedAnswers";
import { useGameStore } from "@/stores/useGameStore";

interface RememberedAnswersState {
  gameInstanceId: string | null;
  answers: RememberedAnswers;
  remember: (prompt: Prompt, value: boolean) => void;
  forget: (key: string) => void;
}

const NO_ANSWERS: RememberedAnswers = {};

export const useRememberedAnswersStore = create<RememberedAnswersState>()(
  persist(
    (set) => ({
      gameInstanceId: null,
      answers: {},
      remember: (prompt, value) => {
        const key = rememberedAnswerKey(prompt);
        const { gameInstanceId } = useGameStore.getState();
        if (!key || !gameInstanceId || prompt.input.type !== "chooseBoolean") return;
        const answer: RememberedAnswer = {
          sourceName: prompt.sourceCard!.identity.name,
          question: prompt.input.presentation.description ?? prompt.input.presentation.title,
          answerLabel: value ? prompt.input.confirmLabel : prompt.input.denyLabel,
          value,
        };
        set((s) => ({
          gameInstanceId,
          answers: {
            ...(s.gameInstanceId === gameInstanceId ? s.answers : NO_ANSWERS),
            [key]: answer,
          },
        }));
      },
      forget: (key) =>
        set((s) => {
          const answers = { ...s.answers };
          delete answers[key];
          return { answers };
        }),
    }),
    {
      name: "manabrew.rememberedAnswers",
      partialize: (s) => ({ gameInstanceId: s.gameInstanceId, answers: s.answers }),
    },
  ),
);

export function useRememberedAnswers(): RememberedAnswers {
  const gameInstanceId = useGameStore((s) => s.gameInstanceId);
  return useRememberedAnswersStore((s) =>
    s.gameInstanceId === gameInstanceId ? s.answers : NO_ANSWERS,
  );
}
