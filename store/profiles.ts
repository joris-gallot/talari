// The gateway's Hermes profiles, for the sidebar's picker and the menu bar, and moving the window from one to another.
import { computed, signal } from "nsh";
import { currentProfileName, profileRows } from "../gateway/profiles";
import type { ProfileAsset, ProfileRow } from "../gateway/protocol";
import { currentSessionId, openConversation } from "./chat";
import { connectionProfile, gateway, onGatewayReady, switchProfile } from "./connection";
import { objectUrlOf } from "./media";

const roster = signal<ProfileRow[]>([]);
const avatars = signal<Record<string, string>>({});
const switching = signal(false);
// The conversation each profile showed last in this run, opened again when the window comes back to it.
const lastOpen = new Map<string, string | null>();
const askedAvatars = new Set<string>();
let reopen: string | null = null;
let revision = 0;

/** The gateway's profiles, in its order (tracked where it is read). */
export const profileList = () => roster();

/** Whether there is a profile to pick: the gateway has more than one (tracked where it is read). */
export const profilesShown = () => roster().length > 1;

/** The name of the profile the window is on (tracked where it is read). */
export const currentProfile = computed(() => currentProfileName(roster(), connectionProfile(), gateway()?.profile ?? null));

/** A profile's picture as an `Image` source, `null` while it has none or it has not arrived (tracked where it is read). */
export const profileAvatar = (name: string) => avatars()[name] ?? null;

/** Whether the window is moving to another profile, until its connection is ready (tracked where it is read). */
export const profileSwitching = () => switching();

/** Lists the profiles again; a gateway that does not list them keeps the picker hidden. */
export async function loadProfiles() {
  const client = gateway();
  if (!client) return;
  const mine = ++revision;
  try {
    const rows = profileRows(await client.request("profiles.list", { include_sessions: false }));
    if (mine !== revision) return;
    roster.set(rows);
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

/** Moves the window to a profile: its conversations, and the one it showed last in this run. */
export function pickProfile(name: string) {
  const from = currentProfile();
  if (name === from || !roster().some((row) => row.name === name)) return;
  if (from) lastOpen.set(from, currentSessionId());
  reopen = lastOpen.get(name) ?? null;
  switching.set(true);
  switchProfile(name);
}

onGatewayReady(() => {
  switching.set(false);
  void loadProfiles();
  const id = reopen;
  reopen = null;
  if (id) void openConversation(id);
});
