/**
 * Runtime patches for Pixi v8 bugs we've hit in practice.
 *
 * Side-effect module — import it once at the top of any entry that uses
 * Pixi (BoardCanvas / BoardOverlayCanvas). The patches apply to the
 * singleton exports, so a single import protects the whole app.
 */

import {
  Application,
  CanvasPool,
  CanvasTextSystem,
  GCSystem,
  RenderGroup,
  TexturePool,
} from "pixi.js";
import type { Container, Text } from "pixi.js";

/**
 * Tear down a Pixi `Application` without releasing resources shared by other
 * live renderers.
 */
export function destroyPixiApp(app: Application | null | undefined): void {
  if (!app) return;
  let destroyThrew = false;
  try {
    app.destroy({ removeView: true });
  } catch (err) {
    destroyThrew = true;
    console.warn("[pixi] app.destroy threw during teardown:", err);
  }
  if (!destroyThrew) return;
  try {
    const renderer = app.renderer as unknown as {
      gl?: WebGLRenderingContext | WebGL2RenderingContext;
    } | null;
    const gl = renderer?.gl;
    if (gl && !gl.isContextLost()) {
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    }
  } catch {
    // Renderer torn down or context already gone; ignore.
  }
}

let patched = false;

export function installPixiPatches(): void {
  if (patched) return;
  patched = true;
  patchRenderGroupOnRender();
  patchContextRestore();
  patchGcUnload();

  // Pixi v8 crashes with `undefined is not an object (evaluating
  // 'this._texturePool[key].push')` when a texture is returned whose
  // `uid` isn't present in `_poolKeyHash` — e.g. during renderer teardown
  // when the text system's GC manager releases cached text textures after
  // the pool has been cleared. The upstream fix is a one-line guard that
  // checks the pool array exists before pushing. We apply it at runtime.
  //
  // Upstream bug: https://github.com/pixijs/pixijs/blob/main/src/rendering/renderers/shared/texture/TexturePool.ts#L112
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const pool: any = TexturePool;
  const original = pool.returnTexture?.bind(pool);
  if (typeof original !== "function") return;

  pool.returnTexture = function patchedReturnTexture(renderTexture: unknown, resetStyle?: boolean) {
    try {
      const rt = renderTexture as { uid?: number };
      const key = rt?.uid != null ? this._poolKeyHash?.[rt.uid] : undefined;
      if (key == null || !Array.isArray(this._texturePool?.[key])) {
        // The pool has no slot for this texture — nothing to return. This
        // can happen when the renderer is torn down and the GC manager
        // releases text cache entries after the pool has been cleared.
        return;
      }
      original(renderTexture, resetStyle);
    } catch (err) {
      // Swallow so a Pixi internal bug can't crash the React tree mid
      // teardown. We log once for visibility.
      console.warn("[pixi] TexturePool.returnTexture guard swallowed:", err);
    }
  };
}
type OnRenderEntry = { _onRender?: ((renderer: unknown) => void) | null };
type OnRenderList = { _onRenderContainers: OnRenderEntry[] | null };

// Pixi 8.18 can re-register render callbacks and leave cleared callbacks behind.
export function patchRenderGroupOnRender(): void {
  const proto = RenderGroup.prototype as unknown as {
    addOnRender(this: OnRenderList, container: OnRenderEntry): void;
    removeOnRender(this: OnRenderList, container: OnRenderEntry): void;
    runOnRender(this: OnRenderList, renderer: unknown): void;
  };
  proto.addOnRender = function addOnRender(container) {
    const entries = this._onRenderContainers;
    if (entries && !entries.includes(container)) entries.push(container);
  };
  proto.removeOnRender = function removeOnRender(container) {
    const entries = this._onRenderContainers;
    if (!entries) return;
    const index = entries.indexOf(container);
    if (index !== -1) entries.splice(index, 1);
  };
  proto.runOnRender = function runOnRender(renderer) {
    const entries = this._onRenderContainers;
    if (!entries) return;
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      const callback = entry._onRender;
      if (typeof callback === "function") callback.call(entry, renderer);
      else entries.splice(i--, 1);
    }
  };
}

type RestorableRenderer = {
  lastObjectRendered?: Container | null;
  renderPipes?: {
    text?: {
      _managedTexts: { items: Record<string, (Text & { _didTextUpdate: boolean }) | null> };
    };
  };
};

/**
 * After a lost WebGL context Pixi uploads every texture again from its source.
 * That blanks two kinds: text, whose drawing canvas went back to a shared pool
 * right after the first upload, and `cacheAsTexture` containers, which only
 * ever existed on the GPU. iPadOS drops the context mid-game, leaving a board
 * without life totals, counters or placeholder names. The pooled canvases are
 * dropped because they lost their state too. Pixi calls this method
 * on every system, for each renderer, once the context is back.
 */
export function patchContextRestore(): void {
  const proto = CanvasTextSystem.prototype as unknown as {
    contextChange(this: { _renderer: RestorableRenderer }): void;
  };
  proto.contextChange = function contextChange() {
    const { lastObjectRendered, renderPipes } = this._renderer;
    const pool = CanvasPool as unknown as { _canvasPool: Record<string, unknown[]> };
    for (const canvases of Object.values(pool._canvasPool)) canvases.length = 0;
    for (const text of Object.values(renderPipes?.text?._managedTexts.items ?? {})) {
      if (!text || text.destroyed) continue;
      text.unload();
      text._didTextUpdate = true;
    }
    const redrawCaches = (container: Container): void => {
      if (container.isCachedAsTexture) container.updateCacheTexture();
      for (const child of container.children) redrawCaches(child);
    };
    if (lastObjectRendered && !lastObjectRendered.destroyed) redrawCaches(lastObjectRendered);
  };
}

type CollectableResource = {
  autoGarbageCollect: boolean;
  renderGroup?: { structureDidChange: boolean } | null;
  parentRenderGroup?: { structureDidChange: boolean } | null;
  _gcLastUsed: number;
  _gcData: unknown;
  unload(): void;
};
type ManagedHash = {
  context: Record<string, Record<string, CollectableResource | null>>;
  hash: string;
  type: string;
};

/**
 * Pixi 8.18 forgets an unused resource before unloading it, so its owner finds
 * nothing to release: textures and buffers are never deleted from the GPU and
 * text never returns its pooled texture. Unload first, as Pixi 8.19 does.
 */
export function patchGcUnload(): void {
  const proto = GCSystem.prototype as unknown as {
    maxUnusedTime: number;
    updateRenderableGCTick(resource: CollectableResource, now: number): void;
    runOnHash(entry: ManagedHash, now: number): void;
  };
  const original = proto.runOnHash;
  proto.runOnHash = function runOnHash(entry, now) {
    const items = entry.context[entry.hash];
    for (const key in items) {
      const resource = items[key];
      if (!resource?.autoGarbageCollect || resource._gcLastUsed === -1) continue;
      if (entry.type === "renderable") this.updateRenderableGCTick(resource, now);
      if (now - resource._gcLastUsed < this.maxUnusedTime) continue;
      const group = resource.renderGroup ?? resource.parentRenderGroup;
      if (entry.type === "renderable" && group) group.structureDidChange = true;
      resource.unload();
      resource._gcData = null;
      resource._gcLastUsed = -1;
      items[key] = null;
    }
    original.call(this, entry, now);
  };
}
