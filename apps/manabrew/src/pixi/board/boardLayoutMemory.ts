import type { GridSlot } from "./types";

const KEY = "manabrew.boardLayout";

export interface RegionLayout {
  userSlots: Map<string, GridSlot>;
  zoneSlots: Map<string, GridSlot>;
}

export interface RegionMemory {
  layouts: Map<string, RegionLayout>;
  userPlacedCards: Set<string>;
  stacks: Map<string, string>;
}

type StoredRegion = {
  layouts: [string, { userSlots: [string, GridSlot][]; zoneSlots: [string, GridSlot][] }][];
  userPlacedCards: string[];
  stacks: [string, string][];
};

let current: { gameId: string; regions: Map<string, RegionMemory> } | null = null;

function readStored(gameId: string): Map<string, RegionMemory> {
  const regions = new Map<string, RegionMemory>();
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) ?? "null") as {
      gameId: string;
      regions: [string, StoredRegion][];
    } | null;
    if (stored?.gameId !== gameId) return regions;
    for (const [playerId, region] of stored.regions) {
      regions.set(playerId, {
        layouts: new Map(
          region.layouts.map(([shape, layout]) => [
            shape,
            { userSlots: new Map(layout.userSlots), zoneSlots: new Map(layout.zoneSlots) },
          ]),
        ),
        userPlacedCards: new Set(region.userPlacedCards),
        stacks: new Map(region.stacks),
      });
    }
  } catch {
    regions.clear();
  }
  return regions;
}

export function emptyRegionMemory(): RegionMemory {
  return { layouts: new Map(), userPlacedCards: new Set(), stacks: new Map() };
}

export function regionMemory(gameId: string, playerId: string): RegionMemory {
  if (current?.gameId !== gameId) current = { gameId, regions: readStored(gameId) };
  let memory = current.regions.get(playerId);
  if (!memory) {
    memory = emptyRegionMemory();
    current.regions.set(playerId, memory);
  }
  return memory;
}

/** iPadOS may discard a hidden app without another event, so the layout is
 *  written as soon as the page is hidden. */
export function storeBoardLayout(): void {
  if (!current) return;
  const regions = [...current.regions].map(([playerId, memory]): [string, StoredRegion] => [
    playerId,
    {
      layouts: [...memory.layouts].map(([shape, layout]) => [
        shape,
        { userSlots: [...layout.userSlots], zoneSlots: [...layout.zoneSlots] },
      ]),
      userPlacedCards: [...memory.userPlacedCards],
      stacks: [...memory.stacks],
    },
  ]);
  try {
    localStorage.setItem(KEY, JSON.stringify({ gameId: current.gameId, regions }));
  } catch (error) {
    console.warn("[board] could not store the board layout", error);
  }
}
