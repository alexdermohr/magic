import type { CardFaceSnapshot } from "@/lib/cardRenderSnapshot";
import { closeRaster } from "card-glint/canvas";

export type CardRaster = HTMLCanvasElement | ImageBitmap;
export type CardRenderTier = "table" | "native" | "inspect";

interface RasterOwner {
  refs: number;
  bytes: number;
  dispose?: () => void;
}

const owners = new Map<CardRaster, RasterOwner>();
let closedRasters = 0;
let peakRasterBytes = 0;
const copies = { domRasterCopies: 0, encodingRasterCopies: 0, rasterCopyBytes: 0 };

export function recordCardRasterCopy(
  width: number,
  height: number,
  kind: "dom" | "encoding",
): void {
  if (kind === "dom") copies.domRasterCopies++;
  else copies.encodingRasterCopies++;
  copies.rasterCopyBytes += width * height * 4;
}

export function ownCardRaster(source: CardRaster, bytes: number, dispose?: () => void): void {
  if (owners.has(source)) throw new Error("Card raster already has an owner");
  owners.set(source, { refs: 1, bytes, dispose });
  peakRasterBytes = Math.max(peakRasterBytes, cardRasterStats().rasterBytes);
}

export function retainCardRaster(source: CardRaster): () => void {
  const owner = owners.get(source);
  if (owner) owner.refs++;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    releaseCardRaster(source);
  };
}

export function releaseCardRaster(source: CardRaster): void {
  const owner = owners.get(source);
  if (!owner || --owner.refs > 0) return;
  owners.delete(source);
  owner.dispose?.();
  closeRaster(source);
  closedRasters++;
}

export function cardRasterStats(cachedSources?: ReadonlySet<CardRaster>) {
  let rasterBytes = 0;
  let rasterReferences = 0;
  let activeRasterBytes = 0;
  for (const [source, owner] of owners) {
    rasterBytes += owner.bytes;
    rasterReferences += owner.refs;
    if (owner.refs > Number(Boolean(cachedSources?.has(source)))) activeRasterBytes += owner.bytes;
  }
  return {
    ...copies,
    rasterBytes,
    activeRasterBytes,
    idleRasterBytes: rasterBytes - activeRasterBytes,
    rasterReferences,
    liveRasters: owners.size,
    closedRasters,
    peakRasterBytes,
  };
}

export const BLANK_CARD_FACE = "Card face is blank";
const PROBE = 4;

export function isBlankCardImage(source: CanvasImageSource): boolean {
  return countBlankCardImages([source]) > 0;
}

/**
 * A face without a single visible pixel was lost by the GPU process, and so was one
 * that can no longer be drawn or read. All are read at once: each readback waits for the GPU.
 */
export function countBlankCardImages(images: readonly CanvasImageSource[]): number {
  if (images.length === 0) return 0;
  const width = images.length * PROBE;
  const canvas =
    typeof document === "undefined"
      ? new OffscreenCanvas(width, PROBE)
      : Object.assign(document.createElement("canvas"), { width, height: PROBE });
  const context = canvas.getContext("2d") as
    | CanvasRenderingContext2D
    | OffscreenCanvasRenderingContext2D
    | null;
  if (!context) return 0;
  try {
    images.forEach((image, index) => {
      try {
        context.drawImage(image, index * PROBE, 0, PROBE, PROBE);
      } catch {
        // A closed image stays blank.
      }
    });
    const { data } = context.getImageData(0, 0, width, PROBE);
    const visible = new Set<number>();
    for (let pixel = 0; pixel < width * PROBE; pixel++)
      if (data[pixel * 4 + 3] !== 0) visible.add(Math.floor((pixel % width) / PROBE));
    return images.length - visible.size;
  } catch {
    return images.length;
  } finally {
    canvas.width = 0;
  }
}

export const CARD_RENDER_TIER_WIDTH = { table: 244, native: 488, inspect: 732 } as const;
export const CARD_RENDER_TIERS: readonly CardRenderTier[] = ["table", "native", "inspect"];

export function selectCardRenderTier(
  projectedWidth: number,
  projectedHeight?: number,
  density = globalThis.devicePixelRatio ?? 1,
  previous?: CardRenderTier,
  flipping = false,
): CardRenderTier {
  const height = projectedHeight ?? 0;
  const rotated = height > 0 && projectedWidth > height;
  const pixels =
    Math.max(rotated ? height : projectedWidth, (rotated ? projectedWidth : height) * (488 / 680)) *
    Math.max(1, Math.min(2, density));
  const suitable =
    CARD_RENDER_TIERS.find((tier) => pixels <= CARD_RENDER_TIER_WIDTH[tier]) ?? "inspect";
  if (!previous || previous === suitable) return suitable;
  const current = CARD_RENDER_TIERS.indexOf(previous);
  const next = CARD_RENDER_TIERS.indexOf(suitable);
  if (next > current) return pixels > CARD_RENDER_TIER_WIDTH[previous] * 1.1 ? suitable : previous;
  if (flipping || pixels >= CARD_RENDER_TIER_WIDTH[CARD_RENDER_TIERS[current - 1]!] * 0.85)
    return previous;
  return suitable;
}

export interface CardSnapshot extends CardFaceSnapshot {
  card_faces?: readonly CardFaceSnapshot[];
  keywords?: string[];
  rarity?: string;
  set?: string;
  collector_number?: string;
  frame?: string;
  frame_effects?: string[];
  border_color?: string;
  security_stamp?: string;
  full_art?: boolean;
  textless?: boolean;
  promo_types?: string[];
  lang?: string;
  released_at?: string;
}
