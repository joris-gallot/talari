// Talari's own skins (DESIGN.md, Foundations): the talari-skin/1 format, read and checked, and what a skin shows at a
// moment (the time of day, the season, what the open conversation's agent is doing, the appearance). A skin is data:
// colors, a background, and WGSL that only the GPU runs.
import { parseColor } from "./color";
import { isRecord } from "./decode";
import { type Palette, paletteSeeds } from "./skin";

export const skinFormat = "talari-skin/1";

/** The most a skin's JSON may weigh. */
export const maxSkinBytes = 256 * 1024;
const maxShaderBytes = 64 * 1024;
const maxVariants = 32;
const maxSprites = 12;

export type DayPhase = "night" | "morning" | "day" | "evening";
export type Season = "spring" | "summer" | "autumn" | "winter";
export type SkinActivity = "idle" | "working" | "waiting" | "failed";
export type SkinAppearance = "light" | "dark";
export type BackgroundKind = "color" | "image" | "video" | "shader";
export type SpriteMotion = "none" | "bob" | "sway" | "float" | "breathe";

/** A moment a skin can change with: its variants' `when` names some of these. */
export interface SkinMoment {
  day: DayPhase;
  season: Season;
  activity: SkinActivity;
  appearance: SkinAppearance;
}

/** What draws behind the conversations: a color, a picture or a video (`src`), or a shader (`source`). */
export interface SkinBackground {
  kind: BackgroundKind;
  /** Drawn under it, and in its place when it cannot draw. */
  color: string | null;
  /**
   * A picture's or a video's: an https URL, `assets/<path>` in the skin's folder, or a picture on the agent's machine
   * (an absolute path), which only a reply's skin shows until it is kept.
   */
  src: string | null;
  /** A shader's WGSL. */
  source: string | null;
  /** A picture's WGSL, drawn through it. */
  effect: string | null;
  /** How much of the theme's background covers it, 0 to 0.9; `null`: Talari's 0.6. */
  veil: number | null;
  /** How often a shader redraws at most, 1 to 60. */
  frameRate: number;
  /** Pictures standing over it, under the veil. */
  sprites: SkinSprite[];
  /** All of it drawn as a screen of dots `cell` points apart (2 to 12), over a pale wash of it. */
  halftone: { cell: number } | null;
  /** All of it fading into the palette's background from `from` down to `to`, fractions of its height. */
  fade: { from: number; to: number } | null;
  /** A picture an empty conversation shows above its question, drawn as dots. */
  emblem: SkinEmblem | null;
}

/** A picture whose light shape (its lightness where it is opaque) an empty conversation draws as dots, `size` points wide and high (48 to 320). */
export interface SkinEmblem {
  src: string;
  size: number;
}

/** A picture standing on a skin's background: still, or its frames side by side played in turn, moving or walking. */
export interface SkinSprite {
  /** A picture, as a background's `src` is. */
  src: string;
  /** How many frames it holds side by side, 1 to 32, played `fps` a second (1 to 24). */
  frames: number;
  fps: number;
  /** Where its feet stand (the middle of its bottom edge), in the window's `uv`. */
  at: [number, number];
  /** Its height, a fraction of the window's (0.02 to 0.6). */
  size: number;
  /** How Talari moves it where it stands. */
  motion: SpriteMotion;
  /** Back and forth between `at` and `to`, `seconds` each way, turned to face the way it goes. */
  walk: { to: [number, number]; seconds: number } | null;
  /** A color its picture shows where it should be clear (a generated picture's flat background). */
  key: string | null;
  /** Its pixels drawn as sharp squares, for pixel art. */
  pixelated: boolean;
}

export interface SkinPalettes {
  light: Palette | null;
  dark: Palette | null;
}

/** What a skin changes at the moments `when` names (all of them): its palettes' colors, its background's fields. */
export interface SkinVariant {
  when: Partial<SkinMoment>;
  palette: Partial<SkinPalettes>;
  background: Partial<SkinBackground> | null;
}

export interface TalariSkin {
  id: string;
  name: string;
  author: string | null;
  /** What it does, in a line. */
  description: string | null;
  palette: SkinPalettes;
  background: SkinBackground | null;
  variants: SkinVariant[];
}

