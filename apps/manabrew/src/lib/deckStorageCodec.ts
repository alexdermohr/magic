/**
 * Synchronous, reversible encoding for the large Zustand deck snapshot.
 * All old JSON values remain readable. The compact envelope is used only
 * when a write exceeds Web Storage quota or the value was already compact.
 * This intentionally does not touch saved Forge journals (IndexedDB).
 */
const PREFIX = "~manabrew-decks:lzw24:v1~";
const MAX_CODE = 0xffffff;

function encode(value: string): string {
  const bytes = new TextEncoder().encode(value);
  const dictionary = new Map<number, number>();
  const codes: number[] = [];
  let current = -1;
  let next = 256;
  for (const byte of bytes) {
    if (current < 0) {
      current = byte;
      continue;
    }
    const pair = current * 256 + byte;
    const found = dictionary.get(pair);
    if (found !== undefined) {
      current = found;
    } else {
      codes.push(current);
      if (next > MAX_CODE) throw new Error("Deck snapshot too large for LZW storage");
      dictionary.set(pair, next++);
      current = byte;
    }
  }
  if (current >= 0) codes.push(current);

  const packed = new Uint8Array(codes.length * 3);
  for (let i = 0; i < codes.length; i++) {
    const code = codes[i];
    const offset = i * 3;
    packed[offset] = code >>> 16;
    packed[offset + 1] = (code >>> 8) & 255;
    packed[offset + 2] = code & 255;
  }
  const chunks: string[] = [];
  for (let i = 0; i < packed.length; i += 16384) {
    chunks.push(String.fromCharCode(...packed.subarray(i, i + 16384)));
  }
  return PREFIX + btoa(chunks.join(""));
}

