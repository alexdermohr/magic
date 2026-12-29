import { describe, expect, it } from "vitest";
import { headToHeadStats, rankedStats, sortRankedPlayers } from "./ranked.utils";

describe("ranked standings", () => {
  it("uses rated participation rather than lifetime win count", () => {
    expect(rankedStats({ wins: 3, losses: 2 })).toEqual({
      games: 5,
      winRate: 0.6,
      provisional: false,
    });
    const established = { wins: 8, losses: 12 };
    const newcomer = { wins: 3, losses: 2 };
    expect(sortRankedPlayers([established, newcomer])).toEqual([newcomer, established]);
  });

  it("keeps a small sample provisional", () => {
    const established = { wins: 2, losses: 3 };
    const newcomer = { wins: 1, losses: 0 };
    expect(rankedStats(newcomer)).toEqual({ games: 1, winRate: 1, provisional: true });
    expect(sortRankedPlayers([newcomer, established])).toEqual([established, newcomer]);
  });

  it("uses five rated games as the exact provisional boundary", () => {
    const established = { wins: 2, losses: 3 };
    const undefeated = { wins: 4, losses: 0 };
    expect(rankedStats(established).provisional).toBe(false);
    expect(rankedStats(undefeated).provisional).toBe(true);
    expect(sortRankedPlayers([undefeated, established])).toEqual([established, undefeated]);
  });

  it("uses the viewer's direct record and shows no rate without a direct result", () => {
    expect(headToHeadStats({ your_wins: 3, your_losses: 2 })).toEqual({
      games: 5,
      winRate: 0.6,
    });
    expect(headToHeadStats({ your_wins: 0, your_losses: 2 }).winRate).toBe(0);
    expect(headToHeadStats({ your_wins: 0, your_losses: 0 })).toEqual({
      games: 0,
      winRate: null,
    });
  });

  it("does not turn zero games into a zero-percent performance", () => {
    expect(rankedStats({ wins: 0, losses: 0 })).toEqual({
      games: 0,
      winRate: null,
      provisional: true,
    });
    expect(rankedStats({ wins: 0, losses: 5 }).winRate).toBe(0);
  });

  it("orders equal rates by sample size without mutating the source", () => {
    const short = { wins: 3, losses: 3 };
    const long = { wins: 5, losses: 5 };
    const players = [short, long];
    expect(sortRankedPlayers(players)).toEqual([long, short]);
    expect(players).toEqual([short, long]);
  });
});
