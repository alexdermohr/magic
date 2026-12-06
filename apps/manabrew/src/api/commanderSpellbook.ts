import { platformFetch } from "@/lib/platformFetch";
import { getPlatformType } from "@/platform";

const COMMANDER_SPELLBOOK_API = "https://backend.commanderspellbook.com";

function apiBase(): string {
  return getPlatformType() === "tauri" ? COMMANDER_SPELLBOOK_API : "/spellbook-api";
}

interface DeckEntry {
  card: string;
  quantity: number;
}

export interface SpellbookComboCard {
  name: string;
  typeLine?: string;
  imageUriFrontNormal?: string | null;
}

export interface SpellbookCombo {
  id: string;
  description: string;
  status: string;
  identity: string;
  popularity: number | null;
  manaNeeded: string;
  manaValueNeeded: number;
  easyPrerequisites: string;
  notablePrerequisites: string;
  uses: { card: SpellbookComboCard; quantity: number }[];
  /** Wildcard cards are additional required combo pieces, not optional context. */
  requires?: { template: { id: number; name: string }; quantity: number }[];
  produces: { feature: { name: string } }[];
}

/** Spellbook variants may require both named cards and wildcard templates. */
export function comboCardCount(combo: SpellbookCombo): number {
  const requirements = combo.requires ?? [];
  if (combo.id.includes("--") && !requirements.length) {
    throw new Error("Missing required cards for Commander Spellbook template variant.");
  }
  const pieces = [...combo.uses, ...requirements];
  if (
    !pieces.length ||
    pieces.some(({ quantity }) => !Number.isInteger(quantity) || quantity < 1)
  ) {
    throw new Error("Invalid Commander Spellbook combo card count.");
  }
  return pieces.reduce((count, { quantity }) => count + quantity, 0);
}

/** EDHREC's concrete combo ID must describe the same cards, not the prefix
 * of a different generic variant. Template combos use the fallback estimate. */
export function isConcreteTwoCardCombo(combo: SpellbookCombo): boolean {
  return comboCardCount(combo) <= 2 && !combo.requires?.length && /^\d+(?:-\d+)?$/.test(combo.id);
}

export interface FindMyCombosResult {
  identity: string;
  included: SpellbookCombo[];
  almostIncluded: SpellbookCombo[];
}

interface FindMyCombosResponse {
  results: FindMyCombosResult;
}

function toEntries(names: string[]): DeckEntry[] {
  const counts = new Map<string, number>();
  for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);
  return [...counts].map(([card, quantity]) => ({ card, quantity }));
}

export async function findMyCombos(
  commanders: string[],
  main: string[],
): Promise<FindMyCombosResult> {
  const response = await platformFetch(`${apiBase()}/find-my-combos`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ commanders: toEntries(commanders), main: toEntries(main) }),
  });
  if (!response.ok) {
    throw new Error(`Commander Spellbook request failed (HTTP ${response.status})`);
  }
  const data: FindMyCombosResponse = await response.json();
  return data.results;
}
