import { useEffect, useState } from "react";
import { noteOfflineSelectedRelease } from "@/lib/offlineResumeDiagnostics";

const PREFIX = "manabrew-ipad-offline-";
const RELEASE = /^[a-f0-9]{20,64}$/;

export async function readSelectedOfflineRelease(): Promise<string | null> {
  try {
    if (!navigator.serviceWorker?.controller || !window.caches) return null;
    const names = await caches.keys();
    const selectedCache = "manabrew-ipad-selected-release-v1";
    const pointer = names.includes(selectedCache)
      ? await (await (await caches.open(selectedCache)).match("/selected-release"))?.text()
      : null;
    const ordered = names.filter(name => name.startsWith(PREFIX)).reverse();
    if (pointer && RELEASE.test(pointer) && ordered.includes(PREFIX + pointer)) {
      ordered.splice(ordered.indexOf(PREFIX + pointer), 1);
      ordered.unshift(PREFIX + pointer);
    }
    for (const name of ordered) {
      const version = name.slice(PREFIX.length);
      if (!RELEASE.test(version)) continue;
      const cache = await caches.open(name);
      if (await (await cache.match("/offline-ready.json"))?.text() === version) return version;
    }
  } catch { /* No usable offline cache. Do not guess from the server. */ }
  return null;
}

interface OfflineReleaseProbe {
  available: string | null;
  siteLoginExpired: boolean;
}

export async function readAvailableOfflineRelease(signal: AbortSignal): Promise<OfflineReleaseProbe> {
  const unknown = { available: null, siteLoginExpired: false };
  try {
    const response = await fetch("/offline-version.json?__offline_fetch=1", { cache: "no-store", signal });
    if (response.status === 401 && response.headers.get("X-Manabrew-Site-Access") === "required")
      return { available: null, siteLoginExpired: true };
    if (!response.ok) return unknown;
    const data: unknown = await response.json();
    const version = data && typeof data === "object" ? (data as {version?: unknown}).version : null;
    return typeof version === "string" && RELEASE.test(version)
      ? { available: version, siteLoginExpired: false }
      : unknown;
  } catch { return unknown; }
}

export function useOfflineReleaseStatus(routeKey: string) {
  const [status, setStatus] = useState<OfflineReleaseProbe & { installed: string | null }>({
    installed: null, available: null, siteLoginExpired: false,
  });
  useEffect(() => {
    let closed = false;
    let inFlight = false;
    let controller: AbortController | null = null;
    const check = async () => {
      if (closed || inFlight || document.hidden) return;
      inFlight = true;
      const selected = await readSelectedOfflineRelease();
      if (closed) return;
      if (!selected) {
        setStatus({ installed: null, available: null, siteLoginExpired: false });
        inFlight = false;
        return;
      }
      noteOfflineSelectedRelease(selected);
      setStatus(previous => ({
        installed: selected,
        available: previous.installed === selected ? previous.available : null,
        siteLoginExpired: previous.installed === selected && previous.siteLoginExpired,
      }));
      controller = new AbortController();
      const timeout = setTimeout(() => controller?.abort(), 5000);
      try {
        const probe = await readAvailableOfflineRelease(controller.signal);
        if (!closed) setStatus({ installed: selected, ...probe });
      } finally {
        clearTimeout(timeout);
        controller = null;
        inFlight = false;
      }
    };
    void check();
    const foreground = () => { if (!document.hidden) void check(); };
    navigator.serviceWorker?.addEventListener("controllerchange", foreground);
    window.addEventListener("online", foreground);
    window.addEventListener("pageshow", foreground);
    document.addEventListener("visibilitychange", foreground);
    return () => {
      closed = true;
      controller?.abort();
      navigator.serviceWorker?.removeEventListener("controllerchange", foreground);
      window.removeEventListener("online", foreground);
      window.removeEventListener("pageshow", foreground);
      document.removeEventListener("visibilitychange", foreground);
    };
  }, [routeKey]);
  return status;
}
