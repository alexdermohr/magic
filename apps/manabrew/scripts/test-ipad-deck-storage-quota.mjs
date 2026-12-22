// node --experimental-strip-types scripts/test-ipad-deck-storage-quota.mjs [personal-decks.json]
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import {
  readDeckStorage,
  syncPersonalDecks,
  writeDeckStorage,
} from "../src/lib/deckStorageCodec.ts";

const path = process.argv[2] ?? "dist/personal-decks.json";
const personal = JSON.parse(readFileSync(path, "utf8"));
assert.ok(personal.decks.length >= 44, "Exercise at least the original full collection");
const decks = personal.decks.map(({ sourceHash, slug, ...entry }) => entry);
const serial = JSON.stringify({ state: { savedDecks: decks.slice(0, 44) }, version: 8 });
assert(serial.length * 2 > 5 * 1024 * 1024, "Fixture must exceed Safari-like quota");

const limit = 5 * 1024 * 1024;
const memory = new Map([["other-user-settings", "x".repeat(32000)]]);
globalThis.localStorage = {
  getItem: (key) => memory.get(key) ?? null,
  removeItem: (key) => memory.delete(key),
  setItem: (key, value) => {
    const other = [...memory.entries()]
      .filter(([name]) => name !== key)
      .reduce((bytes, [name, raw]) => bytes + (name.length + raw.length) * 2, 0);
    if (other + (key.length + value.length) * 2 > limit) {
      throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
    }
    memory.set(key, value);
  },
};

assert.throws(() => localStorage.setItem("manabrew-deck-storage", serial), {
  name: "QuotaExceededError",
});
const old = JSON.stringify({ state: { savedDecks: [decks[0]] }, version: 8 });
localStorage.setItem("manabrew-deck-storage", old);
assert.equal(
  readDeckStorage("manabrew-deck-storage"),
  old,
  "Uncompressed legacy snapshots stay readable",
);

writeDeckStorage("manabrew-deck-storage", serial);
const compact = localStorage.getItem("manabrew-deck-storage");
assert(compact.startsWith("~manabrew-decks:lzw24:v1~"));
assert(compact.length * 2 < limit / 2, "Enough headroom remains for settings and future edits");
assert.equal(
  readDeckStorage("manabrew-deck-storage"),
  serial,
  "All cards, printings, cosmetics survive exactly",
);

const customized = JSON.stringify({
  state: {
    savedDecks: [
      ...decks,
      { id: "local:never-drop", deck: { name: "Änderung & 猫 🐈", cards: [] } },
    ],
  },
  version: 8,
});
writeDeckStorage("manabrew-deck-storage", customized);
assert.equal(
  readDeckStorage("manabrew-deck-storage"),
  customized,
  "Future editor saves remain lossless",
);
const previous = localStorage.getItem("manabrew-deck-storage");
memory.set("another", "y".repeat(Math.floor(limit / 2)));
assert.throws(() => writeDeckStorage("manabrew-deck-storage", customized));
assert.equal(
  localStorage.getItem("manabrew-deck-storage"),
  previous,
  "Failed writes do not destroy stored decks",
);
memory.delete("another");

const cleared = JSON.stringify({
  state: {
    savedDecks: [],
    currentDeck: {
      name: "",
      format: "commander",
      cards: [],
      commanders: [],
      description: "A".repeat(150),
    },
  },
  version: 8,
});
writeDeckStorage("manabrew-deck-storage", cleared);
assert.equal(
  localStorage.getItem("manabrew-deck-storage"),
  cleared,
  "Clearing a compressed collection must persist its smaller plain snapshot",
);
const afterClear = JSON.stringify({
  state: { savedDecks: [], currentDeck: { name: "Fresh editor", cards: [] } },
  version: 8,
});
writeDeckStorage("manabrew-deck-storage", afterClear);
assert.equal(readDeckStorage("manabrew-deck-storage"), afterClear);

memory.set("manabrew-deck-storage", "~manabrew-decks:lzw24:v1~broken");
assert.throws(() => readDeckStorage("manabrew-deck-storage"), /envelope|code/i);
assert.equal(
  localStorage.getItem("manabrew-deck-storage"),
  "~manabrew-decks:lzw24:v1~broken",
  "A corrupt snapshot is never silently overwritten",
);

console.log(
  "IPAD_DECK_QUOTA_PASS",
  JSON.stringify({
    quotaReferenceDecks: 44,
    rawUtf16Bytes: serial.length * 2,
    compactUtf16Bytes: compact.length * 2,
    legacyReadable: true,
    localEditsPreserved: true,
    failedWriteAtomic: true,
    corruptReadProtected: true,
  }),
);

