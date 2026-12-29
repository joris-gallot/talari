import { expect, test } from "nsh/test";
import { shippedSkins } from "../skins";
import { themeFromPalettes } from "./skin";
import { dayPhase, declaredUniforms, parseSkin, readSkin, type SkinMoment, seasonOf, seasonPhase, skinAt, skinShaders, southernRegion, type TalariSkin } from "./skin-format";

const shader = "struct Uniforms { day: f32, accent: vec4f }\nfn shade(uv: vec2f) -> vec4f { return vec4f(uv, uniforms.day, 1.0); }";
const minimal = { format: "talari-skin/1", id: "pond", name: "Pond", palette: { dark: { background: "#0f1a2b", primary: "#9cc4ff" } } };
const moment: SkinMoment = { day: "day", season: "summer", activity: "idle", appearance: "dark" };

const read = (value: unknown): TalariSkin => {
  const reading = parseSkin(value);
  if ("error" in reading) throw new Error(reading.error);
  return reading.skin;
};
const refusal = (value: unknown) => {
  const reading = parseSkin(value);
  return "error" in reading ? reading.error : null;
};

test("the skins Talari ships read, each with a background, its pictures bundled, and both appearances", () => {
  const skins = shippedSkins.map(({ skin }) => read(skin));
  expect(skins.map((skin) => skin.id)).toEqual(["ciel", "rivage", "plume"]);
  for (const [index, skin] of skins.entries()) {
    expect(skin.background).toBeTruthy();
    const { files } = shippedSkins[index];
    const named = [skin.background, ...skin.variants.map((variant) => variant.background)].flatMap((ground) => [ground?.src, ground?.emblem?.src, ...(ground?.sprites ?? []).map((sprite) => sprite.src)]);
    for (const src of named.filter((src): src is string => !!src)) expect(files[src] ? src : `${skin.id} lacks ${src}`).toBe(src);
    expect(Object.keys(files).every((file) => named.includes(file))).toBe(true);
    expect(skin.palette.light && skin.palette.dark).toBeTruthy();
    const theme = themeFromPalettes(skin.palette.light, skin.palette.dark);
    expect(theme?.light?.background && theme?.dark?.background).toBeTruthy();
    expect(theme?.adjusted).toEqual([]);
  }
});

test("a skin with a palette and nothing else reads, its defaults filled in", () => {
  expect(read(minimal)).toEqual({
    id: "pond",
    name: "Pond",
    author: null,
    description: null,
    palette: { light: null, dark: { background: "#0f1a2b", primary: "#9cc4ff" } },
    background: null,
    variants: [],
  });
  expect(read({ ...minimal, background: { kind: "shader", source: shader } }).background).toEqual({
    kind: "shader",
    color: null,
    src: null,
    source: shader,
    effect: null,
    veil: null,
    frameRate: 30,
    sprites: [],
    halftone: null,
    fade: null,
    emblem: null,
  });
});

test("a background's emblem reads at its size, and a variant takes it away", () => {
  const skin = read({
    ...minimal,
    background: { kind: "color", color: "#101014", emblem: { src: "assets/wing.png" } },
    variants: [{ when: { day: "night" }, background: { emblem: null } }],
  });
  expect(skin.background?.emblem).toEqual({ src: "assets/wing.png", size: 160 });
  expect(skinAt(skin, { ...moment, day: "night" }).background?.emblem).toBe(null);
  expect(refusal({ ...minimal, background: { kind: "color", color: "#101014", emblem: { src: "assets/wing.mp4" } } })).toContain("emblem's src");
  expect(refusal({ ...minimal, background: { kind: "color", color: "#101014", emblem: { src: "assets/wing.png", size: 900 } } })).toContain("emblem's size");
});

test("a background drawn as dots and faded reads, and a variant turns them off", () => {
  const skin = read({
    ...minimal,
    background: { kind: "color", color: "#223344", halftone: true, fade: [0.3, 0.9] },
    variants: [{ when: { day: "night" }, background: { halftone: { cell: 6 }, fade: null } }],
  });
  expect(skin.background).toMatchObject({ halftone: { cell: 3.5 }, fade: { from: 0.3, to: 0.9 } });
  expect(skinAt(skin, { ...moment, day: "night" }).background).toMatchObject({ halftone: { cell: 6 }, fade: null });
  expect(refusal({ ...minimal, background: { kind: "color", color: "#223344", halftone: { cell: 1 } } })).toContain("halftone");
  expect(refusal({ ...minimal, background: { kind: "color", color: "#223344", fade: [0.9, 0.3] } })).toContain("fade");
});

