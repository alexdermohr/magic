import { describe, expect, it } from "vitest";
import type { CardDto } from "@/protocol/game";
import { summarizeCombat } from "./combatSummary";

function card(power: string | null, keywords: string[] = [], attackTargetId = "me"): CardDto {
  return { power, keywords, attackingPlayerId: "me", attackTargetId } as CardDto;
}

describe("summarizeCombat", () => {
  it("counts only unblocked damage directed at the defending player for life risk", () => {
    const cards: Record<string, CardDto> = {
      direct: card("3", ["Double strike"]),
      permanent: card("10", [], "walker"),
      blocked: card("20"),
      negative: card("-2"),
    };
    const summary = summarizeCombat(
      Object.keys(cards),
      [{ attackerId: "blocked", blockerId: "blocker" }],
      (id) => cards[id],
      "me",
    );
    expect(summary).toEqual({
      attackerCount: 4,
      blockedCount: 1,
      unblockedCount: 3,
      estimatedDamage: 16,
      estimatedPlayerDamage: 6,
      firstStrike: true,
    });
  });

  it("does not turn unresolved power or attack targets into a zero estimate", () => {
    expect(summarizeCombat(["unknown"], [], () => undefined, "me")).toMatchObject({
      estimatedDamage: null,
      estimatedPlayerDamage: null,
    });
    expect(summarizeCombat(["star"], [], () => card("*"), "me")).toMatchObject({
      estimatedDamage: null,
      estimatedPlayerDamage: null,
    });
    expect(summarizeCombat(["unknown"], [], () => card(null, [], "walker"), "me")).toMatchObject({
      estimatedDamage: null,
      estimatedPlayerDamage: 0,
    });
  });

  it("uses the defending-player fallback when a direct attack has no explicit target", () => {
    const direct = { ...card("4"), attackTargetId: undefined };
    expect(summarizeCombat(["direct"], [], () => direct, "me").estimatedPlayerDamage).toBe(4);
  });
});
