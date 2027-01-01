/** @vitest-environment jsdom */

import { afterEach, describe, expect, it, vi } from "vitest";
import type { Application } from "pixi.js";
import { OverlayRenderScheduler, overlayResolution } from "./overlayRuntime";

vi.mock("@/lib/responsive", () => ({
  isCoarsePointer: () => false,
}));

function browser(userAgent: string, platform: string, maxTouchPoints: number, dpr = 2) {
  for (const [key, value] of Object.entries({ userAgent, platform, maxTouchPoints }))
    Object.defineProperty(navigator, key, { configurable: true, value });
  Object.defineProperty(window, "devicePixelRatio", { configurable: true, value: dpr });
}

afterEach(() => vi.unstubAllGlobals());

describe("overlayResolution", () => {
  it("recovers a transparent live face without context loss, even after cache eviction", async () => {
    const source = () => document.createElement("canvas");
    const first = source(), second = source(), repaired = source();
    const blank = new Set<HTMLCanvasElement>();
    const discard = vi.fn();
    const rebuild = vi.fn().mockResolvedValueOnce(second).mockResolvedValueOnce(repaired);
    vi.doMock("@/lib/cardRenderer", () => ({
      discardRenderedCards: discard, cardRasterRebuilder: () => rebuild,
    }));
    vi.doMock("@/lib/cardRenderTypes", () => ({
      countBlankCardImages: (faces: HTMLCanvasElement[]) => faces.filter((face) => blank.has(face)).length,
      retainCardRaster: () => () => {}, releaseCardRaster: () => {},
    }));
    const frames: (() => Promise<void>)[] = [];
    vi.stubGlobal("requestAnimationFrame", (fn: () => Promise<void>) => frames.push(fn));
    try {
      const { checkCardFaces, createGeneratedCardTexture, generatedCardHealth, refreshGeneratedCardTextures } =
        await import("../generatedCardTexture");
      const texture = createGeneratedCardTexture(first);
      checkCardFaces();
      expect(frames).toHaveLength(1);
      await frames.shift()!();
      expect(discard).not.toHaveBeenCalled();
      blank.add(first);
      blank.add(second);
      expect(generatedCardHealth().composedBlank).toBe(1);
      checkCardFaces();
      await frames.shift()!();
      expect(texture.source.resource).toBe(repaired);
      expect(rebuild).toHaveBeenCalledTimes(2);
      expect(generatedCardHealth().composedBlank).toBe(0);
      blank.add(repaired);
      const restored = source();
      rebuild.mockResolvedValueOnce(restored);
      const inFlight = refreshGeneratedCardTextures();
      checkCardFaces();
      await Promise.all([inFlight, frames.shift()!()]);
      expect(texture.source.resource).toBe(restored);
      expect(discard).toHaveBeenCalledTimes(3);
      texture.destroy(true);
      checkCardFaces();
      await frames.shift()!();
      expect(rebuild).toHaveBeenCalledTimes(3);
    } finally {
      vi.doUnmock("@/lib/cardRenderer");
      vi.doUnmock("@/lib/cardRenderTypes");
    }
  });

  it("limits iPad WebKit backing surfaces to 1.5x even in desktop Safari mode", () => {
    browser("Mozilla/5.0 Safari/605.1.15", "MacIntel", 5);
    expect(overlayResolution(1180, 820)).toBe(1.5);
  });

  it("preserves desktop crispness and the global pixel cap", () => {
    browser("Mozilla/5.0 Chrome/156", "Linux x86_64", 0);
    expect(overlayResolution(1180, 820)).toBe(2);
    expect(overlayResolution(4000, 3000)).toBeCloseTo(Math.sqrt(8_388_608 / (4000 * 3000)));
  });

  it("never upscales a 1x display", () => {
    browser("Mozilla/5.0 (iPad; CPU OS 26_7 like Mac OS X)", "iPad", 5, 1);
    expect(overlayResolution(1180, 820)).toBe(1);
  });
});

function schedulerHarness() {
  const canvas = document.createElement("canvas");
  const render = vi.fn();
  const update = vi.fn(() => false);
  const frames = new Map<number, FrameRequestCallback>();
  let frameId = 0;
  let hidden = false;
  Object.defineProperty(document, "hidden", {
    configurable: true,
    get: () => hidden,
  });
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    const id = ++frameId;
    frames.set(id, callback);
    return id;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => {
    frames.delete(id);
  });
  const app = { canvas, render } as unknown as Application;
  const scheduler = new OverlayRenderScheduler(app, update);
  return {
    canvas,
    scheduler,
    render,
    update,
    pending: () => frames.size,
    flush(timestamp = 16) {
      const callbacks = [...frames.values()];
      frames.clear();
      for (const callback of callbacks) callback(timestamp);
    },
    setHidden(value: boolean) {
      hidden = value;
      document.dispatchEvent(new Event("visibilitychange"));
    },
  };
}

describe("OverlayRenderScheduler after Safari WebGL context loss", () => {
  afterEach(() => {
    Reflect.deleteProperty(document, "hidden");
  });

  it("defers rendering during context loss and redraws a static prompt after restoration", () => {
    const h = schedulerHarness();
    h.scheduler.request();
    expect(h.pending()).toBe(1);

    const lost = new Event("webglcontextlost", { cancelable: true });
    h.canvas.dispatchEvent(lost);
    expect(lost.defaultPrevented).toBe(true);
    expect(h.pending()).toBe(0);

    h.scheduler.request();
    expect(h.pending()).toBe(0);
    expect(h.render).not.toHaveBeenCalled();

    h.canvas.dispatchEvent(new Event("webglcontextrestored"));
    expect(h.pending()).toBe(1);
    h.flush();
    expect(h.update).toHaveBeenCalledOnce();
    expect(h.render).toHaveBeenCalledOnce();

    h.scheduler.dispose();
  });

  it("redraws on foreground return when WebGL was restored while hidden", () => {
    const h = schedulerHarness();
    h.setHidden(true);
    h.canvas.dispatchEvent(new Event("webglcontextlost", { cancelable: true }));
    h.canvas.dispatchEvent(new Event("webglcontextrestored"));
    expect(h.pending()).toBe(0);
    h.setHidden(false);
    expect(h.pending()).toBe(1);
    h.flush();
    expect(h.render).toHaveBeenCalledOnce();
    h.scheduler.dispose();
  });

  it("removes context listeners on teardown, so a closed game cannot redraw", () => {
    const h = schedulerHarness();
    h.scheduler.dispose();
    h.canvas.dispatchEvent(new Event("webglcontextrestored"));
    h.setHidden(false);
    expect(h.pending()).toBe(0);
    expect(h.render).not.toHaveBeenCalled();
  });
});
