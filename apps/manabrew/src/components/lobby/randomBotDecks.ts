import type { Deck } from "@/protocol/deck";
import { stripUsernameTag } from "@/lib/username";
import { STORAGE_KEYS } from "@/lib/constants";

export const BOT_BRACKET_FILTERS = [
  { value: "all", label: "Any bracket" },
  { value: "low", label: "1–2 · Casual" },
  { value: "3", label: "3 · Upgraded" },
  { value: "high", label: "4–5 · High power" },
] as const;

export type BotBracketFilter = (typeof BOT_BRACKET_FILTERS)[number]["value"];
export type ExactBotBracket = 1 | 2 | 3 | 4 | 5;

export function isExactBotBracket(value: unknown): value is ExactBotBracket {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 5;
}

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

// Local preference only, never a deck source. Record accepted starts, not rerolls.
const HISTORY_GAMES = 12;
const MAX_OPPONENTS_PER_GAME = 7;

function browserStorage(): Storage | undefined {
  try {
    return typeof window === "undefined" ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}

function readBotGames(storage = browserStorage()): string[][] {
  try {
    const value: unknown = JSON.parse(storage?.getItem(STORAGE_KEYS.BOT_OPPONENT_HISTORY) ?? "[]");
    if (!Array.isArray(value)) return [];
    return value
      .filter(Array.isArray)
      .map((game) =>
        [
          ...new Set(
            game
              .filter((name): name is string => typeof name === "string")
              .map(botDeckNameKey)
              .filter(Boolean),
          ),
        ].slice(0, MAX_OPPONENTS_PER_GAME),
      )
      .filter((game) => game.length > 0)
      .slice(-HISTORY_GAMES);
  } catch {
    return [];
  }
}

export function recentBotDeckNames(storage = browserStorage()): string[] {
  return readBotGames(storage).flat();
}

export function recordBotGame(opponents: readonly string[], storage = browserStorage()): void {
  const names = [...new Set(opponents.map(botDeckNameKey).filter(Boolean))].slice(
    0,
    MAX_OPPONENTS_PER_GAME,
  );
  if (!names.length) return;
  try {
    storage?.setItem(
      STORAGE_KEYS.BOT_OPPONENT_HISTORY,
      JSON.stringify([...readBotGames(storage), names].slice(-HISTORY_GAMES)),
    );
  } catch {
    // An unavailable or full storage must not block playing.
  }
}

function distinctAvailable<T extends BotDeckChoice>(
  candidates: readonly T[],
  occupiedNames: readonly string[],
  occupiedDecks: readonly Deck[],
): T[] {
  const names = new Set(occupiedNames.map(botDeckNameKey));
  const fingerprints = new Set(occupiedDecks.map(botDeckFingerprint));
  return candidates.filter((candidate) => {
    const name = botDeckNameKey(candidate.name);
    const fingerprint = botDeckFingerprint(candidate.deck);
    if (!name || names.has(name) || fingerprints.has(fingerprint)) return false;
    names.add(name);
    fingerprints.add(fingerprint);
    return true;
  });
}

// Approximate strategic similarity from actual nonland card lists, without
// a manually maintained archetype catalogue. Never exclude on similarity.
function strategyCards(deck: Deck): Set<string> {
  return new Set(
    [...deck.cards, ...(deck.commanders ?? [])]
      .filter((card) => !card.types?.includes("Land"))
      .map((card) => botDeckNameKey(card.identity.name)),
  );
}

function similarity(a: Set<string>, b: Set<string>): number {
  let shared = 0;
  for (const card of a) if (b.has(card)) shared++;
  const union = a.size + b.size - shared;
  return union ? shared / union : 0;
}

function drawDecks<T extends BotDeckChoice>(
  pool: T[],
  count: number,
  occupiedDecks: readonly Deck[],
  recentNames: readonly string[],
  random: () => number,
): T[] {
  const frequencies = new Map<string, number>();
  for (const name of recentNames) {
    const key = botDeckNameKey(name);
    frequencies.set(key, (frequencies.get(key) ?? 0) + 1);
  }
  const strategies = occupiedDecks.filter((deck) => deck.format === "commander").map(strategyCards);
  const cardSets = new Map(pool.map((candidate) => [candidate, strategyCards(candidate.deck)]));
  const result: T[] = [];
  while (result.length < count && pool.length) {
    const weights = pool.map((candidate) => {
      const frequency = frequencies.get(botDeckNameKey(candidate.name)) ?? 0;
      const overlap =
        candidate.deck.format === "commander"
          ? Math.max(0, ...strategies.map((cards) => similarity(cards, cardSets.get(candidate)!)))
          : 0;
      return Math.max(0.25, 1 / (1 + frequency * 0.25 + overlap));
    });
    let target = random() * weights.reduce((sum, weight) => sum + weight, 0);
    let index = 0;
    while (index < pool.length - 1 && target >= weights[index]) {
      target -= weights[index++];
    }
    const selected = pool.splice(index, 1)[0];
    result.push(selected);
    if (selected.deck.format === "commander") strategies.push(cardSets.get(selected)!);
  }
  return result;
}

export function chooseRandomBotDecks<T extends BotDeckChoice>(
  candidates: readonly T[],
  count: number,
  occupiedNames: readonly string[],
  occupiedDecks: readonly Deck[],
  random = Math.random,
  recentNames: readonly string[] = [],
): T[] {
  return drawDecks(
    distinctAvailable(candidates, occupiedNames, occupiedDecks),
    count,
    occupiedDecks,
    recentNames,
    random,
  );
}

export async function chooseRandomBracketBotDecks<T extends BotDeckChoice>(
  candidates: readonly T[],
  count: number,
  occupiedNames: readonly string[],
  occupiedDecks: readonly Deck[],
  filter: BotBracketFilter | ExactBotBracket,
  resolveBracket: (deck: Deck) => Promise<number>,
  concurrency: number,
  random = Math.random,
  recentNames: readonly string[] = [],
): Promise<{ chosen: T[]; unrated: number }> {
  if (filter === "all" || count <= 0) {
    return {
      chosen: chooseRandomBotDecks(
        candidates,
        count,
        occupiedNames,
        occupiedDecks,
        random,
        recentNames,
      ),
      unrated: 0,
    };
  }
  const pool = distinctAvailable(candidates, occupiedNames, occupiedDecks);
  const batchSize = Number.isFinite(concurrency) ? Math.max(1, Math.floor(concurrency)) : 1;
  const chosen: T[] = [];
  let unrated = 0;
  while (pool.length && chosen.length < count) {
    const batch = drawDecks(
      pool,
      batchSize,
      [...occupiedDecks, ...chosen.map(({ deck }) => deck)],
      recentNames,
      random,
    );
    const ratings = await Promise.allSettled(batch.map(({ deck }) => resolveBracket(deck)));
    ratings.forEach((rating, index) => {
      if (rating.status !== "fulfilled" || ![1, 2, 3, 4, 5].includes(rating.value)) {
        unrated++;
        return;
      }
      const bracket = rating.value;
      const matches =
        typeof filter === "number"
          ? bracket === filter
          : filter === "low" ? bracket <= 2 : filter === "high" ? bracket >= 4 : bracket === 3;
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
