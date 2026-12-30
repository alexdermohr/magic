import { useGameStore } from "@/stores/useGameStore";
import { peekActiveGameSession } from "@/lib/activeGameSession";
import {
  canvasAssetUrls,
  canvasFontAssets,
  decodeCanvasImage,
  PLAIN_SECURITY_STAMP,
  type RenderedCardInput,
} from "card-glint/magic/presentation";
import { isSemanticLayout, semanticCardAssetUrls } from "@/lib/cardSemanticLayout";
import { semanticFrame, VANGUARD_FONT_ASSET } from "@/lib/cardSemanticFrames";
import type { ScryfallImageUris } from "@/types/scryfall";
import { MANA_CODES } from "@/types/scryfall";
import { currentScryfallImageUrl } from "@/lib/scryfallImageUris";
import { manaSymbolUrl } from "@/api/scryfall";
import { CARD_BACK_IMAGE_URL } from "@/components/game/game.constants";
import type { Deck, DeckCard } from "@/protocol/deck";
import {
  peekArchivedToken,
  prefetchTokenArchive,
  useScryfallStore,
} from "@/stores/useScryfallStore";
import { captureCardInput, prepareCard } from "@/lib/cardRenderSnapshot";
import { cardGlintFace } from "@/lib/cardRenderFace";
import { CardRenderError } from "@/lib/cardRenderDecision";
import { resolveCardGlintAsset } from "@/lib/cardGlintAssets";
import {
  CARD_GLINT_CACHE,
  CARD_GLINT_MANIFEST_CACHE,
  CARD_GLINT_RECORD_CACHE,
  offlineCacheAvailable,
  offlineCacheKey,
  storeOfflineCardRecord,
} from "@/lib/cardGlintAssetCache";
const RENDERER_FONT_ASSETS = [...canvasFontAssets, VANGUARD_FONT_ASSET];

interface OfflineManifest {
  fingerprint: string;
  urls: string[];
  records: string[];
  bytes: number;
  scanOnly: number;
  installedAt: number;
}

export interface CardGlintOfflineStatus {
  ready: boolean;
  missing: number;
  manifest?: OfflineManifest;
}

export interface OfflineInstallState {
  phase: "idle" | "preparing" | "downloading" | "complete" | "cancelled" | "failed" | "clearing";
  done: number;
  total: number;
  bytes: number;
  message?: string;
  batch?: { index: number; total: number; name: string; failures: string[] };
}

let state: OfflineInstallState = { phase: "idle", done: 0, total: 0, bytes: 0 };
const listeners = new Set<() => void>();
let controller: AbortController | undefined;
let batch: OfflineInstallState["batch"];
let running: Promise<void> | undefined;

