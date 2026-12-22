import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type RefObject,
} from "react";

const REBUILD_AFTER_MS = 5_000;
const MAX_REBUILDS = 3;
const REBUILD_WINDOW_MS = 10 * 60_000;

/** WebGL contexts of every rebuildable canvas since the app started, for bug reports. */
export const contextStats = { lost: 0, restored: 0, rebuilt: 0 };

/**
 * How long a context must stay lost before its canvas is rebuilt. Doubles with
 * each recent rebuild. Once the budget is spent it waits until the oldest one
 * leaves the window, so a device that keeps taking contexts away gets a slow
 * retry instead of a loop.
 */
export function rebuildDelay(rebuilds: readonly number[], now: number): number {
  const recent = rebuilds.filter((at) => now - at < REBUILD_WINDOW_MS);
  const backoff = REBUILD_AFTER_MS * 2 ** recent.length;
  if (recent.length < MAX_REBUILDS) return backoff;
  return Math.max(REBUILD_AFTER_MS, recent.at(-MAX_REBUILDS)! + REBUILD_WINDOW_MS - now);
}

interface ContextRebuild {
  /** 0 for the first canvas, then one more for each replacement. */
  generation: number;
  delay: () => number;
  rebuild: () => void;
}

const RebuildContext = createContext<ContextRebuild | null>(null);

/**
 * Remounts `Component` with a new canvas when the browser takes its WebGL
 * context away and does not give it back. A lost canvas cannot get a second
 * context, so only a new element helps. The component reports its canvas with
 * `useContextRebuild`.
 */
export function withContextRebuild<P extends object>(Component: ComponentType<P>) {
  function ContextRebuildBoundary(props: P) {
    const [generation, setGeneration] = useState(0);
    const rebuilds = useRef<number[]>([]);
    const delay = useCallback(() => rebuildDelay(rebuilds.current, performance.now()), []);
    const rebuild = useCallback(() => {
      rebuilds.current = [...rebuilds.current.slice(1 - MAX_REBUILDS), performance.now()];
      contextStats.rebuilt++;
      setGeneration((current) => current + 1);
    }, []);
    const value = useMemo(() => ({ generation, delay, rebuild }), [generation, delay, rebuild]);
    return (
      <RebuildContext.Provider value={value}>
        <Component key={generation} {...props} />
      </RebuildContext.Provider>
    );
  }
  return ContextRebuildBoundary;
}

export function useContextRebuild(canvasRef: RefObject<HTMLCanvasElement | null>) {
  const boundary = useContext(RebuildContext);
  const generation = boundary?.generation ?? 0;
  const missingRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !boundary) return;
    let missing = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Count visible time only: iPadOS often returns the context when the app
    // comes back to the foreground.
    const arm = () => {
      clearTimeout(timer);
      if (missing && !document.hidden) timer = setTimeout(boundary.rebuild, boundary.delay());
    };
    const onMissing = () => {
      missing = true;
      arm();
    };
    const onLost = () => {
      contextStats.lost++;
      onMissing();
    };
    const onRestored = () => {
      contextStats.restored++;
      missing = false;
      arm();
    };
    missingRef.current = onMissing;
    canvas.addEventListener("webglcontextlost", onLost);
    canvas.addEventListener("webglcontextrestored", onRestored);
    document.addEventListener("visibilitychange", arm);
    return () => {
      clearTimeout(timer);
      missingRef.current = null;
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", onRestored);
      document.removeEventListener("visibilitychange", arm);
    };
  }, [boundary, canvasRef]);

  /** A replacement canvas that got no context at all never reports a loss. */
  const initFailed = useCallback(() => {
    if (generation > 0) missingRef.current?.();
  }, [generation]);

  return { generation, initFailed };
}
