// A `.talari-skin` file (DESIGN.md, Settings, Appearance): one JSON, gzipped, the skin's fields with its pictures and
// videos beside them in `assets`, each in base64 under its `assets/<name>` path. A plain JSON skin reads too.
import { gunzipSync } from "zlib";
import { assetPattern, maxSkinBytes, parseSkin, skinFormat, type TalariSkin } from "./skin-format";

/** The most a skin's file may weigh, and its pictures and videos once decoded. */
export const maxPackageBytes = 20 * 1024 * 1024;
// Base64 weighs a third more than what it holds.
const maxUnpackedBytes = Math.ceil(maxPackageBytes * 1.4) + maxSkinBytes;
const maxAssets = 32;

/** A file the skin carries, at its `assets/<name>` path. */
export interface SkinAsset {
  path: string;
  bytes: Uint8Array;
}

/** A skin's file read: the skin, its JSON to keep (without its assets) and the assets it shows; or why it is not one. */
export type PackageReading = { skin: TalariSkin; json: string; assets: SkinAsset[] } | { error: string };

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const base64 = /^[A-Za-z0-9+/]*={0,2}$/;

/** A skin from a file's bytes: gzipped or plain JSON, every field and asset checked. */
export function readSkinPackage(bytes: Uint8Array): PackageReading {
  if (bytes.length > maxPackageBytes) return { error: "This skin is over 20 MB." };
  let text: string;
  try {
    const gzipped = bytes[0] === 0x1f && bytes[1] === 0x8b;
    text = new TextDecoder("utf-8", { fatal: true }).decode(gzipped ? gunzipSync(bytes, { maxOutputLength: maxUnpackedBytes }) : bytes);
  } catch {
    return { error: "This file is not a Talari skin, or it is damaged." };
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { error: "This skin is not valid JSON." };
  }
  if (!isObject(value)) return { error: `This is not a Talari skin (${skinFormat}).` };
  const { assets: given, ...fields } = value;
  const json = JSON.stringify(fields, null, 2);
  if (new TextEncoder().encode(json).length > maxSkinBytes) return { error: "This skin is over 256 KB without its pictures and videos." };
  const reading = parseSkin(fields);
  if ("error" in reading) return reading;

  const carried = new Map<string, Uint8Array>();
  if (given !== undefined) {
    if (!isObject(given)) return { error: "Its assets must be files by their assets/ path." };
    const entries = Object.entries(given);
    if (entries.length > maxAssets) return { error: `It carries more than ${maxAssets} files.` };
    let total = 0;
    for (const [path, data] of entries) {
      if (!assetPattern.test(path)) return { error: `${path} is not a picture or video under assets/.` };
      if (typeof data !== "string" || !base64.test(data)) return { error: `${path} is not in base64.` };
      const decoded = new Uint8Array(Buffer.from(data, "base64"));
      total += decoded.length;
      if (total > maxPackageBytes) return { error: "Its pictures and videos are over 20 MB." };
      carried.set(path, decoded);
    }
  }
  const shown = shownAssets(reading.skin);
  const missing = shown.find((path) => !carried.has(path));
  if (missing) return { error: `It shows ${missing}, which it does not carry.` };
  // What it carries but never shows is not kept.
  return { skin: reading.skin, json, assets: shown.map((path) => ({ path, bytes: carried.get(path)! })) };
}

/** The `assets/` files a skin's background and variants show, each once. */
export function shownAssets(skin: TalariSkin): string[] {
  const sources = [skin.background?.src, ...skin.variants.map((variant) => variant.background?.src)];
  return [...new Set(sources.filter((src): src is string => !!src && src.startsWith("assets/")))];
}