/** A skin read: the skin, or why it is not one, said for the user. */
export type SkinReading = { skin: TalariSkin } | { error: string };

const moments: { [K in keyof SkinMoment]: readonly SkinMoment[K][] } = {
  day: ["night", "morning", "day", "evening"],
  season: ["spring", "summer", "autumn", "winter"],
  activity: ["idle", "working", "waiting", "failed"],
  appearance: ["light", "dark"],
};
const kinds: readonly BackgroundKind[] = ["color", "image", "video", "shader"];
const spriteMotions: readonly SpriteMotion[] = ["none", "bob", "sway", "float", "breathe"];

class SkinError extends Error {}
const fail = (message: string): never => {
  throw new SkinError(message);
};

/** A skin from its JSON text, weighed first. */
export function readSkin(text: string): SkinReading {
  if (new TextEncoder().encode(text).length > maxSkinBytes) return { error: "This skin is over 256 KB." };
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { error: "This skin is not valid JSON." };
  }
  return parseSkin(value);
}

/** A skin from its parsed JSON, every field checked. */
export function parseSkin(value: unknown): SkinReading {
  try {
    if (!isRecord(value) || value.format !== skinFormat) fail(`This is not a Talari skin (${skinFormat}).`);
    const skin = value as Record<string, unknown>;
    const id = skin.id;
    if (typeof id !== "string" || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(id)) fail("Its id must be lowercase letters, digits and dashes.");
    const palette = palettes(skin.palette, "palette");
    if (!palette.light?.background && !palette.dark?.background) fail("Its palette needs a background, light or dark.");
    const variants = skin.variants ?? [];
    if (!Array.isArray(variants)) fail("Its variants must be a list.");
    if ((variants as unknown[]).length > maxVariants) fail(`It has more than ${maxVariants} variants.`);
    return {
      skin: {
        id: id as string,
        name: text(skin.name, "name", 64) ?? fail("It needs a name."),
        author: text(skin.author, "author", 64),
        description: text(skin.description, "description", 200),
        palette: { light: palette.light ?? null, dark: palette.dark ?? null },
        background: skin.background === undefined || skin.background === null ? null : background(skin.background),
        variants: (variants as unknown[]).map(variant),
      },
    };
  } catch (error) {
    if (error instanceof SkinError) return { error: error.message };
    throw error;
  }
}

function text(value: unknown, field: string, max: number): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string" || !value.trim() || value.length > max) fail(`Its ${field} must be text of ${max} characters at most.`);
  return (value as string).trim();
}

function palettes(value: unknown, field: string): Partial<SkinPalettes> {
  if (value === undefined) return {};
  if (!isRecord(value)) fail(`Its ${field} must give light and dark colors.`);
  const result: Partial<SkinPalettes> = {};
  for (const appearance of moments.appearance) {
    const colors = (value as Record<string, unknown>)[appearance];
    if (colors === undefined) continue;
    if (colors === null) {
      result[appearance] = null;
      continue;
    }
    if (!isRecord(colors)) fail(`Its ${field}.${appearance} must be colors by name.`);
    const palette: Palette = {};
    for (const [seed, color] of Object.entries(colors as Record<string, unknown>)) {
      if (!(paletteSeeds as readonly string[]).includes(seed)) fail(`${field}.${appearance}.${seed} is not one of ${paletteSeeds.join(", ")}.`);
      if (!parseColor(color)) fail(`${field}.${appearance}.${seed} is not a color.`);
      palette[seed] = color as string;
    }
    result[appearance] = palette;
  }
  return result;
}

const shaderText = (value: unknown, field: string): string | null => {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string" || !/fn\s+shade\s*\(/.test(value)) fail(`Its ${field} must be WGSL with fn shade(uv: vec2f) -> vec4f.`);
  if (new TextEncoder().encode(value as string).length > maxShaderBytes) fail(`Its ${field} is over 64 KB.`);
  return value as string;
};

/** A file a skin carries, beside its JSON: a picture or a video, straight under `assets/`. */
export const assetPattern = /^assets\/[\w-][\w.-]*\.(?:jpe?g|png|webp|gif|mp4|m4v|mov)$/i;

