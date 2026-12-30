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
  if (
    input.type !== "chooseBoolean" ||
    typeof sourceCard?.identity?.name !== "string" ||
    sourceCard.identity.name.length === 0 ||
    typeof decidingPlayerId !== "string" ||
    decidingPlayerId.length === 0 ||
    typeof input.confirmLabel !== "string" ||
    typeof input.denyLabel !== "string" ||
    typeof input.presentation?.title !== "string" ||
    !Array.isArray(input.presentation?.targets)
  )
    return null;
  const { title, description, text, targets } = input.presentation;
  // Whether to pay for one spell or permanent says nothing about the next one.
  if (
    targets.some(
      (target) => target?.kind !== "player" || typeof target.id !== "string" || !target.id,
    )
  )
    return null;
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

export function makeRememberedAnswer(prompt: Prompt, value: boolean) {
  const key = rememberedAnswerKey(prompt);
  const { input, sourceCard } = prompt;
  if (!key || input.type !== "chooseBoolean" || !sourceCard) return null;
  const answer: RememberedAnswer = {
    sourceName: sourceCard.identity.name,
    question: input.presentation.description ?? input.presentation.title,
    answerLabel: value ? input.confirmLabel : input.denyLabel,
    value,
  };
  return { key, answer };
}

export function findRememberedAnswer(
  prompt: Prompt,
  answers: RememberedAnswers,
): RememberedAnswer | undefined {
  const key = rememberedAnswerKey(prompt);
  return key ? answers[key] : undefined;
}