export const getCardGlintInstallState = () => state;
export function subscribeCardGlintInstall(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
function update(value: OfflineInstallState) {
  state = { ...value, batch };
  for (const listener of listeners) listener();
}

function deckCards(deck: Deck): DeckCard[] {
  return [
    ...deck.cards,
    ...deck.sideboard,
    ...(deck.commanders ?? []),
    ...(deck.companion ? [deck.companion] : []),
    ...(deck.attractions ?? []),
    ...(deck.contraptions ?? []),
    ...(deck.schemes ?? []),
    ...(deck.planes ?? []),
    ...(deck.tokens ?? []),
    ...(deck.maybeboard ?? []),
  ];
}

async function fingerprint(deck: Deck): Promise<string> {
  const input = JSON.stringify([
    CARD_GLINT_CACHE,
    useScryfallStore.getState().locale,
    deckCards(deck),
  ]);
  return hash(input);
}

async function hash(input: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function absolute(url: string) {
  const resolved = new URL(url, location.href);
  resolved.hash = "";
  return resolved.href;
}

// CacheStorage is the receipt. No second database can drift from it after eviction.
export async function offlineIndex() {
  const names = async (name: string) =>
    new Set((await (await caches.open(name)).keys()).map((key) => key.url));
  const [assets, records] = await Promise.all([
    names(CARD_GLINT_CACHE),
    names(CARD_GLINT_RECORD_CACHE),
  ]);
  return { assets, records, unavailable: new Set<string>(), concurrency: 4 };
}
type Inventory = Awaited<ReturnType<typeof offlineIndex>>;

export async function cardGlintOfflineStatus(
  deck: Deck,
  inventory?: Inventory,
): Promise<CardGlintOfflineStatus> {
  if (!offlineCacheAvailable()) return { ready: false, missing: 0 };
  const key = await fingerprint(deck);
  const response = await (
    await caches.open(CARD_GLINT_MANIFEST_CACHE)
  ).match(offlineCacheKey("manifest", key));
  if (!response) return { ready: false, missing: 0 };
  const manifest = (await response.json()) as OfflineManifest;
  const index = inventory ?? (await offlineIndex());
  let missing = 0;
  for (const url of manifest.urls) if (!index.assets.has(absolute(url))) missing++;
  for (const url of manifest.records) if (!index.records.has(url)) missing++;
  return { ready: missing === 0 && manifest.fingerprint === key, missing, manifest };
}

export function cancelCardGlintInstall(): void {
  controller?.abort(new DOMException("Download cancelled", "AbortError"));
}

export function installCardGlintDeck(deck: Deck | Deck[]): Promise<void> {
  if (running || state.phase === "clearing")
    return Promise.reject(new Error("Another renderer cache operation is running"));
  controller = new AbortController();
  const signal = controller.signal;
  const decks = Array.isArray(deck) ? deck : [deck];
  const locale = useScryfallStore.getState().locale;
  const failures: string[] = [];

  running = (async () => {
    update({ phase: "preparing", done: 0, total: 0, bytes: 0, message: "Checking saved files…" });
    const inventory = await offlineIndex();
    for (const [index, item] of decks.entries()) {
      signal.throwIfAborted();
      if (locale !== useScryfallStore.getState().locale) throw new Error("Language changed");
      batch = { index: index + 1, total: decks.length, name: item.name, failures: [...failures] };
      try {
        await install(item, signal, inventory);
      } catch (error) {
        const message = String(error);
        const storageError =
          error instanceof DOMException &&
          ["QuotaExceededError", "SecurityError", "InvalidStateError", "NotAllowedError"].includes(
            error.name,
          );
        if (
          signal.aborted ||
          decks.length === 1 ||
          storageError ||
          locale !== useScryfallStore.getState().locale ||
          !offlineCacheAvailable()
        )
          throw error;
        failures.push(item.name + " — " + message.slice(0, 350));
        batch = { ...batch!, failures: [...failures] };
        update(state);
      }
    }
    if (failures.length) {
      batch = { ...batch!, failures };
      throw new Error(failures.join("\n"));
    }
    update({ ...state, phase: "complete", message: undefined });
  })()
    .catch((error: unknown) => {
      update({ ...state, phase: signal.aborted ? "cancelled" : "failed", message: String(error) });
    })
    .finally(() => {
      batch = undefined;
      controller = undefined;
      running = undefined;
    });
  return running;
}

async function waitUntilIdle(signal: AbortSignal) {
  while (
    useGameStore.getState().isGameActive ||
    peekActiveGameSession() ||
    navigator.onLine === false
  ) {
    signal.throwIfAborted();
    update({ ...state, message: navigator.onLine ? "Paused during play" : "Waiting for network" });
    await waitForInstall(new Promise<void>((resolve) => setTimeout(resolve, 1500)), signal);
  }
}

function waitForInstall<T>(operation: Promise<T>, signal: AbortSignal): Promise<T> {
  signal.throwIfAborted();
  return new Promise<T>((resolve, reject) => {
    const abort = () => reject(signal.reason);
    signal.addEventListener("abort", abort, { once: true });
    void operation.then(
      (value) => {
        signal.removeEventListener("abort", abort);
        resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener("abort", abort);
        reject(error);
      },
    );
  });
}

function magicAssetUrls(face: RenderedCardInput): string[] {
  const common = (value: RenderedCardInput): RenderedCardInput => ({
    ...value,
    rarity: "common",
    faces: value.faces?.map(common),
  });
  return [
    ...new Set(
      [...canvasAssetUrls(face), ...canvasAssetUrls(common(face)), PLAIN_SECURITY_STAMP].filter(
        (url): url is string => Boolean(url),
      ),
    ),
  ];
}

async function install(deck: Deck, signal: AbortSignal, index: Inventory): Promise<void> {
  if (!offlineCacheAvailable())
    throw new Error("Persistent storage requires a secure browser context");
  const snapshot = structuredClone(deck);
  const locale = useScryfallStore.getState().locale;
  const key = await fingerprint(snapshot);
  const manifests = await caches.open(CARD_GLINT_MANIFEST_CACHE);
  const manifestKey = offlineCacheKey("manifest", key);
  const pendingKey = offlineCacheKey("pending", key);
  const old = await manifests.match(manifestKey);
  const candidate = old ?? (await manifests.match(pendingKey));
  const previous: OfflineManifest | undefined = candidate ? await candidate.json() : undefined;
  const reusable =
    previous?.fingerprint === key && previous.records.every((url) => index.records.has(url));
  if (old && reusable && previous.urls.every((url) => index.assets.has(absolute(url)))) return;
  update({ phase: "preparing", done: 0, total: 0, bytes: 0 });
  const urls = new Set<string>(canvasFontAssets.map((font) => font.url));
  for (const code of MANA_CODES) urls.add(manaSymbolUrl(code));
  urls.add(CARD_BACK_IMAGE_URL);
  const records = new Set<string>();
  const unique = new Map(deckCards(snapshot).map((card) => [JSON.stringify(card), card]));
  let scanOnly = 0;
  if (reusable) {
    previous.urls.forEach((url) => urls.add(index.assets.has(absolute(url)) ? url : currentScryfallImageUrl(url)));
    previous.records.forEach((url) => records.add(url));
    scanOnly = previous.scanOnly;
  } else {
    for (const card of unique.values()) {
      signal.throwIfAborted();
      await waitUntilIdle(signal);
      update({ ...state, message: card.identity.name });
      const cacheKey = offlineCacheKey("card-plan-v1", await hash(JSON.stringify([locale, card])));
      const found = await manifests.match(cacheKey);
      let plan: { urls: string[]; records: string[]; scanOnly: number } | undefined = found
        ? await found.json()
        : undefined;
      if (!plan || !plan.records.every((url) => index.records.has(url))) {
        const urls = new Set<string>();
        const records = new Set<string>();
        let scanOnly = 0;
        const addUrl = (url: string | undefined) => {
          if (url) urls.add(currentScryfallImageUrl(url));
        };
        const addImages = (uris: ScryfallImageUris | undefined) => {
          if (uris) for (const url of Object.values(uris)) addUrl(url);
        };

        let printing = card.identity;
        if (card.identity.tokenScript || card.layout?.includes("token")) {
          await waitForInstall(
            prefetchTokenArchive().catch(() => undefined),
            signal,
          );
          const archived =
            peekArchivedToken({ id: card.identity.id }) ??
            peekArchivedToken({ tokenScript: card.identity.tokenScript }) ??
            peekArchivedToken({
              setCode: card.identity.setCode,
              cardNumber: card.identity.cardNumber,
            }) ??
            peekArchivedToken({ name: card.identity.name });
          printing = archived?.identity ?? printing;
        }
        const lookup = {
          name: printing.name,
          setCode: printing.setCode || undefined,
          collectorNumber: printing.cardNumber || undefined,
        };
        const entry = await waitForInstall(useScryfallStore.getState().getCard(lookup), signal);
        signal.throwIfAborted();
        if (useScryfallStore.getState().locale !== locale)
          throw new Error("Language changed during installation. Download again.");
        for (const recordUrl of await storeOfflineCardRecord(lookup, locale, entry))
          records.add(recordUrl);
        const meld =
          (entry.info.layout ?? card.layout) === "meld"
            ? entry.info.all_parts?.find(
                (part) => part.component === "meld_result" && part.id !== entry.info.id,
              )
            : undefined;
        if (meld) {
          const byId = { id: meld.id };
          const reverse = await waitForInstall(useScryfallStore.getState().getCard(byId), signal);
          if (useScryfallStore.getState().locale !== locale) throw new Error("Language changed");
          for (const url of await storeOfflineCardRecord(byId, locale, reverse)) records.add(url);
          addImages(reverse.info.image_uris);
          addImages(reverse.imageInfo?.image_uris);
        }
        addImages(card.uris);
        addImages(card.backFace?.uris);
        for (const info of [entry.info, entry.imageInfo]) {
          addImages(info?.image_uris);
          for (const face of info?.card_faces ?? []) addImages(face.image_uris);
        }
        const first = captureCardInput({ deckCard: card });
        try {
          const prepared = await waitForInstall(prepareCard(first), signal);
          const faces = [prepared];
          if (!prepared.combined && (prepared.snapshot.card_faces?.length ?? 0) > 1) {
            faces.push(
              await waitForInstall(
                prepareCard(captureCardInput({ deckCard: card, faceIndex: 1 })),
                signal,
              ),
            );
          }
          for (const preparedFace of faces) {
            const { face } = cardGlintFace(preparedFace, true);
            if (face.layout === "vanguard" && semanticFrame(face).vanguard === "paper")
              addUrl(VANGUARD_FONT_ASSET.url);
            const required = isSemanticLayout(face)
              ? semanticCardAssetUrls(face)
              : magicAssetUrls(face);
            for (const url of required) if (url) addUrl(url);
          }
        } catch (error) {
          if (!(error instanceof CardRenderError) || error.decision.mode !== "original")
            throw error;
          scanOnly += 1;
        }
        signal.throwIfAborted();
        if (useScryfallStore.getState().locale !== locale) throw new Error("Language changed");
        plan = { urls: [...urls], records: [...records], scanOnly };
        await manifests.put(cacheKey, Response.json(plan));
      }
      for (const url of plan.urls) urls.add(index.assets.has(absolute(url)) ? url : currentScryfallImageUrl(url));
      for (const url of plan.records) {
        records.add(url);
        index.records.add(url);
      }
      scanOnly += plan.scanOnly;
    }
  }
  if (useScryfallStore.getState().locale !== locale)
    throw new Error("Language changed during installation. Download again.");
  const assets = await caches.open(CARD_GLINT_CACHE);
  if (!reusable) {
    await manifests.put(
      pendingKey,
      Response.json({ fingerprint: key, urls: [...urls], records: [...records], scanOnly }),
    );
  }
  const queue = [...new Map([...urls].map((url) => [absolute(url), url])).values()].filter(
    (url) => !index.assets.has(absolute(url)),
  );
  let bytes = 0;
  let done = 0;
  let cursor = 0;
  update({ phase: "downloading", done, total: queue.length, bytes });
  const missing: string[] = [];
  async function download(url: string) {
    const id = absolute(url);
    if (index.unavailable.has(id)) {
      missing.push(url);
      return;
    }
    let response: Response;
    for (let attempt = 0; ; attempt++) {
      signal.throwIfAborted();
      try {
        await waitUntilIdle(signal);
        response = await resolveCardGlintAsset(url, { signal });
        break;
      } catch (error) {
        signal.throwIfAborted();
        const message = String(error);
        if (/HTTP 404\b/.test(message)) {
          index.unavailable.add(id);
          missing.push(url);
          return;
        }
        if (attempt >= 2 || (!/HTTP (429|5\d\d)\b/.test(message) && !(error instanceof TypeError)))
          throw error;
        index.concurrency = Math.max(1, Math.floor(index.concurrency / 2));
        await waitForInstall(
          new Promise<void>((resolve) => setTimeout(resolve, 1000 * 2 ** attempt)),
          signal,
        );
      }
    }
    const blob = await response.blob();
    if (blob.size === 0 || blob.type.includes("text/html"))
      throw new Error(`Invalid renderer asset: ${url}`);
    const font = RENDERER_FONT_ASSETS.find((candidate) => candidate.url === url);
    if (font) {
      await new FontFace(font.family, await blob.arrayBuffer(), {
        weight: font.weight,
        style: font.style,
      }).load();
    } else {
      const image = await decodeCanvasImage(blob, signal);
      image.close();
    }
    signal.throwIfAborted();
    await assets.put(url, new Response(blob));
    index.assets.add(id);
    bytes += blob.size;
    done += 1;
    update({ phase: "downloading", done, total: queue.length, bytes });
  }
  let stopped = false;
  const workers = Array.from(
    { length: Math.min(queue.length, index.concurrency) },
    async (_, slot) => {
      while (!stopped && slot < index.concurrency && cursor < queue.length) {
        try {
          await download(queue[cursor++]);
        } catch (error) {
          stopped = true;
          throw error;
        }
      }
    },
  );
  const results = await Promise.allSettled(workers);
  for (const result of results) if (result.status === "rejected") throw result.reason;
  signal.throwIfAborted();
  if (useScryfallStore.getState().locale !== locale)
    throw new Error("Language changed during installation. Download again.");
  if (missing.length) {
    throw new Error(`${missing.length} files unavailable (404). First: ${missing[0]}`);
  }
  const manifest: OfflineManifest = {
    fingerprint: key,
    urls: [...urls],
    records: [...records],
    bytes,
    scanOnly,
    installedAt: Date.now(),
  };
  await manifests.put(offlineCacheKey("manifest", key), Response.json(manifest));
  await manifests.delete(pendingKey);
  signal.throwIfAborted();
  update({ phase: "downloading", done, total: queue.length, bytes });
}

export async function clearCardGlintOffline(): Promise<void> {
  cancelCardGlintInstall();
  await running;
  update({ phase: "clearing", done: 0, total: 0, bytes: 0 });
  try {
    await Promise.all(
      [CARD_GLINT_CACHE, CARD_GLINT_RECORD_CACHE, CARD_GLINT_MANIFEST_CACHE].map((name) =>
        caches.delete(name),
      ),
    );
    update({ phase: "idle", done: 0, total: 0, bytes: 0 });
  } catch (error) {
    update({ ...state, phase: "failed", message: String(error) });
  }
}
