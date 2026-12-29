// A `.talari-skin` file (DESIGN.md, Settings, Appearance): one JSON, gzipped, the skin's fields with its pictures and
// videos beside them in `assets`, each in base64 under its `assets/<name>` path. A plain JSON skin reads too.
import { gunzipSync } from "zlib";
import { isRecord } from "./decode";
import { agentPicturePattern, assetPattern, maxSkinBytes, parseSkin, skinFormat, type TalariSkin } from "./skin-format";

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

const base64 = /^[A-Za-z0-9+/]*={0,2}$/;

/**
 * A skin from a file's bytes: gzipped or plain JSON, every field and asset checked. Only a reply's skin
 * (`agentPictures`) may show pictures on the agent's machine.
 */
export function readSkinPackage(bytes: Uint8Array, { agentPictures = false } = {}): PackageReading {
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
  if (!isRecord(value)) return { error: `This is not a Talari skin (${skinFormat}).` };
  const { assets: given, ...fields } = value;
  const json = JSON.stringify(fields, null, 2);
  if (new TextEncoder().encode(json).length > maxSkinBytes) return { error: "This skin is over 256 KB without its pictures and videos." };
  const reading = parseSkin(fields);
  if ("error" in reading) return reading;
  const elsewhere = agentPictures ? undefined : sourcesOf(reading.skin).find((src) => agentPicturePattern.test(src));
  if (elsewhere) return { error: `It shows ${elsewhere}, a picture on an agent's machine, which only a skin in a reply can show.` };

  const carried = new Map<string, Uint8Array>();
  if (given !== undefined) {
    if (!isRecord(given)) return { error: "Its assets must be files by their assets/ path." };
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

/** The pictures and videos a skin's background and variants show, each once. */
function sourcesOf(skin: TalariSkin): string[] {
  const sources = [skin.background?.src, ...skin.variants.map((variant) => variant.background?.src)];
  return [...new Set(sources.filter((src): src is string => !!src))];
}

/** The `assets/` files a skin shows. */
const shownAssets = (skin: TalariSkin) => sourcesOf(skin).filter((src) => src.startsWith("assets/"));

/** What a skin shows from elsewhere, to keep under `assets/`: its https links and the pictures on the agent's machine. */
export const fetchedSources = (skin: TalariSkin) => sourcesOf(skin).filter((src) => !src.startsWith("assets/"));

const extensions: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "video/mp4": "mp4",
  "video/x-m4v": "m4v",
  "video/quicktime": "mov",
};

/** Where the `index`th file fetched for a skin is kept, from its media type or else its src's extension; `null` for neither. */
export function fetchedAssetPath(index: number, type: string | null, src: string): string | null {
  const extension = extensions[(type ?? "").split(";")[0].trim().toLowerCase()] ?? /\.(jpe?g|png|webp|gif|mp4|m4v|mov)(?:[?#]|$)/i.exec(src)?.[1].toLowerCase();
  return extension ? `assets/file-${index + 1}.${extension}` : null;
}

/** The skin of `json` with the files fetched for some of its sources kept under `assets/`, each src moved to its file. */
export function withFetched(json: string, fetched: ReadonlyMap<string, SkinAsset>): PackageReading {
  const value = JSON.parse(json) as Record<string, unknown>;
  const moved = (background: unknown) => {
    if (!isRecord(background) || typeof background.src !== "string") return;
    const file = fetched.get(background.src);
    if (file) background.src = file.path;
  };
  moved(value.background);
  if (Array.isArray(value.variants)) for (const variant of value.variants) if (isRecord(variant)) moved(variant.background);
  const kept = JSON.stringify(value, null, 2);
  const reading = parseSkin(value);
  if ("error" in reading) return reading;
  const files = [...fetched.values()];
  return { skin: reading.skin, json: kept, assets: files.filter((file) => shownAssets(reading.skin).includes(file.path)) };
}
