import { findRememberedAnswer } from "@/lib/rememberedAnswers";
import { isToggledOff, type PromptResolver } from "./promptHandlers";

export const skipBoolean: PromptResolver<"chooseBoolean"> = (prompt, ctx) => {
  const remembered = findRememberedAnswer(prompt, ctx.rememberedAnswers ?? {});
  if (remembered) {
    return {
      kind: "auto",
      respond: { type: "decision", value: remembered.value },
      reason: `answer remembered for this game`,
    };
  }
  if (!isToggledOff("chooseBoolean", ctx)) return { kind: "force-show" };
  return {
    kind: "auto",
    respond: { type: "decision", value: false },
    reason: `boolean prompt toggled off; defaulting to decline`,
  };
};
