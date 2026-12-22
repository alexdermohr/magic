import { describe, expect, it } from "vitest";
import { rebuildDelay } from "./contextRebuild";

const MINUTE = 60_000;

describe("rebuildDelay", () => {
  it("waits longer after each recent rebuild", () => {
    expect(rebuildDelay([], 0)).toBe(5_000);
    expect(rebuildDelay([0], 1_000)).toBe(10_000);
    expect(rebuildDelay([0, 1_000], 2_000)).toBe(20_000);
  });

  it("holds back once three rebuilds happened within ten minutes", () => {
    expect(rebuildDelay([0, 10_000, 30_000], MINUTE)).toBe(9 * MINUTE);
  });

  it("starts over after a stable period", () => {
    expect(rebuildDelay([0, 10_000, 30_000], 11 * MINUTE)).toBe(5_000);
  });
});
