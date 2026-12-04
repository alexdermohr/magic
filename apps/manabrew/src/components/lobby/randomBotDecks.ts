import type { Deck } from "@/protocol/deck";
import { stripUsernameTag } from "@/lib/username";

export const BOT_BRACKET_FILTERS = [
  { value: "all", label: "Any bracket" },
  { value: "low", label: "1–2 · Casual" },
  { value: "3", label: "3 · Upgraded" },
  { value: "high", label: "4–5 · High power" },
] as const;

export type BotBracketFilter = (typeof BOT_BRACKET_FILTERS)[number]["value"];

export interface BotDeckChoice {
  name: string;
  deck: Deck;
  commanderName?: string;
}

export function botDeckNameKey(name: string): string {
  return name.trim().toLocaleLowerCase();
}

export function botDeckFingerprint(deck: Deck): string {
  const section = (cards: Deck["cards"]) =>
    cards.map((card) => card.identity.name.trim().toLowerCase()).sort();
  return JSON.stringify([
    deck.format ?? "standard",
    section(deck.cards),
    section(deck.sideboard),
    section(deck.commanders ?? []),
    section(deck.attractions ?? []),
    section(deck.contraptions ?? []),
    section(deck.schemes ?? []),
    section(deck.planes ?? []),
    section(deck.companion ? [deck.companion] : []),
  ]);
}

export function chooseRandomBotDecks<T extends BotDeckChoice>(
  candidates: readonly T[],
  count: number,
  occupiedNames: readonly string[],
  occupiedDecks: readonly Deck[],
  random = Math.random,
): T[] {
  const names = new Set(occupiedNames.map(botDeckNameKey));
  const fingerprints = new Set(occupiedDecks.map(botDeckFingerprint));
  const available = candidates.filter((candidate) => {
    const name = botDeckNameKey(candidate.name);
    const fingerprint = botDeckFingerprint(candidate.deck);
    if (!name || names.has(name) || fingerprints.has(fingerprint)) return false;
    names.add(name);
    fingerprints.add(fingerprint);
    return true;
  });
  const result: T[] = [];
  while (result.length < count && available.length) {
    const index = Math.floor(random() * available.length);
    result.push(available.splice(index, 1)[0]);
  }
  return result;
}

export async function chooseRandomBracketBotDecks<T extends BotDeckChoice>(
  candidates: readonly T[],
  count: number,
  occupiedNames: readonly string[],
  occupiedDecks: readonly Deck[],
  filter: BotBracketFilter,
  resolveBracket: (deck: Deck) => Promise<number>,
  concurrency: number,
  random = Math.random,
): Promise<{ chosen: T[]; unrated: number }> {
  if (filter === "all" || count <= 0) {
    return {
      chosen: chooseRandomBotDecks(candidates, count, occupiedNames, occupiedDecks, random),
      unrated: 0,
    };
  }
  const pool = chooseRandomBotDecks(
    candidates,
    candidates.length,
    occupiedNames,
    occupiedDecks,
    random,
  );
  const chosen: T[] = [];
  let unrated = 0;
  for (let i = 0; i < pool.length && chosen.length < count; i += concurrency) {
    const batch = pool.slice(i, i + concurrency);
    const ratings = await Promise.allSettled(batch.map(({ deck }) => resolveBracket(deck)));
    ratings.forEach((rating, index) => {
      if (rating.status !== "fulfilled" || ![1, 2, 3, 4, 5].includes(rating.value)) {
        unrated++;
        return;
      }
      const bracket = rating.value;
      const matches =
        filter === "low" ? bracket <= 2 : filter === "high" ? bracket >= 4 : bracket === 3;
      if (matches && chosen.length < count) chosen.push(batch[index]);
    });
  }
  return { chosen, unrated };
}

export function botUsername(deckName: string, occupied: readonly string[]): string {
  const base = stripUsernameTag(deckName.trim()) || "Bot";
  const used = new Set(occupied);
  const start = Math.floor(Math.random() * 9000);
  for (let offset = 0; offset < 9000; offset++) {
    const candidate = `${base}@${1000 + ((start + offset) % 9000)}`;
    if (!used.has(candidate)) return candidate;
  }
  throw new Error("No unique bot name available.");
}
