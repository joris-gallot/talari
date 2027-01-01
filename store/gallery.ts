// More Skins (Settings, Appearance): the skins people share on talari.dev, read from its index as the list opens, and
// each added from its link as a skin the user adds, then picked.
import { signal } from "nsh";
import { type Gallery, galleryIndex, type GallerySkin, readGallery } from "../gateway/gallery";
import { currentPreferences, setPreference } from "./settings";
import { addSkinFromLink, isAddedSkin } from "./skins";

type Reading = { state: "loading" } | { state: "failed" } | { state: "ready"; gallery: Gallery };

const reading = signal<Reading | null>(null);
// The skins on their way, and why one was refused, by id.
const adding = signal<ReadonlySet<string>>(new Set());
const refusals = signal<ReadonlyMap<string, string>>(new Map());
let reads = 0;

/** Where the list stands, `null` before it is first read (tracked where it is read). */
export const galleryState = () => reading()?.state ?? null;

/** The gallery's skins once read (tracked where it is read). */
export const gallerySkins = (): readonly GallerySkin[] => {
  const read = reading();
  return read?.state === "ready" ? read.gallery.skins : [];
};

/** The Skins page, where sharing a skin is explained. */
export const galleryPage = () => {
  const read = reading();
  return read?.state === "ready" ? read.gallery.page : "https://talari.dev/skins";
};

/** Reads the gallery's index again, what it answered before shown until it answers. */
export async function loadGallery() {
  const read = ++reads;
  if (reading()?.state !== "ready") reading.set({ state: "loading" });
  refusals.set(new Map());
  let gallery: Gallery | null = null;
  try {
    const response = await fetch(galleryIndex, { signal: AbortSignal.timeout(15_000) });
    gallery = response.ok ? readGallery(await response.json()) : null;
  } catch {
    gallery = null;
  }
  if (read !== reads) return;
  if (gallery) reading.set({ state: "ready", gallery });
  else if (reading()?.state !== "ready") reading.set({ state: "failed" });
}

/** What a gallery skin's button does: add it, pick it once added, or nothing while it shows (tracked where it is read). */
export function galleryAction(id: string): "add" | "adding" | "pick" | "picked" {
  if (adding().has(id)) return "adding";
  if (!isAddedSkin(id)) return "add";
  return currentPreferences().theme === `skin:${id}` ? "picked" : "pick";
}

/** Why adding this skin was refused, `null` without a refusal (tracked where it is read). */
export const galleryRefusal = (id: string) => refusals().get(id) ?? null;

/** Downloads a gallery skin, keeps it as a skin the user added, and picks it. */
export async function addGallerySkin(skin: GallerySkin) {
  if (adding().has(skin.id)) return;
  adding.update((ids) => new Set([...ids, skin.id]));
  setRefusal(skin.id, null);
  try {
    setRefusal(skin.id, await addSkinFromLink(skin.link));
  } finally {
    adding.update((ids) => new Set([...ids].filter((id) => id !== skin.id)));
  }
}

/** Picks a gallery skin already added. */
export function pickGallerySkin(id: string) {
  if (isAddedSkin(id)) setPreference("theme", `skin:${id}`);
}

function setRefusal(id: string, refusal: string | null) {
  refusals.update((all) => {
    const next = new Map(all);
    if (refusal) next.set(id, refusal);
    else next.delete(id);
    return next;
  });
}