test("a background's sprites read, their defaults filled in, and a variant replaces them", () => {
  const fox = { src: "assets/fox.png", at: [0.3, 0.9] };
  const skin = read({
    ...minimal,
    background: { kind: "color", color: "#d9b48a", sprites: [fox, { src: "/root/.hermes/cache/images/bird.webp", at: [0.7, 0.2], frames: 4, fps: 6, size: 0.08, motion: "float", walk: { to: [0.9, 0.2], seconds: 20 }, key: "#ff00ff", pixelated: true }] },
    variants: [{ when: { day: "night" }, background: { sprites: null } }],
  });
  expect(skin.background?.sprites).toEqual([
    { src: "assets/fox.png", frames: 1, fps: 8, at: [0.3, 0.9], size: 0.15, motion: "none", walk: null, key: null, pixelated: false },
    { src: "/root/.hermes/cache/images/bird.webp", frames: 4, fps: 6, at: [0.7, 0.2], size: 0.08, motion: "float", walk: { to: [0.9, 0.2], seconds: 20 }, key: "#ff00ff", pixelated: true },
  ]);
  expect(skinAt(skin, { ...moment, day: "night" }).background?.sprites).toEqual([]);
  expect(skinAt(skin, moment).background?.sprites).toHaveLength(2);
});

test("a sprite that is not one says why", () => {
  const sprite = (fields: Record<string, unknown>) => refusal({ ...minimal, background: { kind: "color", color: "#000", sprites: [{ src: "assets/fox.png", at: [0.5, 0.5], ...fields }] } });
  expect(sprite({ src: "assets/fox.mp4" })).toBe("Its background's sprite 1's src must be a picture: an https URL, a file under assets/, or its absolute path on the agent's machine.");
  expect(sprite({ at: [0.5] })).toBe("Its background's sprite 1's at must be [x, y], each from 0 to 1.");
  expect(sprite({ frames: 40 })).toBe("Its background's sprite 1's frames must be from 1 to 32.");
  expect(sprite({ size: 0.9 })).toBe("Its background's sprite 1's size must be from 0.02 to 0.6.");
  expect(sprite({ motion: "spin" })).toBe("Its background's sprite 1's motion must be none, bob, sway, float, breathe.");
  expect(sprite({ walk: { to: [0.2, 0.5], seconds: 1 } })).toBe("Its background's sprite 1's walk's seconds must be from 2 to 600.");
  expect(sprite({ key: "pink-ish" })).toBe("Its background's sprite 1's key is not a color.");
  expect(sprite({})).toBe(null);
  const many = Array.from({ length: 13 }, () => ({ src: "assets/fox.png", at: [0.5, 0.5] }));
  expect(refusal({ ...minimal, background: { kind: "color", color: "#000", sprites: many } })).toBe("Its background has more than 12 sprites.");
});

test("a skin that is not one says why", () => {
  expect(refusal({ ...minimal, format: "talari-skin/2" })).toBe("This is not a Talari skin (talari-skin/1).");
  expect(refusal({ ...minimal, id: "Pond!" })).toBe("Its id must be lowercase letters, digits and dashes.");
  expect(refusal({ ...minimal, name: "" })).toBe("Its name must be text of 64 characters at most.");
  expect(refusal({ ...minimal, palette: { dark: { primary: "#fff" } } })).toBe("Its palette needs a background, light or dark.");
  expect(refusal({ ...minimal, palette: { dark: { background: "#000", card: "#111" } } })).toMatch(/^palette\.dark\.card is not one of/);
  expect(refusal({ ...minimal, palette: { dark: { background: "teal" } } })).toBe("palette.dark.background is not a color.");
  expect(refusal({ ...minimal, background: { kind: "shader", source: "fn main() {}" } })).toBe(
    "Its background's source must be WGSL with fn shade(uv: vec2f) -> vec4f.",
  );
  expect(refusal({ ...minimal, background: { kind: "shader" } })).toBe("A shader background needs its source.");
  const badSrc = "Its background's src must be an https URL, a picture or video under assets/, or a picture's absolute path on the agent's machine.";
  for (const src of ["http://example.com/a.jpg", "assets/../../etc/passwd", "/home/hermes/.hermes/.env", "/tmp/../etc/a.png", "cache/images/a.png"])
    expect(refusal({ ...minimal, background: { kind: "image", src } })).toBe(badSrc);
  expect(refusal({ ...minimal, background: { kind: "image", src: "/root/.hermes/cache/images/cabin.webp" } })).toBe(null);
  expect(refusal({ ...minimal, background: { kind: "video", src: "/root/.hermes/cache/images/cabin.png" } })).toBe(
    "A video background's src must be an https URL or a video under assets/.",
  );
  expect(refusal({ ...minimal, background: { kind: "color", color: "#000", veil: 0.95 } })).toBe("Its background's veil must be from 0 to 0.9.");
  expect(refusal({ ...minimal, background: { kind: "shader", source: shader, frameRate: 120 } })).toBe(
    "Its background's frameRate must be from 1 to 60.",
  );
  expect(refusal({ ...minimal, variants: [{ when: { weather: "rain" } }] })).toBe("Variant 1's when names weather: it takes day, season, activity, appearance.");
  expect(refusal({ ...minimal, variants: [{ when: { day: "noon" } }] })).toBe("Variant 1's day must be night, morning, day, evening.");
});

