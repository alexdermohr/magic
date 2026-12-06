import { describe, expect, it } from "vitest";
import type { Prompt } from "@/protocol";
import { autoPassOutput, passOutput } from "./playerActions";

function prompt(type: Prompt["input"]["type"]): Prompt {
  return { input: { type } } as Prompt;
}

describe("priority pass intent", () => {
  it("automatically passes only the currently offered priority window", () => {
    expect(autoPassOutput(prompt("chooseAction"))).toEqual({
      type: "pass",
      exhaustStack: false,
    });
  });

  it("never automatically declines combat, payment, mulligan or other decisions", () => {
    for (const type of [
      "chooseAttackers",
      "chooseBlockers",
      "payManaCost",
      "mulligan",
      "chooseBoardTargets",
    ] as const) {
      expect(autoPassOutput(prompt(type))).toBeNull();
    }
    expect(autoPassOutput(null)).toBeNull();
  });

  it("keeps explicitly selected phase and stack yields available", () => {
    const priority = prompt("chooseAction");
    const until = { playerId: "player-1", phase: "endOfTurn", throughCombat: true } as const;
    expect(passOutput(priority, until)).toEqual({ type: "pass", until, exhaustStack: false });
    expect(passOutput(priority, null, true)).toEqual({
      type: "pass",
      until: undefined,
      exhaustStack: true,
    });
    expect(passOutput(prompt("chooseBlockers"), null)).toEqual({
      type: "declareBlockers",
      assignments: [],
    });
  });
});
