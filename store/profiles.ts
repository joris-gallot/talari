// The gateway's Hermes profiles: their roster, pictures and colors, for the sidebar, the composer and the menu bar.
import { signal } from "nsh";
import { defaultProfileOf, profileRows } from "../gateway/profiles";
import type { ProfileAsset, ProfileRow } from "../gateway/protocol";
import { gateway, onGatewayReady } from "./connection";
import { objectUrlOf } from "./media";

/** How many colors a profile without a picture can take (`profile-1` to `profile-6` in the theme). */
export const profileToneCount = 6;

const roster = signal<ProfileRow[]>([]);
const avatars = signal<Record<string, string>>({});
const askedAvatars = new Set<string>();
const loadedListeners = new Set<(rows: readonly ProfileRow[]) => void>();
let revision = 0;

/** The gateway's profiles, in its order (tracked where it is read). */
export const profileList = () => roster();

/** Whether the window works across several profiles: the gateway has more than one (tracked where it is read). */
export const profilesShown = () => roster().length > 1;

/** A profile of the roster by name, `null` when the gateway does not list it (tracked where it is read). */
export const profileRow = (name: string | null) => (name ? (roster().find((row) => row.name === name) ?? null) : null);

/** The profile a new conversation starts on when nothing else says (tracked where it is read). */
export const defaultProfile = () => defaultProfileOf(roster(), gateway()?.profile ?? null);

/** A profile's picture as an `Image` source, `null` while it has none or it has not arrived (tracked where it is read). */
export const profileAvatar = (name: string) => avatars()[name] ?? null;

/** A profile's color, 1 to `profileToneCount`, by its place in the gateway's order (tracked where it is read). */
export function profileTone(name: string): number {
  const index = roster().findIndex((row) => row.name === name);
  return (Math.max(index, 0) % profileToneCount) + 1;
}

/** Hears each roster the gateway answers with. */
export function onProfilesLoaded(listener: (rows: readonly ProfileRow[]) => void): () => void {
  loadedListeners.add(listener);
  return () => loadedListeners.delete(listener);
}

/** Lists the profiles again; a gateway that does not list them keeps the window on its own. */
export async function loadProfiles() {
  const client = gateway();
  if (!client) return;
  const mine = ++revision;
  try {
    const rows = profileRows(await client.request("profiles.list", { include_sessions: false }));
    if (mine !== revision) return;
    roster.set(rows);
    for (const listener of loadedListeners) listener(rows);
    for (const row of rows) if (row.has_avatar && !askedAvatars.has(row.name)) void loadAvatar(row.name);
  } catch {
    // Kept as it was: the next connection asks again.
  }
}

async function loadAvatar(name: string) {
  const client = gateway();
  if (!client) return;
  askedAvatars.add(name);
  try {
    const asset = await client.request<ProfileAsset>("profiles.get_asset", { name, asset: "avatar" });
    if (asset?.found && typeof asset.data === "string" && asset.data.startsWith("data:image/")) {
      const url = objectUrlOf(asset.data);
      avatars.update((all) => ({ ...all, [name]: url }));
    }
  } catch {
    // The initial stays.
  }
}

onGatewayReady(() => void loadProfiles());
