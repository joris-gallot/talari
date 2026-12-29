import type { ImageAsset } from "nsh";

/** A skin Talari ships: its talari-skin/1 data, and where the app bundles each `assets/` file it names. */
export interface ShippedSkin {
  skin: unknown;
  files: Readonly<Record<string, string>>;
}

/** A shipped skin from its data and its pictures, imported beside it and named as its `assets/` srcs name them. */
export function shipped(skin: unknown, pictures: Readonly<Record<string, ImageAsset>> = {}): ShippedSkin {
  return { skin, files: Object.fromEntries(Object.entries(pictures).map(([name, picture]) => [`assets/${name}`, picture.url])) };
}
