// The skins Talari ships, as talari-skin/1 data read like any other skin (gateway/skin-format.ts), with their pictures.
import { ciel } from "./ciel";
import { plume } from "./plume";
import { rivage } from "./rivage";
import type { ShippedSkin } from "./shipped";

export type { ShippedSkin } from "./shipped";

export const shippedSkins: readonly ShippedSkin[] = [ciel, rivage, plume];
