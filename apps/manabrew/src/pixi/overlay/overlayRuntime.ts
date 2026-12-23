import type { Application } from "pixi.js";
import { isCoarsePointer } from "@/lib/responsive";
import { cardMemoryBudget } from "@/lib/cardWorkerBudget";
import { PIXI_MAX_FPS } from "../constants";
import { onCardTextureRefresh } from "../visibility";

const MAX_BACKING_PIXELS = 8_388_608;
const FRAME_JITTER_TOLERANCE_MS = 1.5;
const MIN_FRAME_INTERVAL_MS = 1000 / PIXI_MAX_FPS - FRAME_JITTER_TOLERANCE_MS;
const PHONE_SHORT_EDGE = 700;
const PHONE_RESOLUTION_CAP = 1.5;
const DEFAULT_RESOLUTION_CAP = 2;

export function overlayResolution(width: number, height: number): number {
  const dpr = window.devicePixelRatio || 1;
  const shortEdge = Math.min(width, height);
  const deviceCap = Math.min(
    cardMemoryBudget(navigator).rendererResolutionCap,
    isCoarsePointer() && shortEdge < PHONE_SHORT_EDGE
      ? PHONE_RESOLUTION_CAP
      : DEFAULT_RESOLUTION_CAP,
  );
  const pixelCap =
    width > 0 && height > 0
      ? Math.sqrt(MAX_BACKING_PIXELS / (width * height))
      : DEFAULT_RESOLUTION_CAP;
  return Math.min(dpr, deviceCap, pixelCap);
}

type FrameUpdate = (deltaMs: number) => boolean;

export class OverlayRenderScheduler {
  private frameId: number | null = null;
  private lastTimestamp = 0;
  private pending = false;
  private disposed = false;
  private contextLost = false;
  private readonly app: Application;
  private readonly update: FrameUpdate;
  private readonly stopRefresh: () => void;

  constructor(app: Application, update: FrameUpdate) {
    this.app = app;
    this.update = update;
    document.addEventListener("visibilitychange", this.onVisibilityChange);
    app.canvas.addEventListener("webglcontextlost", this.onContextLost);
    app.canvas.addEventListener("webglcontextrestored", this.onContextRestored);
    this.stopRefresh = onCardTextureRefresh(() => this.request());
  }

  request(): void {
    if (this.disposed) return;
    this.pending = true;
    this.schedule();
  }

  /** Pixi hit-tests against the last render, so containers rebuilt since then cannot be tapped. */
  flushBeforeInput(): void {
    if (this.frameId === null || this.disposed || this.contextLost) return;
    this.app.render();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stopRefresh();
    document.removeEventListener("visibilitychange", this.onVisibilityChange);
    this.app.canvas.removeEventListener("webglcontextlost", this.onContextLost);
    this.app.canvas.removeEventListener("webglcontextrestored", this.onContextRestored);
    if (this.frameId !== null) cancelAnimationFrame(this.frameId);
    this.frameId = null;
  }

  private readonly onVisibilityChange = (): void => {
    if (document.hidden) {
      if (this.frameId !== null) cancelAnimationFrame(this.frameId);
      this.frameId = null;
      this.lastTimestamp = 0;
      return;
    }
    this.pending = true;
    this.schedule();
  };

  private readonly onContextLost = (event: Event): void => {
    // Pixi rebuilds GPU resources on restoration. Until then, do not send
    // render work into a lost context or spin an animation frame loop.
    event.preventDefault();
    this.contextLost = true;
    if (this.frameId !== null) cancelAnimationFrame(this.frameId);
    this.frameId = null;
    this.lastTimestamp = 0;
  };

  private readonly onContextRestored = (): void => {
    this.contextLost = false;
    this.lastTimestamp = 0;
    // A static prompt may be the last rendered frame. Safari does not have
    // to send another game state after returning the WebGL context.
    this.request();
  };

  private schedule(): void {
    if (this.frameId !== null || document.hidden || this.disposed || this.contextLost) return;
    this.frameId = requestAnimationFrame(this.renderFrame);
  }

  private readonly renderFrame = (timestamp: number): void => {
    this.frameId = null;
    if (this.disposed || document.hidden || this.contextLost) return;
    if (this.lastTimestamp !== 0 && timestamp - this.lastTimestamp < MIN_FRAME_INTERVAL_MS) {
      this.schedule();
      return;
    }

    const deltaMs = this.lastTimestamp === 0 ? 1000 / PIXI_MAX_FPS : timestamp - this.lastTimestamp;
    this.lastTimestamp = timestamp;
    this.pending = false;
    const active = this.update(deltaMs);
    this.app.render();

    if (active || this.pending) {
      this.schedule();
    } else {
      this.lastTimestamp = 0;
    }
  };
}
