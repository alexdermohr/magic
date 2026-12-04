const OFFLINE_PREFIX = "manabrew-ipad-offline-";
const SETUP_CACHE = "manabrew-ipad-setup-v1";
const READY_MARKER = "/offline-ready.json";
const SELECTED_CACHE = "manabrew-ipad-selected-release-v1";
const SELECTED_PATH = "/selected-release";
let readyCache = null;

self.addEventListener("message", (event) => {
  if (event.data?.type === "manabrew-cache-changed") {
    readyCache = null;
    event.ports?.[0]?.postMessage({ ready: true });
  }
});

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const setup = await caches.open(SETUP_CACHE);
      await setup.addAll(["/offline-setup.html", "/offline-sw.js", "/deck-storage-codec.js"]);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

async function preparedCache() {
  if (readyCache) return readyCache;
  const selected = await (await caches.open(SELECTED_CACHE)).match(SELECTED_PATH);
  const version = selected && await selected.text();
  if (version && /^[a-f0-9]{20,64}$/.test(version)) {
    const pinned = await caches.open(OFFLINE_PREFIX + version);
    if (await (await pinned.match(READY_MARKER))?.text() === version) {
      readyCache = pinned;
      return pinned;
    }
  }
  const names = (await caches.keys()).filter((name) => name.startsWith(OFFLINE_PREFIX));
  for (const name of names.reverse()) {
    const cache = await caches.open(name);
    if (await cache.match(READY_MARKER)) {
      readyCache = cache;
      return cache;
    }
  }
  return null;
}

async function newerReleaseAvailable(cache) {
  const marker = await cache.match(READY_MARKER);
  if (!marker) return false;
  const installed = await marker.text();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 500);
  try {
    const options = { cache: "no-store", signal: controller.signal };
    const parseVersion = async (response) => {
      if (!response.ok) return null;
      try {
        const { version } = await response.json();
        return typeof version === "string" && /^[a-f0-9]{20,64}$/.test(version) ? version : null;
      } catch { return null; }
    };
    const hint = await fetch("/offline-version.json?__offline_fetch=1", options);
    const version = await parseVersion(hint) ??
      await parseVersion(await fetch("/offline-assets.json?__offline_fetch=1", options));
    return typeof version === "string" && /^[a-f0-9]{20,64}$/.test(version) && version !== installed;
  } catch {
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

function isolatedNavigation(response) {
  const headers = new Headers(response.headers);
  headers.set("Cross-Origin-Opener-Policy", "same-origin");
  headers.set("Cross-Origin-Embedder-Policy", "require-corp");
  headers.set("Cross-Origin-Resource-Policy", "same-origin");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.searchParams.has("__offline_fetch")) return;
  if (
    /^\/(?:api|auth|hub-api|spellbook-api|cubecobra-download|scryfall-symbols)(?:\/|$)/.test(
      url.pathname,
    )
  )
    return;

  event.respondWith(
    (async () => {
      const cache = await preparedCache();
      const navigating = request.mode === "navigate";
      const path = url.pathname === "/" ? "/index.html" : url.pathname;

      if (url.pathname === "/offline-assets.json") {
        // The running scripts and Forge WebImage come from the READY cache.
        // Never expose a newer server version to a still-installed old game.
        // The installer explicitly bypasses this path with __offline_fetch.
        const installed = cache && (await cache.match("/offline-assets.json"));
        if (installed) return installed;
        if (cache) return Response.error();
        try {
          const network = await fetch(request);
          if (network.ok) return network;
        } catch {
          // No complete prepared offline release and no network.
        }
        return Response.error();
      }

      // Normal web builds also include offline-setup.html but have no prepared
      // assets. Do not hijack their root route with the offline installer.
      // Staged PWA builds redirect / in index.html until the cache is ready.
      if (navigating && (path === "/offline-setup.html" || (cache && url.pathname === "/"))) {
        try {
          const latest = await fetch("/offline-setup.html", { cache: "no-store" });
          if (latest.ok) {
            await caches.open(SETUP_CACHE)
              .then((setup) => setup.put("/offline-setup.html", latest.clone()))
              .catch(() => {});
            return isolatedNavigation(latest);
          }
        } catch {
          // The bundled installer still opens while disconnected.
        }
        const setup =
          (await (await caches.open(SETUP_CACHE)).match("/offline-setup.html")) ||
          (cache && (await cache.match("/offline-setup.html")));
        if (setup) return isolatedNavigation(setup);
      }

      if (cache && navigating && path === "/play" && !url.search && await newerReleaseAvailable(cache)) {
        return Response.redirect(new URL("/offline-setup.html?update=1&entry=play", self.location.origin).href);
      }

      if (cache) {
        const hit = await cache.match(navigating ? "/index.html" : path, { ignoreSearch: true });
        if (navigating && (!hit || !(await cache.match("/offline-assets.json")))) {
          return Response.redirect(new URL("/offline-setup.html?update=1&entry=play&repair=1", self.location.origin).href);
        }
        if (hit) return navigating ? isolatedNavigation(hit) : hit;
      }
      if (path === "/deck-storage-codec.js") {
        const bootstrap = await (await caches.open(SETUP_CACHE)).match(path);
        if (bootstrap) return bootstrap;
      }

      try {
        return await fetch(request);
      } catch (error) {
        if (navigating) {
          const setup = await (await caches.open(SETUP_CACHE)).match("/offline-setup.html");
          if (setup) return isolatedNavigation(setup);
        }
        throw error;
      }
    })(),
  );
});
