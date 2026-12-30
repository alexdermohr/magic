import { afterEach, describe, expect, it, vi } from "vitest";
import { cachedCardGlintAsset } from "@/lib/cardGlintAssetCache";
import { currentScryfallImageUrl, legacyScryfallImageUrl, withImageUris } from "@/lib/scryfallImageUris";

const cdn = "https://cards.scryfall.io/";

describe("Scryfall WebP migration", () => {
  it("normalizes saved-deck JPEG and PNG URLs, preserving query and fragment", () => {
    for (const [old, current] of [
      ["small", "thumb"], ["normal", "grid"], ["large", "display"],
      ["art_crop", "art"], ["border_crop", "crop"], ["png", "display"],
    ]) {
      const saved = cdn + old + "/front/1/2/card." + (old === "png" ? "png" : "jpg") + "?v=1#face";
      const url = cdn + current + "/front/1/2/card.webp?v=1#face";
      expect(currentScryfallImageUrl(saved)).toBe(url);
      expect(currentScryfallImageUrl(url)).toBe(url);
      if (old !== "png") expect(legacyScryfallImageUrl(url)).toBe(saved);
    }
  });

  it("does not rewrite unrelated assets", () => {
    for (const url of ["https://example.org/normal/card.jpg", "/assets/card.png", cdn + "unknown/a.jpg"]) {
      expect(currentScryfallImageUrl(url)).toBe(url);
      expect(legacyScryfallImageUrl(url)).toBe(url);
    }
  });

  afterEach(() => vi.unstubAllGlobals());

  it("uses old PNG-only offline art for the normalized display URL", async () => {
    const png = cdn + "png/front/1/2/card.png?v=1";
    const display = cdn + "display/front/1/2/card.webp?v=1";
    const asset = new Response("old PNG", { headers: { "Content-Type": "image/png" } });
    const match = vi.fn(async (key: string) => key === png ? asset : undefined);
    vi.stubGlobal("isSecureContext", true);
    vi.stubGlobal("caches", { open: async () => ({ match }) });
    expect(await cachedCardGlintAsset(display)).toBe(asset);
    expect(match.mock.calls.map(([key]) => key)).toEqual([
      display, cdn + "large/front/1/2/card.jpg?v=1", png,
    ]);
    expect(await cachedCardGlintAsset(png)).toBe(asset);
  });

  it("maps new API image keys for cards, faces, and list responses", () => {
    const image_uris = { thumb: "t", grid: "g", display: "d", art: "a", crop: "c" };
    const expected = { small: "t", normal: "g", large: "d", png: "d", art_crop: "a", border_crop: "c" };
    const card = { image_uris: { ...image_uris }, card_faces: [{ image_uris: { ...image_uris } }] };
    expect(withImageUris(card).image_uris).toEqual(expected);
    expect(card.card_faces[0].image_uris).toEqual(expected);
    const list = { data: [{ image_uris: { ...image_uris } }, { image_uris: { normal: "old" } }] };
    expect(withImageUris(list).data[0].image_uris).toEqual(expected);
    expect(list.data[1].image_uris).toMatchObject({ normal: "old" });
  });
});