/** A picture on the agent's machine, as `image_generate` gives it: an absolute path, read through the gateway. */
export const agentPicturePattern = /^\/(?!.*(?:^|\/)\.\.(?:\/|$))[^\0\n]*\.(?:jpe?g|png|webp|gif)$/i;

const source = (value: unknown): string | null => {
  if (value === undefined || value === null) return null;
  const ok = typeof value === "string" && (/^https:\/\/\S+$/.test(value) || assetPattern.test(value) || agentPicturePattern.test(value));
  if (!ok) fail("Its background's src must be an https URL, a picture or video under assets/, or a picture's absolute path on the agent's machine.");
  return value as string;
};

/** A background's fields as given, each checked; a variant gives some of them. */
function backgroundFields(value: unknown): Partial<SkinBackground> {
  if (!isRecord(value)) fail("Its background must be an object.");
  const given = value as Record<string, unknown>;
  const fields: Partial<SkinBackground> = {};
  if (given.kind !== undefined) {
    if (!kinds.includes(given.kind as BackgroundKind)) fail(`Its background's kind must be ${kinds.join(", ")}.`);
    fields.kind = given.kind as BackgroundKind;
  }
  if (given.color !== undefined) {
    if (!parseColor(given.color)) fail("Its background's color is not a color.");
    fields.color = given.color as string;
  }
  if (given.src !== undefined) fields.src = source(given.src);
  if (given.source !== undefined) fields.source = shaderText(given.source, "background's source");
  if (given.effect !== undefined) fields.effect = shaderText(given.effect, "background's effect");
  if (given.veil !== undefined && given.veil !== null) {
    if (typeof given.veil !== "number" || !(given.veil >= 0 && given.veil <= 0.9)) fail("Its background's veil must be from 0 to 0.9.");
    fields.veil = given.veil as number;
  }
  if (given.frameRate !== undefined) {
    if (typeof given.frameRate !== "number" || !(given.frameRate >= 1 && given.frameRate <= 60)) fail("Its background's frameRate must be from 1 to 60.");
    fields.frameRate = Math.round(given.frameRate as number);
  }
  if (given.sprites !== undefined) fields.sprites = given.sprites === null ? [] : sprites(given.sprites);
  if (given.halftone !== undefined) fields.halftone = halftone(given.halftone);
  if (given.fade !== undefined) fields.fade = fade(given.fade);
  if (given.emblem !== undefined) fields.emblem = emblem(given.emblem);
  return fields;
}

function emblem(value: unknown): SkinEmblem | null {
  if (value === null) return null;
  const given = isRecord(value) ? value : {};
  if (!isPicture(given.src)) fail("Its background's emblem's src must be a picture: an https URL, a file under assets/, or its absolute path on the agent's machine.");
  const size = given.size ?? 160;
  if (typeof size !== "number" || !(size >= 48 && size <= 320)) fail("Its background's emblem's size must be from 48 to 320.");
  return { src: given.src as string, size: size as number };
}

/** A picture's src, as a sprite or an emblem takes it: an https URL, a file under assets/, or one on the agent's machine. */
const isPicture = (src: unknown) =>
  typeof src === "string" && /\.(?:jpe?g|png|webp|gif)$/i.test(src) && (/^https:\/\/\S+$/.test(src) || assetPattern.test(src) || agentPicturePattern.test(src));

const defaultCell = 3.5;

function halftone(value: unknown): SkinBackground["halftone"] {
  if (value === null || value === false) return null;
  if (value === true) return { cell: defaultCell };
  const cell = isRecord(value) ? (value.cell ?? defaultCell) : undefined;
  if (typeof cell !== "number" || !(cell >= 2 && cell <= 12)) fail('Its background\'s halftone must be true, or { "cell": n } with n from 2 to 12.');
  return { cell: cell as number };
}

function fade(value: unknown): SkinBackground["fade"] {
  if (value === null || value === false) return null;
  const ok = Array.isArray(value) && value.length === 2 && value.every((n) => typeof n === "number" && n >= 0 && n <= 1) && value[0] < value[1];
  if (!ok) fail("Its background's fade must be [from, to], each from 0 to 1, from above to.");
  return { from: (value as number[])[0], to: (value as number[])[1] };
}