function decode(value: string): string {
  let packed: string;
  try {
    packed = atob(value.slice(PREFIX.length));
  } catch {
    throw new Error("Deck snapshot has an invalid compressed envelope");
  }
  if (packed.length % 3 !== 0) throw new Error("Deck snapshot has a truncated compressed envelope");
  const count = packed.length / 3;
  if (!count) return "";
  const parent = new Uint32Array(count + 256);
  const lastByte = new Uint8Array(count + 256);
  const readCode = (i: number) => {
    const offset = i * 3;
    return (
      (packed.charCodeAt(offset) << 16) |
      (packed.charCodeAt(offset + 1) << 8) |
      packed.charCodeAt(offset + 2)
    );
  };
  let previous = readCode(0);
  if (previous > 255) throw new Error("Deck snapshot has an invalid initial code");
  const output: number[] = [previous];
  const stack: number[] = [];
  let next = 256;
  for (let i = 1; i < count; i++) {
    const code = readCode(i);
    if (code > next) throw new Error("Deck snapshot has an invalid LZW code");
    const special = code === next;
    let cursor = special ? previous : code;
    stack.length = 0;
    while (cursor >= 256) {
      if (cursor >= next || stack.length > count) {
        throw new Error("Deck snapshot has a corrupt LZW dictionary");
      }
      stack.push(lastByte[cursor]);
      cursor = parent[cursor];
    }
    stack.push(cursor);
    const first = stack[stack.length - 1];
    for (let j = stack.length - 1; j >= 0; j--) output.push(stack[j]);
    if (special) output.push(first);
    parent[next] = previous;
    lastByte[next] = first;
    next++;
    previous = code;
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(new Uint8Array(output));
}

function isQuotaExceeded(error: unknown): boolean {
  return error instanceof DOMException
    ? error.name === "QuotaExceededError" || error.code === 22 || error.code === 1014
    : Boolean(
        error &&
        typeof error === "object" &&
        "name" in error &&
        error.name === "QuotaExceededError",
      );
}

export function readDeckStorage(name: string): string | null {
  const raw = localStorage.getItem(name);
  return raw?.startsWith(PREFIX) ? decode(raw) : raw;
}

/**
 * Web Storage setItem replaces atomically: on quota failure the original value
 * remains intact until a smaller, fully encoded replacement is accepted.
 */
export function writeDeckStorage(name: string, json: string): void {
  const alreadyCompact = localStorage.getItem(name)?.startsWith(PREFIX) ?? false;
  if (!alreadyCompact) {
    try {
      localStorage.setItem(name, json);
      return;
    } catch (error) {
      if (!isQuotaExceeded(error)) throw error;
    }
  }
  const compact = encode(json);
  if (compact.length >= json.length) {
    if (alreadyCompact) {
      localStorage.setItem(name, json);
      return;
    }
    throw new Error("Deck storage cannot be compacted enough for available space");
  }
  localStorage.setItem(name, compact);
}

type Artwork = {
  identity?: Record<string, unknown>;
  uris?: { normal?: string; art_crop?: string };
  backFace?: Artwork;
};
type CatalogDeck = Record<string, unknown> & {
  name: string;
  cards: Artwork[];
  commanders: Artwork[];
  editor?: { version: number; tags: unknown[]; layouts: unknown[] };
};
type LocalEntry = { id: string; deck: CatalogDeck; savedAt: number; accountDeckId?: string };
type CatalogEntry = LocalEntry & { slug: string; sourceHash: string; previousLists?: string[] };
type DeckManifest = { version: string; files: { url: string; bytes: number; sha256: string }[] };

async function sha256(bytes: Uint8Array<ArrayBuffer>) {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function deckHash(deck: CatalogDeck) {
  const stable = { ...deck };
  delete stable.version;
  for (const field of ["attractions", "contraptions", "schemes", "planes"]) {
    if (Array.isArray(stable[field]) && stable[field].length === 0) delete stable[field];
  }
  const editor = stable.editor;
  if (
    editor &&
    Object.keys(editor).length === 3 &&
    editor.version === 1 &&
    Array.isArray(editor.tags) &&
    editor.tags.length === 0 &&
    Array.isArray(editor.layouts) &&
    editor.layouts.length === 0
  ) {
    delete stable.editor;
  }
  const bytes = new TextEncoder().encode(JSON.stringify(stable));
  return sha256(bytes);
}

// Older offline releases had full-card scans in art_crop and did not store
// GitHub import baselines. Correct only that known metadata defect: a user
// edit, changed printing, or any other deck difference must still be kept.
function normalizeLegacyArtwork(currentDeck: CatalogDeck, generatedDeck: CatalogDeck) {
  const normalized = structuredClone(currentDeck);
  let corrected = 0;
  for (const group of [
    "cards",
    "commanders",
    "sideboard",
    "maybeboard",
    "companions",
    "attractions",
    "contraptions",
    "schemes",
    "planes",
  ]) {
    const oldCards = normalized[group] as Artwork[] | undefined;
    const freshCards = generatedDeck[group] as Artwork[] | undefined;
    if (
      !Array.isArray(oldCards) ||
      !Array.isArray(freshCards) ||
      oldCards.length !== freshCards.length
    )
      continue;
    for (let index = 0; index < oldCards.length; index++) {
      const oldCard = oldCards[index];
      const freshCard = freshCards[index];
      for (const [oldFace, newFace] of [
        [oldCard, freshCard],
        [oldCard?.backFace, freshCard?.backFace],
      ]) {
        const oldUris = oldFace?.uris;
        const freshUris = newFace?.uris;
        if (
          !oldUris ||
          !freshUris ||
          !oldUris.normal ||
          oldUris.normal !== freshUris.normal ||
          oldUris.art_crop !== oldUris.normal ||
          typeof freshUris.art_crop !== "string" ||
          freshUris.art_crop === freshUris.normal
        )
          continue;
        oldUris.art_crop = freshUris.art_crop;
        corrected++;
      }
    }
  }
  return corrected ? normalized : null;
}

const LOCAL_COPY_SUFFIX = / \((?:local|lokal)\)$/;
const CATALOG_DECK_FIELDS = new Set([
  "name",
  "description",
  "format",
  "cards",
  "commanders",
  "coverCardName",
  "version",
]);
const CATALOG_IDENTITY_FIELDS = new Set(["id", "name", "setCode", "cardNumber", "oracleId"]);

function isEmptyValue(value: unknown): boolean {
  return !value || (typeof value === "object" && Object.values(value).every(isEmptyValue));
}

// generate-ipad-personal-decks.py writes previousLists with this same hash.
async function deckListHash(deck: CatalogDeck) {
  const lines = (["commanders", "cards"] as const).flatMap((section) =>
    (deck[section] ?? []).map(({ identity }) =>
      [section, identity?.name, identity?.setCode, identity?.cardNumber].join("\t"),
    ),
  );
  return sha256(new TextEncoder().encode(JSON.stringify(lines.sort())));
}

async function isUneditedCopy(copy: CatalogDeck, { deck, previousLists = [] }: CatalogEntry) {
  const editor = copy.editor;
  const customized =
    copy.name.replace(LOCAL_COPY_SUFFIX, "") !== deck.name ||
    copy.description !== deck.description ||
    copy.format !== deck.format ||
    copy.coverCardName !== deck.coverCardName ||
    (editor && !isEmptyValue({ ...editor, version: undefined })) ||
    Object.entries(copy).some(
      ([field, value]) =>
        field !== "editor" && !CATALOG_DECK_FIELDS.has(field) && !isEmptyValue(value),
    ) ||
    [...(copy.cards ?? []), ...(copy.commanders ?? [])].some(
      ({ identity }) =>
        !identity ||
        Object.entries(identity).some(
          ([field, value]) => !CATALOG_IDENTITY_FIELDS.has(field) && !isEmptyValue(value),
        ),
    );
  if (customized) return false;
  const list = await deckListHash(copy);
  return list === (await deckListHash(deck)) || previousLists.includes(list);
}

async function loadPersonalCatalog(manifest: DeckManifest) {
  const files = manifest.files.filter((file) => file.url === "/personal-decks.json");
  if (files.length !== 1 || !manifest.version)
    throw new Error("Deckdatei im Manifest fehlt oder ist mehrdeutig.");
  const [file] = files;
  const response = await fetch(file.url, { cache: "no-store" });
  if (!response.ok) throw new Error("Deckdatei nicht verfügbar: " + response.status);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length !== file.bytes || (await sha256(bytes)) !== file.sha256) {
    throw new Error("Deckdatei passt nicht zur Version.");
  }
  const { decks }: { decks: CatalogEntry[] } = JSON.parse(
    new TextDecoder("utf-8", { fatal: true }).decode(bytes),
  );
  if (!Array.isArray(decks) || !decks.length) throw new Error("Deckdatei ist leer.");
  const seen = new Set<string>();
  for (const entry of decks) {
    if (
      !entry.slug ||
      entry.id !== "github:alexdermohr/magic:" + entry.slug ||
      seen.has(entry.id) ||
      entry.accountDeckId ||
      !/^[a-f0-9]{64}$/.test(entry.sourceHash) ||
      !entry.deck?.name ||
      !Array.isArray(entry.deck.cards) ||
      !Array.isArray(entry.deck.commanders)
    ) {
      throw new Error("Ungültige oder doppelte GitHub-Deckliste.");
    }
    seen.add(entry.id);
  }
  return decks;
}

export async function syncPersonalDecks(
  manifest: DeckManifest,
  commit?: (saved: LocalEntry[], write: () => void, changed: boolean) => void,
) {
  const decks = await loadPersonalCatalog(manifest);
  const key = "manabrew-deck-storage";
  const baselineKey = "manabrew-github-deck-baselines-v2";
  const before = localStorage.getItem(key);
  const raw = readDeckStorage(key);
  const persisted = raw === null ? { state: {}, version: 8 } : JSON.parse(raw);
  if (
    !persisted?.state ||
    typeof persisted.state !== "object" ||
    Array.isArray(persisted.state) ||
    !Number.isInteger(persisted.version) ||
    persisted.version > 8
  ) {
    throw new Error("Deckspeicher unbekannt. Keine Änderungen vorgenommen.");
  }
  const saved: LocalEntry[] = persisted.state.savedDecks ?? [];
  if (!Array.isArray(saved)) throw new Error("Gespeicherte Decklisten nicht lesbar.");
  const baselineRaw = localStorage.getItem(baselineKey);
  let old: Record<string, { deckHash: string }> = {};
  try {
    const value = JSON.parse(baselineRaw ?? "{}");
    if (value && typeof value === "object" && !Array.isArray(value)) old = value;
  } catch {
    /* Missing evidence protects differing decks as local edits. */
  }
  const baselines: Record<string, { sourceHash: string; deckHash: string }> = {};
  const next = saved.slice();
  const byId = new Map<string, number[]>();
  saved.forEach(({ id }, index) => {
    const indices = byId.get(id) ?? [];
    indices.push(index);
    byId.set(id, indices);
  });
  let added = 0,
    updated = 0,
    preserved = 0;
  const duplicates = new Set<LocalEntry>();
  const isDuplicate = async (entry: LocalEntry, catalog: CatalogEntry) =>
    entry.id !== persisted.state.currentDeckId && (await isUneditedCopy(entry.deck, catalog));
  for (const entry of saved) {
    if (!entry.id.startsWith("local-github:") || entry.accountDeckId) continue;
    const name = entry.deck.name.replace(LOCAL_COPY_SUFFIX, "");
    const catalog = decks.find(({ deck }) => deck.name === name);
    if (catalog && (await isDuplicate(entry, catalog))) duplicates.add(entry);
  }
  for (const catalog of decks) {
    const { id, deck, savedAt, sourceHash } = catalog;
    const expected = await deckHash(deck);
    baselines[id] = { sourceHash, deckHash: expected };
    const indices = byId.get(id) ?? [];
    let found = false;
    for (const index of indices) {
      const current = saved[index];
      if (current.accountDeckId)
        throw new Error("GitHub-ID ist bereits mit einem Konto verbunden.");
      const actual = await deckHash(current.deck);
      if (actual === expected && !found) {
        found = true;
        continue;
      }
      const legacy = !old[id] && normalizeLegacyArtwork(current.deck, deck);
      if (
        !found &&
        (actual === old[id]?.deckHash || (legacy && (await deckHash(legacy)) === expected))
      ) {
        next[index] = { ...current, deck, savedAt };
        found = true;
        updated++;
      } else if (await isDuplicate(current, catalog)) {
        if (found) duplicates.add(current);
        else {
          next[index] = { ...current, deck, savedAt };
          found = true;
          updated++;
        }
      } else {
        const localId = "local-github:" + crypto.randomUUID();
        next[index] = {
          ...current,
          id: localId,
          deck: {
            ...current.deck,
            name:
              current.deck.name === deck.name ? current.deck.name + " (local)" : current.deck.name,
          },
        };
        if (persisted.state.currentDeckId === id) persisted.state.currentDeckId = localId;
        preserved++;
      }
    }
    if (!found) {
      next.push({ id, deck, savedAt });
      added++;
    }
  }
  const kept = next.filter((entry) => !duplicates.has(entry));
  const removed = duplicates.size;
  const write = () => {
    if (localStorage.getItem(key) !== before || localStorage.getItem(baselineKey) !== baselineRaw)
      throw new Error("Deckspeicher wurde zwischenzeitlich geändert.");
    if (added || updated || preserved || removed) {
      persisted.state.savedDecks = kept;
      writeDeckStorage(key, JSON.stringify(persisted));
    }
  };
  if (commit) commit(kept, write, !!(added || updated || preserved || removed));
  else write();
  const after = JSON.stringify(baselines);
  if (baselineRaw !== after) localStorage.setItem(baselineKey, after);
  if (localStorage.getItem("manabrew-ipad-imported-version") !== manifest.version)
    localStorage.setItem("manabrew-ipad-imported-version", manifest.version);
  return { count: decks.length, added, updated, preserved, removed, total: kept.length };
}
