import { expect, test } from "nsh/test";
import { gzipSync } from "zlib";
import { fetchedAssetPath, fetchedSources, packSkin, readSkinPackage, spriteKeys, withFetched, withKeyed } from "./skin-package";

// A PNG of one pixel.
const pixel = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const dunes = {
  format: "talari-skin/1",
  id: "dunes",
  name: "Dunes",
  palette: { light: { background: "#f4ead8", primary: "#b0643a" } },
  background: { kind: "image", src: "assets/dunes.png" },
  variants: [{ when: { day: "night" }, background: { src: "assets/dunes-night.png" } }],
};
const assets = { "assets/dunes.png": pixel, "assets/dunes-night.png": pixel };

const packed = (value: unknown) => new Uint8Array(gzipSync(JSON.stringify(value)));
const plain = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
const refusal = (bytes: Uint8Array) => {
  const reading = readSkinPackage(bytes);
  return "error" in reading ? reading.error : null;
};

test("a gzipped skin reads with the pictures it shows, kept apart from its JSON", () => {
  const reading = readSkinPackage(packed({ ...dunes, assets: { ...assets, "assets/unused.png": pixel } }));
  if ("error" in reading) throw new Error(reading.error);
  expect(reading.skin.name).toBe("Dunes");
  expect(reading.assets.map((asset) => asset.path)).toEqual(["assets/dunes.png", "assets/dunes-night.png"]);
  expect(reading.assets[0].bytes.slice(1, 4)).toEqual(new TextEncoder().encode("PNG"));
  expect(JSON.parse(reading.json)).toEqual(dunes);
});

test("a skin packed to share reads back as it was kept, with its pictures", () => {
  const kept = readSkinPackage(packed({ ...dunes, assets }));
  if ("error" in kept) throw new Error(kept.error);
  const file = packSkin(kept.json, kept.assets);
  expect([file[0], file[1]]).toEqual([0x1f, 0x8b]);
  const again = readSkinPackage(file);
  if ("error" in again) throw new Error(again.error);
  expect(again.json).toBe(kept.json);
  expect(again.assets).toEqual(kept.assets);
});

test("a plain JSON skin reads, with no file of its own when it shows none", () => {
  const reading = readSkinPackage(plain({ ...dunes, background: { kind: "color", color: "#f4ead8" }, variants: [] }));
  if ("error" in reading) throw new Error(reading.error);
  expect(reading.assets).toEqual([]);
});

test("a skin's file is refused, saying why, when it is not one or not whole", () => {
  expect(refusal(new Uint8Array([0x1f, 0x8b, 1, 2, 3]))).toBe("This file is not a Talari skin, or it is damaged.");
  expect(refusal(plain("hello"))).toBe("This is not a Talari skin (talari-skin/1).");
  expect(refusal(new TextEncoder().encode("{"))).toBe("This skin is not valid JSON.");
  expect(refusal(packed({ ...dunes, assets: { "assets/dunes.png": pixel } }))).toBe("It shows assets/dunes-night.png, which it does not carry.");
  expect(refusal(packed({ ...dunes, assets: { ...assets, "assets/../x.png": pixel } }))).toBe("assets/../x.png is not a picture or video under assets/.");
  expect(refusal(packed({ ...dunes, assets: { ...assets, "assets/run.sh": pixel } }))).toBe("assets/run.sh is not a picture or video under assets/.");
  expect(refusal(packed({ ...dunes, assets: { ...assets, "assets/dunes.png": "not base64!" } }))).toBe("assets/dunes.png is not in base64.");
  expect(refusal(packed({ ...dunes, assets: [] }))).toBe("Its assets must be files by their assets/ path.");
});

test("a skin's file is weighed: the file, its JSON and what it unpacks to", () => {
  expect(refusal(new Uint8Array(20 * 1024 * 1024 + 1))).toBe("This skin is over 20 MB.");
  expect(refusal(packed({ ...dunes, description: undefined, padding: "x".repeat(300 * 1024), assets }))).toBe(
    "This skin is over 256 KB without its pictures and videos.",
  );
  // Zeros pack to almost nothing: unpacked, they are over the limit.
  const bomb = new Uint8Array(gzipSync(new Uint8Array(40 * 1024 * 1024)));
  expect(bomb.length < 1024 * 1024).toBe(true);
  expect(refusal(bomb)).toBe("This file is not a Talari skin, or it is damaged.");
});

test("only a reply's skin shows pictures on the agent's machine", () => {
  const generated = { ...dunes, background: { kind: "image", src: "/root/.hermes/cache/images/dunes.png" }, variants: [] };
  expect(refusal(plain(generated))).toBe("It shows /root/.hermes/cache/images/dunes.png, a picture on an agent's machine, which only a skin in a reply can show.");
  expect("error" in readSkinPackage(plain(generated), { agentPictures: true })).toBe(false);
});

