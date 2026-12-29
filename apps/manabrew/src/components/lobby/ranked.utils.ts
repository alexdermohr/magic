import type { RankedBlock, RankedGame, RankedInfo, RankedResult } from "@/protocol";
import { stripUsernameTag } from "@/lib/username";

const BLOCKED: Record<RankedBlock, string> = {
  tooFewPlayers: "Not counted yet: needs two players besides bots",
  unidentifiedPlayer: "Not counted: a player could not be identified",
  sharedIdentity: "Not counted: two seats belong to the same player",
};

export function rankedStatus(ranked: RankedInfo): string {
  if (!ranked.enabled) return "This game does not count";
  return ranked.blocked ? BLOCKED[ranked.blocked] : "Counts for wins and losses";
}

const UNRATED: Record<Exclude<RankedResult, "rated">, string> = {
  botWon: "Bot won, not counted",
  samePlayer: "One player on both sides, not counted",
  draw: "Draw, not counted",
  aborted: "Not finished, not counted",
};

export function gameResult(game: RankedGame): string {
  if (game.result !== "rated") return UNRATED[game.result];
  const winner = game.seats.find((seat) => seat.won);
  return `${stripUsernameTag(winner?.username ?? "")} won`;
}

export const MIN_RANKED_GAMES = 5;

type RankedCounts = { wins: number; losses: number };

export function rankedStats({ wins, losses }: RankedCounts) {
  const games = wins + losses;
  return {
    games,
    winRate: games === 0 ? null : wins / games,
    provisional: games < MIN_RANKED_GAMES,
  };
}

// Only games won by the viewer or this opponent belong to the direct record.
export function headToHeadStats(player: { your_wins: number; your_losses: number }) {
  const { games, winRate } = rankedStats({
    wins: player.your_wins,
    losses: player.your_losses,
  });
  return { games, winRate };
}

export function sortRankedPlayers<T extends RankedCounts>(players: readonly T[]): T[] {
  return [...players].sort((a, b) => {
    const left = rankedStats(a);
    const right = rankedStats(b);
    return (
      Number(left.provisional) - Number(right.provisional) ||
      (right.winRate ?? -1) - (left.winRate ?? -1) ||
      right.games - left.games
    );
  });
}