function sprites(value: unknown): SkinSprite[] {
  if (!Array.isArray(value)) fail("Its background's sprites must be a list.");
  if ((value as unknown[]).length > maxSprites) fail(`Its background has more than ${maxSprites} sprites.`);
  return (value as unknown[]).map((given, index) => sprite(given, `Its background's sprite ${index + 1}`));
}

function sprite(value: unknown, name: string): SkinSprite {
  if (!isRecord(value)) fail(`${name} must be an object.`);
  const given = value as Record<string, unknown>;
  const between = (field: string, min: number, max: number, fallback: number) => {
    const number = given[field] ?? fallback;
    if (typeof number !== "number" || !(number >= min && number <= max)) fail(`${name}'s ${field} must be from ${min} to ${max}.`);
    return number as number;
  };
  const point = (value: unknown, field: string): [number, number] => {
    const ok = Array.isArray(value) && value.length === 2 && value.every((n) => typeof n === "number" && n >= 0 && n <= 1);
    if (!ok) fail(`${name}'s ${field} must be [x, y], each from 0 to 1.`);
    return [(value as number[])[0], (value as number[])[1]];
  };
  const src = given.src;
  if (!isPicture(src)) fail(`${name}'s src must be a picture: an https URL, a file under assets/, or its absolute path on the agent's machine.`);
  const motion = given.motion ?? "none";
  if (!spriteMotions.includes(motion as SpriteMotion)) fail(`${name}'s motion must be ${spriteMotions.join(", ")}.`);
  let walk: SkinSprite["walk"] = null;
  if (given.walk !== undefined && given.walk !== null) {
    if (!isRecord(given.walk)) fail(`${name}'s walk must be { "to": [x, y], "seconds": n }.`);
    const { to, seconds } = given.walk as Record<string, unknown>;
    if (typeof seconds !== "number" || !(seconds >= 2 && seconds <= 600)) fail(`${name}'s walk's seconds must be from 2 to 600.`);
    walk = { to: point(to, "walk's to"), seconds: seconds as number };
  }
  if (given.key !== undefined && given.key !== null && !parseColor(given.key)) fail(`${name}'s key is not a color.`);
  if (given.pixelated !== undefined && typeof given.pixelated !== "boolean") fail(`${name}'s pixelated must be true or false.`);
  return {
    src: src as string,
    frames: Math.round(between("frames", 1, 32, 1)),
    fps: between("fps", 1, 24, 8),
    at: point(given.at, "at"),
    size: between("size", 0.02, 0.6, 0.15),
    motion: motion as SpriteMotion,
    walk,
    key: (given.key as string | undefined) ?? null,
    pixelated: given.pixelated === true,
  };
}

/** A whole background: what its kind needs is there. */
function complete(fields: Partial<SkinBackground>): SkinBackground {
  const result: SkinBackground = { kind: "color", color: null, src: null, source: null, effect: null, veil: null, frameRate: 30, sprites: [], halftone: null, fade: null, emblem: null, ...fields };
  if (result.kind === "color" && !result.color) fail("A color background needs its color.");
  if ((result.kind === "image" || result.kind === "video") && !result.src) fail(`An ${result.kind} background needs its src.`);
  if (result.kind === "video" && agentPicturePattern.test(result.src!)) fail("A video background's src must be an https URL or a video under assets/.");
  if (result.kind === "shader" && !result.source) fail("A shader background needs its source.");
  return result;
}

const background = (value: unknown) => complete(backgroundFields(value));

function variant(value: unknown, index: number): SkinVariant {
  if (!isRecord(value)) fail(`Variant ${index + 1} must be an object.`);
  const given = value as Record<string, unknown>;
  if (!isRecord(given.when)) fail(`Variant ${index + 1} needs a when.`);
  const when: Partial<SkinMoment> = {};
  for (const [key, wanted] of Object.entries(given.when as Record<string, unknown>)) {
    const values = moments[key as keyof SkinMoment] as readonly string[] | undefined;
    if (!values) fail(`Variant ${index + 1}'s when names ${key}: it takes ${Object.keys(moments).join(", ")}.`);
    if (!values!.includes(wanted as string)) fail(`Variant ${index + 1}'s ${key} must be ${values!.join(", ")}.`);
    (when as Record<string, string>)[key] = wanted as string;
  }
  return {
    when,
    palette: palettes(given.palette, `variants[${index}].palette`),
    background: given.background === undefined || given.background === null ? null : backgroundFields(given.background),
  };
}

