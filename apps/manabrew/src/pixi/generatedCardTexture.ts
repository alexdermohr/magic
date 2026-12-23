import { CanvasSource, ImageSource, Texture } from "pixi.js";
import type { Rectangle } from "pixi.js";
import { cardRasterRebuilder, discardRenderedCards } from "@/lib/cardRenderer";
import { isBlankCardImage, releaseCardRaster, retainCardRaster } from "@/lib/cardRenderTypes";
import type { CardRaster } from "@/lib/cardRenderTypes";
import { getCardArtWindows, type CardArtWindow } from "@/lib/cardRenderGeometry";

interface SharedRasterSource {
  source: ImageSource | CanvasSource;
  refs: number;
  raster: CardRaster;
  release: () => void;
}

const artworkByTexture = new WeakMap<Texture, readonly CardArtWindow[]>();
const sourceByRaster = new WeakMap<CardRaster, SharedRasterSource>();
const liveSources = new Set<SharedRasterSource>();
const refreshListeners = new Set<() => void>();
let refreshGeneration = 0;
let refreshed = 0;
let refreshFailed = 0;
const NO_ART_WINDOWS: readonly CardArtWindow[] = [];

function acquireSharedSource(raster: CardRaster): SharedRasterSource {
  const existing = sourceByRaster.get(raster);
  if (existing && !existing.source.destroyed) {
    existing.refs++;
    return existing;
  }
  const release = retainCardRaster(raster);
  try {
    const options = {
      resource: raster,
      width: raster.width,
      height: raster.height,
      resolution: 1,
      autoGenerateMipmaps: true,
      addressMode: "clamp-to-edge" as const,
      scaleMode: "linear" as const,
      mipmapFilter: "linear" as const,
    };
    const source =
      "getContext" in raster
        ? new CanvasSource({ ...options, resource: raster, autoDensity: false })
        : new ImageSource({ ...options, resource: raster });
    const entry: SharedRasterSource = { source, refs: 1, raster, release };
    source.once("destroy", () => {
      if (sourceByRaster.get(entry.raster) === entry) sourceByRaster.delete(entry.raster);
      liveSources.delete(entry);
      entry.release();
    });
    sourceByRaster.set(raster, entry);
    liveSources.add(entry);
    return entry;
  } catch (error) {
    release();
    throw error;
  }
}

export function onCardTextureRefresh(listener: () => void): () => void {
  refreshListeners.add(listener);
  return () => refreshListeners.delete(listener);
}

export function notifyCardTextureRefresh(): void {
  for (const listener of refreshListeners) listener();
}

function replaceRaster(entry: SharedRasterSource, raster: CardRaster): void {
  const { raster: previous, release } = entry;
  if (sourceByRaster.get(previous) === entry) sourceByRaster.delete(previous);
  if (!sourceByRaster.has(raster)) sourceByRaster.set(raster, entry);
  entry.raster = raster;
  entry.release = retainCardRaster(raster);
  entry.source.resource = raster;
  entry.source.update();
  release();
}

/** Composed faces lose their pixels together with the WebGL context, so build them again. */
export async function refreshGeneratedCardTextures(): Promise<void> {
  const generation = ++refreshGeneration;
  discardRenderedCards();
  for (const entry of liveSources) {
    const raster = await cardRasterRebuilder(entry.raster)?.().catch(() => {
      refreshFailed++;
      return undefined;
    });
    if (!raster) continue;
    const current = generation === refreshGeneration;
    if (current && !entry.source.destroyed && raster !== entry.raster) {
      replaceRaster(entry, raster);
      refreshed++;
      notifyCardTextureRefresh();
    }
    releaseCardRaster(raster);
    if (!current) return;
  }
}

export function generatedCardHealth() {
  const faces = [...liveSources].filter(({ raster }) => cardRasterRebuilder(raster));
  return {
    composed: faces.length,
    composedBlank: faces.filter(({ raster }) =>
      isBlankCardImage(raster, raster.width, raster.height),
    ).length,
    composedRefreshed: refreshed,
    composedRefreshFailed: refreshFailed,
  };
}

export function createGeneratedCardTexture(raster: CardRaster, frame?: Rectangle): Texture {
  const shared = acquireSharedSource(raster);
  const texture = new Texture({ frame, source: shared.source });
  let released = false;
  const originalDestroy = texture.destroy.bind(texture);
  texture.destroy = (destroySource = false) => {
    if (released) return;
    released = true;
    shared.refs = Math.max(0, shared.refs - 1);
    originalDestroy(destroySource && shared.refs === 0);
  };
  artworkByTexture.set(texture, getCardArtWindows(raster));
  return texture;
}

export function getGeneratedCardArtWindows(texture: Texture): readonly CardArtWindow[] {
  return artworkByTexture.get(texture) ?? NO_ART_WINDOWS;
}
