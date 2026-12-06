import type { CardDto } from "@/protocol/game";
import type { CombatAssignment } from "./game.types";

export interface CombatSummary {
  attackerCount: number;
  blockedCount: number;
  unblockedCount: number;
  estimatedDamage: number | null;
  estimatedPlayerDamage: number | null;
  firstStrike: boolean;
}
export function summarizeCombat(
  attackerIds: string[],
  blocks: CombatAssignment[],
  resolveCard: (id: string) => CardDto | undefined,
  defenderId?: string,
): CombatSummary {
  const blocked = new Set(blocks.map((block) => block.attackerId));
  const blockedCount = attackerIds.filter((id) => blocked.has(id)).length;
  let estimatedDamage: number | null = 0;
  let estimatedPlayerDamage: number | null = defenderId == null ? null : 0;
  for (const id of attackerIds) {
    if (blocked.has(id)) continue;
    const card = resolveCard(id);
    const parsed = card?.power?.trim() ? Number(card.power) : NaN;
    const damage = Number.isSafeInteger(parsed)
      ? Math.max(0, parsed) *
        (card?.keywords.some((keyword) => keyword.toLowerCase().startsWith("double strike"))
          ? 2
          : 1)
      : null;
    estimatedDamage = estimatedDamage == null || damage == null ? null : estimatedDamage + damage;

    if (estimatedPlayerDamage == null) continue;
    const target = card?.attackTargetId ?? card?.attackingPlayerId;
    if (target == null) {
      estimatedPlayerDamage = null;
    } else if (target === defenderId) {
      estimatedPlayerDamage = damage == null ? null : estimatedPlayerDamage + damage;
    }
  }
  const firstStrike = [...attackerIds, ...blocks.map((block) => block.blockerId)].some((id) =>
    resolveCard(id)?.keywords.some((keyword) => /^(first|double) strike/i.test(keyword)),
  );
  return {
    attackerCount: attackerIds.length,
    blockedCount,
    unblockedCount: attackerIds.length - blockedCount,
    estimatedDamage,
    estimatedPlayerDamage,
    firstStrike,
  };
}
