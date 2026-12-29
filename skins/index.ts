// The skins Talari ships, as talari-skin/1 data read like any other skin (gateway/skin-format.ts), with their pictures.
import { atelier } from "./atelier";
import { cabane } from "./cabane";
import { drift } from "./drift";
import { rivage } from "./rivage";
import type { ShippedSkin } from "./shipped";

export type { ShippedSkin } from "./shipped";

export const shippedSkins: readonly ShippedSkin[] = [rivage, cabane, atelier, drift];
