import type { Deck } from "@/protocol/deck";
import { stripUsernameTag } from "@/lib/username";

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

export function chooseRandomBotDecks(
  candidates: readonly BotDeckChoice[],
  count: number,
  occupiedNames: readonly string[],
  occupiedDecks: readonly Deck[],
  random = Math.random,
): BotDeckChoice[] {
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
  const result: BotDeckChoice[] = [];
  while (result.length < count && available.length) {
    const index = Math.floor(random() * available.length);
    result.push(available.splice(index, 1)[0]);
  }
  return result;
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
