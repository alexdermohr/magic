/** @vitest-environment jsdom */

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Prompt } from "@/protocol";
import { useCombatState } from "./useCombatState";

describe("combat-wide blocker limit", () => {
  let container: HTMLDivElement;
  let root: Root;
  let combat: ReturnType<typeof useCombatState>;

  function Harness({ cap, min = 1 }: { cap?: number; min?: number }) {
    const prompt: Prompt = {
      input: {
        type: "chooseBlockers",
        attackers: [
          {
            attackerId: "a1",
            validBlockerIds: ["b1", "b2"],
            minBlockers: min,
            mustBeBlocked: false,
          },
          { attackerId: "a2", validBlockerIds: ["b1", "b2"], minBlockers: 1, mustBeBlocked: false },
        ],
        availableBlockerIds: ["b1", "b2"],
        maxTotalBlockers: cap,
      },
    };
    combat = useCombatState({
      promptType: "chooseBlockers",
      currentPrompt: prompt,
      targetCard: vi.fn(),
      targetPlayer: vi.fn(),
      respond: vi.fn(),
      targetableCardIds: [],
      targetablePlayerIds: [],
      engineHasBlocks: false,
      engineHasAttackers: false,
      inCombat: true,
    });
    return null;
  }

  beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
  });

  it("reports excess blockers across different attackers and clears on removal", async () => {
    await act(async () => root.render(createElement(Harness, { cap: 1 })));
    await act(async () => combat.assignBlockPair("b1", "a1"));
    expect(combat.blockRequirement).toBeNull();
    await act(async () => combat.assignBlockPair("b2", "a2"));
    expect(combat.blockRequirement).toEqual({ kind: "totalMax", assigned: 2, count: 1 });
    await act(async () => combat.unassignBlock("b2"));
    expect(combat.blockRequirement).toBeNull();
  });

  it("does not stage an impossible minimum or a block at zero cap", async () => {
    await act(async () => root.render(createElement(Harness, { cap: 1, min: 2 })));
    await act(async () => combat.assignBlockPair("b1", "a1"));
    expect(combat.blockAssignments).toEqual([]);
    await act(async () => root.render(createElement(Harness, { cap: 0 })));
    await act(async () => combat.assignBlockPair("b1", "a2"));
    expect(combat.blockAssignments).toEqual([]);
  });

  it("keeps unrestricted legacy combat and per-attacker minimum validation", async () => {
    await act(async () => root.render(createElement(Harness, { min: 2 })));
    await act(async () => combat.assignBlockPair("b1", "a1"));
    expect(combat.blockRequirement).toEqual({
      attackerId: "a1",
      kind: "min",
      assigned: 1,
      count: 2,
    });
    await act(async () => combat.assignBlockPair("b2", "a1"));
    expect(combat.blockRequirement).toBeNull();
    expect(combat.blockAssignments).toHaveLength(2);
  });
});