// A variant's colors over a palette's: none given keeps it, `null` takes the appearance away.
const merged = (palette: Palette | null, over: Palette | null | undefined) =>
  over === undefined ? palette : over === null ? null : { ...palette, ...over };

/** What `skin` shows at `moment`: its palettes and background with the variants that match laid over them, in order. */
export function skinAt(skin: TalariSkin, moment: SkinMoment): { palette: SkinPalettes; background: SkinBackground | null } {
  let palette = skin.palette;
  let fields: Partial<SkinBackground> | null = skin.background;
  for (const variant of skin.variants) {
    const matches = (Object.keys(variant.when) as (keyof SkinMoment)[]).every((key) => variant.when[key] === moment[key]);
    if (!matches) continue;
    palette = { light: merged(palette.light, variant.palette.light), dark: merged(palette.dark, variant.palette.dark) };
    if (variant.background) fields = { ...fields, ...variant.background };
  }
  let background: SkinBackground | null = null;
  try {
    background = fields ? complete(fields) : null;
  } catch {
    // A variant that leaves its background short keeps the skin's own.
    background = skin.background;
  }
  return { palette, background };
}

/** The phase of the day at local hour `hour` (0 to 24, fractional). */
export function dayPhase(hour: number): DayPhase {
  return hour < 6 || hour >= 21 ? "night" : hour < 10 ? "morning" : hour < 18 ? "day" : "evening";
}

/**
 * Where `date` is in the year, 0 to 4: spring from 0 (the March equinox in the north, September's in the south), then
 * summer, autumn and winter, each a quarter.
 */
export function seasonPhase(date: Date, southern: boolean): number {
  const start = Date.UTC(date.getFullYear(), 0, 1);
  const dayOfYear = (Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - start) / 86_400_000;
  const north = ((((dayOfYear - 79) / 365.25) * 4) % 4 + 4) % 4;
  return southern ? (north + 2) % 4 : north;
}

export const seasonOf = (phase: number): Season => moments.season[Math.floor(phase) % 4];

// Regions wholly or mostly south of the equator, whose seasons run the other way.
const southernRegions = new Set(["AR", "AU", "BO", "BR", "BW", "CL", "FJ", "LS", "MG", "MU", "MZ", "NA", "NZ", "PE", "PY", "SZ", "UY", "ZA", "ZM", "ZW"]);

/** Whether a region (`FR`, `AU`) has its summer in January. */
export const southernRegion = (region: string | null | undefined) => !!region && southernRegions.has(region.toUpperCase());

/** A shader a skin carries, and where: `its background's effect`, `variant 2's source`, as a refusal names it. */
export interface SkinShader {
  where: string;
  source: string;
}

/** Every distinct shader of a skin, its background's then each variant's, each named where it first shows. */
export function skinShaders(skin: TalariSkin): SkinShader[] {
  const found = new Map<string, string>();
  const add = (background: Partial<SkinBackground> | null, owner: string) => {
    for (const field of ["source", "effect"] as const) {
      const wgsl = background?.[field];
      if (wgsl && !found.has(wgsl)) found.set(wgsl, `${owner} ${field}`);
    }
  };
  add(skin.background, "its background's");
  skin.variants.forEach((variant, index) => add(variant.background, `variant ${index + 1}'s`));
  return [...found].map(([source, where]) => ({ where, source }));
}

/** The members of a shader's `struct Uniforms`, so only those are given to it. */
export function declaredUniforms(source: string): Set<string> {
  const body = /struct\s+Uniforms\s*\{([^}]*)\}/.exec(source)?.[1] ?? "";
  return new Set([...body.matchAll(/(\w+)\s*:/g)].map((match) => match[1]));
}