test("a skin's JSON is weighed and parsed before it is read", () => {
  expect(readSkin("{")).toEqual({ error: "This skin is not valid JSON." });
  expect(readSkin(JSON.stringify({ ...minimal, description: "x".repeat(300_000) }))).toEqual({ error: "This skin is over 256 KB." });
  expect("skin" in readSkin(JSON.stringify(minimal))).toBe(true);
});

test("the variants whose moment it is lay their colors and background over the skin's, in order", () => {
  const skin = read({
    ...minimal,
    palette: { light: { background: "#f4f4f4" }, dark: { background: "#0f1a2b", primary: "#9cc4ff" } },
    background: { kind: "shader", source: shader, color: "#123456", veil: 0.5 },
    variants: [
      { when: { day: "night" }, palette: { dark: { primary: "#ffd27a" } }, background: { veil: 0.7 } },
      { when: { day: "night", activity: "working" }, palette: { light: null } },
      { when: { season: "winter" }, background: { kind: "image" } },
    ],
  });
  expect(skinAt(skin, moment).palette.dark?.primary).toBe("#9cc4ff");
  const night = skinAt(skin, { ...moment, day: "night" });
  expect(night.palette.dark).toEqual({ background: "#0f1a2b", primary: "#ffd27a" });
  expect(night.palette.light).toEqual({ background: "#f4f4f4" });
  expect(night.background?.veil).toBe(0.7);
  expect(skinAt(skin, { ...moment, day: "night", activity: "working" }).palette.light).toBe(null);
  // An image without its src is no background: the skin's own stays.
  expect(skinAt(skin, { ...moment, season: "winter" }).background?.kind).toBe("shader");
});

test("the day has four phases and the year four seasons, turned around in the south", () => {
  expect([0, 5.9, 6, 9.9, 10, 17.9, 18, 20.9, 21, 23.5].map(dayPhase)).toEqual([
    "night", "night", "morning", "morning", "day", "day", "evening", "evening", "night", "night",
  ]);
  const at = (month: number, day: number, southern = false) => seasonOf(seasonPhase(new Date(2026, month - 1, day, 12), southern));
  expect([at(3, 25), at(7, 1), at(10, 15), at(1, 10)]).toEqual(["spring", "summer", "autumn", "winter"]);
  expect([at(1, 10, true), at(7, 1, true)]).toEqual(["summer", "winter"]);
  expect([southernRegion("AU"), southernRegion("nz"), southernRegion("FR"), southernRegion(null)]).toEqual([true, true, false, false]);
});

test("a shader is given only the uniforms its struct declares", () => {
  expect([...declaredUniforms(shader)]).toEqual(["day", "accent"]);
  expect(declaredUniforms("fn shade(uv: vec2f) -> vec4f { return vec4f(1.0); }").size).toBe(0);
});

test("a skin's shaders are listed once each, named where they first show", () => {
  const shade = (n: number) => `fn shade(uv: vec2f) -> vec4f { return vec4f(${n}.0); }`;
  const read = parseSkin({
    format: "talari-skin/1",
    id: "cabin",
    name: "Cabin",
    palette: { light: { background: "#eaf4fc" } },
    background: { kind: "image", src: "https://example.com/a.png", effect: shade(1) },
    variants: [
      { when: { day: "night" }, background: { src: "https://example.com/b.png" } },
      { when: { activity: "working" }, background: { effect: shade(2) } },
      { when: { appearance: "dark" }, background: { kind: "shader", source: shade(3), effect: shade(1) } },
    ],
  });
  if (!("skin" in read)) throw new Error(read.error);
  expect(skinShaders(read.skin)).toEqual([
    { where: "its background's effect", source: shade(1) },
    { where: "variant 2's effect", source: shade(2) },
    { where: "variant 3's source", source: shade(3) },
  ]);
});
