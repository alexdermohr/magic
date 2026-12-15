import type { Prompt } from "@/protocol";
import type { PromptResolver } from "./promptHandlers";

export function isAiCardSuitabilityNotice(prompt: Prompt | null | undefined): boolean {
  if (prompt?.input.type !== "revealCards" || prompt.sourceCard) return false;
  const { presentation, zone, cards } = prompt.input;
  const title = presentation?.title;
  return (
    zone === "library" &&
    (title === "AI can't play these cards well" ||
      title?.startsWith("AI can't play these cards well from ") === true) &&
    cards.every((card) => card.id.startsWith("java-paper-card-"))
  );
}

export const ackReveal: PromptResolver<"revealCards"> = (prompt, ctx) => {
  const diagnostic = isAiCardSuitabilityNotice(prompt);
  if (!diagnostic && ctx.prefs.show.revealCards !== false) return { kind: "force-show" };
  return {
    kind: "auto",
    respond: { type: "revealCardsAcknowledged" },
    reason: diagnostic
      ? "AI card suitability notice; auto-ack"
      : `RevealCards toggled off; auto-ack`,
  };
};

export const ackDiceRolled: PromptResolver<"diceRolled"> = (_prompt, ctx) => {
  if (ctx.prefs.show.diceRolled !== false) return { kind: "force-show" };
  return {
    kind: "auto",
    respond: { type: "diceRolledAcknowledged" },
    reason: `DiceRolled toggled off; auto-ack`,
  };
};