const key = "manabrew-deck-storage";
const marker = "manabrew-ipad-imported-version";
const baseline = "manabrew-github-deck-baselines-v2";
const manifest = JSON.parse(readFileSync(join(dirname(path), "offline-assets.json"), "utf8"));
const payload = readFileSync(path);
const request = () => new Response(payload);
globalThis.fetch = request;
const local = { id: "local:unchanged", deck: { name: "Private", cards: [] } };
const edited = structuredClone(decks[0]);
edited.deck.description = "edited by owner";
const partial = JSON.stringify({ state: { savedDecks: [edited, local] }, version: 8 });
memory.set(key, partial);
memory.set(marker, manifest.version);
const original = memory.get(key);
globalThis.fetch = () => new Response(payload.subarray(0, payload.length - 1));
await assert.rejects(syncPersonalDecks(manifest), /Version/);
assert.equal(memory.get(key), original);
globalThis.fetch = request;
memory.set("another", "z".repeat(limit / 2));
await assert.rejects(syncPersonalDecks(manifest));
assert.equal(memory.get(key), original);
assert.equal(memory.has(baseline), false);
memory.delete("another");
const result = await syncPersonalDecks(manifest);
assert.equal(result.preserved, 1);
const saved = JSON.parse(readDeckStorage(key)).state.savedDecks;
assert.deepEqual(
  saved.find((entry) => entry.id === local.id),
  local,
);
assert.equal(
  saved.find((entry) => entry.id.startsWith("local-github:")).deck.description,
  "edited by owner",
);
const hashes = JSON.parse(memory.get(baseline));
assert.equal(Object.keys(hashes).length, personal.decks.length);
for (const { id, deck, sourceHash } of personal.decks) {
  const match = saved.filter((entry) => entry.id === id);
  assert.equal(match.length, 1);
  assert.deepEqual(match[0].deck, deck);
  assert.equal(hashes[id].sourceHash, sourceHash);
}
const complete = memory.get(key);
assert.ok(
  limit - complete.length * 2 > 2 * 1024 * 1024,
  "Full catalog and protected local decks leave 2 MiB for edits",
);
const again = await syncPersonalDecks(manifest);
assert.equal(again.added + again.updated + again.preserved, 0);
assert.equal(memory.get(key), complete);
const restored = JSON.parse(readDeckStorage(key));
restored.state.savedDecks.find((entry) => entry.id === decks[1].id).deck.description =
  "changed despite current baseline";
restored.state.savedDecks = restored.state.savedDecks.filter((entry) => entry.id !== decks[2].id);
writeDeckStorage(key, JSON.stringify(restored));
const repair = await syncPersonalDecks(manifest);
assert.equal(repair.added, 2);
assert.equal(repair.preserved, 1);
const repaired = JSON.parse(readDeckStorage(key)).state.savedDecks;
assert.ok(repaired.some((entry) => entry.deck.description === "changed despite current baseline"));
for (const original of decks)
  assert.deepEqual(repaired.find((entry) => entry.id === original.id).deck, original.deck);

const archived = personal.decks.find((entry) => entry.previousLists.length > 1);
assert.ok(archived, "Catalog must list archived deck versions");
const currentCopy = (id, change = () => {}) => {
  const deck = structuredClone(archived.deck);
  deck.name += " (local)";
  delete deck.draft;
  change(deck);
  return { id, savedAt: 1, deck };
};
const olderDeck = structuredClone(archived.deck);
olderDeck.cards[0].identity.name = "Older card";
const lines = ["commanders", "cards"].flatMap((section) =>
  olderDeck[section].map(({ identity }) =>
    [section, identity.name, identity.setCode, identity.cardNumber].join("\t"),
  ),
);
const olderHash = createHash("sha256").update(JSON.stringify(lines.sort())).digest("hex");
const catalog = structuredClone(personal);
catalog.decks.find((entry) => entry.id === archived.id).previousLists.push(olderHash);
const catalogBytes = Buffer.from(JSON.stringify(catalog));
globalThis.fetch = () => new Response(catalogBytes);
const catalogManifest = {
  version: "duplicates",
  files: [
    {
      url: "/personal-decks.json",
      bytes: catalogBytes.length,
      sha256: createHash("sha256").update(catalogBytes).digest("hex"),
    },
  ],
};
const mustStay = [
  currentCopy("local-github:card", (deck) => (deck.cards[1].identity.name = "Own choice")),
  currentCopy("local-github:printing", (deck) => (deck.cards[1].identity.setCode = "own")),
  currentCopy("local-github:foil", (deck) => (deck.cards[1].identity.foil = true)),
  currentCopy("local-github:label", (deck) => (deck.labels = [{ name: "mine" }])),
  currentCopy("local-github:tag", (deck) => {
    deck.editor = { version: 1, tags: [{ id: "a", name: "ramp" }], layouts: [] };
  }),
  currentCopy("local-github:sideboard", (deck) => deck.sideboard.push(deck.cards[0])),
  currentCopy("local-github:renamed", (deck) => (deck.name = "My pirates")),
  currentCopy("local-github:open"),
  currentCopy("own-uuid"),
];
const resaved = structuredClone(archived.deck);
delete resaved.draft;
memory.set(
  key,
  JSON.stringify({
    state: {
      currentDeckId: "local-github:open",
      savedDecks: [
        { id: archived.id, savedAt: 1, deck: resaved },
        currentCopy("local-github:same"),
        currentCopy("local-github:german", (deck) => {
          deck.name = archived.deck.name + " (lokal)";
        }),
        { id: "local-github:older", savedAt: 1, deck: olderDeck },
        ...mustStay,
      ],
    },
    version: 8,
  }),
);
const cleanup = await syncPersonalDecks(catalogManifest);
assert.equal(cleanup.removed, 3);
assert.equal(cleanup.preserved, 0);
const cleaned = JSON.parse(readDeckStorage(key)).state.savedDecks;
assert.deepEqual(
  cleaned.filter((entry) => !entry.id.startsWith("github:")),
  mustStay,
);
assert.deepEqual(
  cleaned.filter((entry) => entry.id === archived.id).map((entry) => entry.deck),
  [archived.deck],
);
const settled = await syncPersonalDecks(catalogManifest);
assert.equal(settled.added + settled.updated + settled.preserved + settled.removed, 0);
console.log("GITHUB_DECK_DUPLICATES_PASS", JSON.stringify(cleanup));
console.log("GITHUB_DECK_REPAIR_PASS", JSON.stringify({ result, again, repair }));