test("a reply's pictures and videos from elsewhere are kept under assets/, each src moved to its file", () => {
  const linked = {
    ...dunes,
    background: { kind: "image", src: "/root/.hermes/cache/images/day.png" },
    variants: [
      { when: { day: "night" }, background: { src: "https://cdn.example.com/night?id=4" } },
      { when: { season: "winter" }, background: { src: "/root/.hermes/cache/images/day.png" } },
    ],
  };
  const reading = readSkinPackage(plain(linked), { agentPictures: true });
  if ("error" in reading) throw new Error(reading.error);
  expect(fetchedSources(reading.skin)).toEqual(["/root/.hermes/cache/images/day.png", "https://cdn.example.com/night?id=4"]);
  expect(fetchedAssetPath(0, "image/png", "/root/day.png")).toBe("assets/file-1.png");
  expect(fetchedAssetPath(1, "image/jpeg; charset=binary", "https://cdn.example.com/night")).toBe("assets/file-2.jpg");
  expect(fetchedAssetPath(2, "application/octet-stream", "https://cdn.example.com/clip.mp4?v=2")).toBe("assets/file-3.mp4");
  expect(fetchedAssetPath(3, null, "https://cdn.example.com/night")).toBe(null);

  const bytes = new Uint8Array([1, 2, 3]);
  // The night picture did not download: it stays a link.
  const kept = withFetched(reading.json, new Map([["/root/.hermes/cache/images/day.png", { path: "assets/file-1.png", bytes }]]));
  if ("error" in kept) throw new Error(kept.error);
  expect(kept.skin.background?.src).toBe("assets/file-1.png");
  expect(kept.skin.variants.map((variant) => variant.background?.src)).toEqual(["https://cdn.example.com/night?id=4", "assets/file-1.png"]);
  expect(kept.assets).toEqual([{ path: "assets/file-1.png", bytes }]);
  expect(JSON.parse(kept.json).variants[1].background.src).toBe("assets/file-1.png");
});

test("a skin's sprites carry their pictures, fetched as a background's are, and those keyed are kept clear in their place", () => {
  const generated = "/root/.hermes/cache/images/fox.png";
  const foxes = {
    ...dunes,
    background: { ...dunes.background, sprites: [{ src: generated, at: [0.3, 0.9], key: "#ff00ff" }, { src: "assets/grass.png", at: [0.5, 0.9] }] },
    variants: [{ when: { day: "night" }, background: { sprites: [{ src: generated, at: [0.6, 0.9], key: "#ff00ff" }] } }],
  };
  expect(refusal(packed({ ...foxes, assets }))).toBe(`It shows ${generated}, a picture on an agent's machine, which only a skin in a reply can show.`);
  const missing = readSkinPackage(packed({ ...foxes, assets }), { agentPictures: true });
  expect("error" in missing && missing.error).toBe("It shows assets/grass.png, which it does not carry.");
  const reading = readSkinPackage(plain({ ...foxes, assets: { ...assets, "assets/grass.png": pixel } }), { agentPictures: true });
  if ("error" in reading) throw new Error(reading.error);
  expect(fetchedSources(reading.skin)).toEqual([generated]);

  const fetched = withFetched(reading.json, new Map([[generated, { path: "assets/file-1.png", bytes: new Uint8Array([1]) }]]));
  if ("error" in fetched) throw new Error(fetched.error);
  const fox = { ...fetched, assets: [...reading.assets, ...fetched.assets] };
  expect(spriteKeys(fox.skin)).toEqual([{ src: "assets/file-1.png", key: "#ff00ff" }]);

  const clear = new Uint8Array([2]);
  const kept = withKeyed(fox, new Map([[spriteKeys(fox.skin)[0], clear]]));
  if ("error" in kept) throw new Error(kept.error);
  expect(kept.skin.background?.sprites.map(({ src, key }) => ({ src, key }))).toEqual([
    { src: "assets/keyed-1.png", key: null },
    { src: "assets/grass.png", key: null },
  ]);
  expect(kept.skin.variants[0].background?.sprites?.[0].src).toBe("assets/keyed-1.png");
  // The fetched picture is shown by no sprite once keyed: it is not kept.
  expect(kept.assets.map((asset) => asset.path).sort()).toEqual(["assets/dunes.png", "assets/grass.png", "assets/keyed-1.png"]);
  expect(kept.assets.find((asset) => asset.path === "assets/keyed-1.png")?.bytes).toEqual(clear);
});
