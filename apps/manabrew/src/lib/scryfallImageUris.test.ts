import { describe, expect, it } from "vitest";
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
