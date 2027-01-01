// The skins people share on talari.dev (its Skins page, from skins/gallery), as its index lists them for More Skins.
import { finite, isRecord, nonEmpty, records } from "./decode";

/** The index talari.dev publishes at each deploy (website/src/pages/skins/index.json.ts). */
export const galleryIndex = "https://talari.dev/skins/index.json";
export const galleryFormat = "talari-gallery/1";

/** A skin of the gallery: its file's https link, its weight, and the window under it in each appearance. */
export interface GallerySkin {
  id: string;
  name: string;
  author: string | null;
  description: string | null;
  link: string;
  size: number | null;
  preview: { light: string; dark: string } | null;
}

export interface Gallery {
  /** The Skins page, where sharing one is explained. */
  page: string;
  skins: GallerySkin[];
}

const https = (value: unknown): string | null => {
  const text = nonEmpty(value);
  return text?.startsWith("https://") ? text : null;
};

/** The index read, each skin without an id, a name or an https link left out; `null` when it is not one. */
export function readGallery(value: unknown): Gallery | null {
  if (!isRecord(value) || value.format !== galleryFormat) return null;
  const skins: GallerySkin[] = [];
  for (const entry of records(value.skins)) {
    const id = nonEmpty(entry.id);
    const name = nonEmpty(entry.name);
    const link = https(entry.link);
    if (!id || !name || !link || skins.some((skin) => skin.id === id)) continue;
    const preview = isRecord(entry.preview) ? entry.preview : {};
    const light = https(preview.light);
    const dark = https(preview.dark);
    skins.push({
      id,
      name,
      author: nonEmpty(entry.author),
      description: nonEmpty(entry.description),
      link,
      size: finite(entry.size),
      preview: light || dark ? { light: (light ?? dark)!, dark: (dark ?? light)! } : null,
    });
  }
  return { page: https(value.page) ?? "https://talari.dev/skins", skins };
}

/** A file's weight as a person reads it: `838 KB`, `1.2 MB`. */
export function weight(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
