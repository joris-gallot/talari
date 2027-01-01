import { expect, test } from "nsh/test";
import { readGallery, weight } from "./gallery";

test("the gallery's index keeps each skin with an id, a name and an https link, once", () => {
  const gallery = readGallery({
    format: "talari-gallery/1",
    page: "https://talari.dev/skins",
    skins: [
      {
        id: "dunes",
        name: "Dunes",
        author: "Talari",
        description: "Sand under the hour's light",
        link: "https://talari.dev/skins/dunes.talari-skin",
        size: 858167,
        preview: { light: "https://talari.dev/_astro/dunes-light.webp", dark: "https://talari.dev/_astro/dunes-dark.webp" },
      },
      // Its one capture stands for both appearances.
      { id: "horizon", name: "Horizon", link: "https://talari.dev/skins/horizon.talari-skin", preview: { dark: "https://talari.dev/h.webp" } },
      { id: "plain", name: "Plain", link: "http://talari.dev/skins/plain.talari-skin" },
      { id: "nameless", link: "https://talari.dev/skins/nameless.talari-skin" },
      { id: "dunes", name: "Dunes again", link: "https://talari.dev/skins/dunes.talari-skin" },
      "not a skin",
    ],
  });
  expect(gallery?.skins.map((skin) => skin.id)).toEqual(["dunes", "horizon"]);
  expect(gallery?.skins[0]).toEqual({
    id: "dunes",
    name: "Dunes",
    author: "Talari",
    description: "Sand under the hour's light",
    link: "https://talari.dev/skins/dunes.talari-skin",
    size: 858167,
    preview: { light: "https://talari.dev/_astro/dunes-light.webp", dark: "https://talari.dev/_astro/dunes-dark.webp" },
  });
  expect(gallery?.skins[1]).toMatchObject({ author: null, description: null, size: null, preview: { light: "https://talari.dev/h.webp", dark: "https://talari.dev/h.webp" } });
});

test("an answer that is not the gallery's index reads as none", () => {
  expect(readGallery({ skins: [] })).toBe(null);
  expect(readGallery({ format: "talari-gallery/2", skins: [] })).toBe(null);
  expect(readGallery("<html>")).toBe(null);
  expect(readGallery({ format: "talari-gallery/1" })).toEqual({ page: "https://talari.dev/skins", skins: [] });
});

test("a skin file's weight reads in KB, then MB", () => {
  expect(weight(1349)).toBe("1 KB");
  expect(weight(300)).toBe("1 KB");
  expect(weight(858167)).toBe("838 KB");
  expect(weight(1_300_000)).toBe("1.2 MB");
});
