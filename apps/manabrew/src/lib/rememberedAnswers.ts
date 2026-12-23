import type { Prompt } from "@/protocol";

export interface RememberedAnswer {
  sourceName: string;
  question: string;
  answerLabel: string;
  value: boolean;
}

export type RememberedAnswers = Record<string, RememberedAnswer>;

export function rememberedAnswerKey(prompt: Prompt): string | null {
  const { input, sourceCard, decidingPlayerId } = prompt;
  if (input.type !== "chooseBoolean" || !sourceCard) return null;
  const { title, description, text, targets } = input.presentation;
  // Whether to pay for one spell or permanent says nothing about the next one.
  if (targets.some((target) => target.kind !== "player")) return null;
  return JSON.stringify([
    decidingPlayerId,
    sourceCard.identity.name,
    title,
    description,
    text,
    input.confirmLabel,
    input.denyLabel,
    targets.map((target) => target.id),
  ]);
}

export function findRememberedAnswer(
  prompt: Prompt,
  answers: RememberedAnswers,
): RememberedAnswer | undefined {
  const key = rememberedAnswerKey(prompt);
  return key ? answers[key] : undefined;
}
