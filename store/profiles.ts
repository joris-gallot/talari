// The gateway's Hermes profiles: their roster, pictures and colors, and the changes the Agents settings make to them.
import { batch, Picker, signal } from "nsh";
import { RpcError } from "../gateway/client";
import { RestError } from "../gateway/sessions-api";
import { defaultProfileOf, profileRows, titledMeta } from "../gateway/profiles";
import type { ProfileAsset, ProfileConfigured, ProfileCreated, ProfileDescription, ProfileRow } from "../gateway/protocol";
import { gateway, gatewayApi, onGatewayForgotten, onGatewayReady } from "./connection";
import { objectUrlOf } from "./media";

/** How many colors a profile without a picture can take (`profile-1` to `profile-6` in the theme). */
export const profileToneCount = 6;

const roster = signal<ProfileRow[]>([]);
const avatars = signal<Record<string, string>>({});
const askedAvatars = new Set<string>();
// Bumped when the gateway is forgotten: a picture asked of the previous one does not land.
let gatewayEpoch = 0;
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

/** How a change to an agent ended: written, refused with what to show, or a model to confirm first. */
export type AgentChange = { kind: "saved" } | { kind: "failed"; message: string } | { kind: "confirm"; message: string };

/** Gives an agent the name the Hermes app shows (empty: its display name comes back). */
export async function renameAgent(name: string, title: string): Promise<AgentChange> {
  const row = profileRow(name);
  if (!row) return { kind: "failed", message: "This agent is no longer on the gateway." };
  return configure(name, {
    ui_meta: { "hermes-bots": titledMeta(row, title) },
    ui_meta_expected_revisions: { "hermes-bots": row.ui_meta_revisions?.["hermes-bots"] ?? 0 },
  }, "ui_meta");
}

/** How making an agent ended: made, under its id, or refused with what to show. */
export type AgentCreation = { kind: "created"; name: string } | { kind: "failed"; message: string };

// Hermes copies its bundled skills into a new profile, which can take minutes (CREATE_RPC_TIMEOUT).
const createTimeoutMs = 300_000;

/** Makes an agent under `id`, then gives it `title` (the name the Hermes app shows) when that is not its id. */
export async function createAgent(id: string, title: string, description: string): Promise<AgentCreation> {
  const client = gateway();
  if (!client) return { kind: "failed", message: offlineMessage };
  try {
    await client.request<ProfileCreated>("profiles.create", { name: id, ...(description.trim() ? { description: description.trim() } : {}) }, createTimeoutMs);
  } catch (error) {
    // A failure that is not a refusal (5062) may come after the profile was made.
    await loadProfiles();
    if (!profileRow(id) || (error instanceof RpcError && error.code !== 5062)) {
      return { kind: "failed", message: error instanceof Error && error.message ? error.message : "The gateway did not make this agent." };
    }
  }
  await loadProfiles();
  if (title.trim() && title.trim() !== id) await renameAgent(id, title.trim());
  return { kind: "created", name: id };
}

/** Deletes an agent and all it holds; one the gateway no longer has counts as deleted. */
export async function deleteAgent(name: string): Promise<AgentChange> {
  const api = gatewayApi();
  if (!api) return offline;
  try {
    await api.removeProfile(name);
  } catch (error) {
    if (!(error instanceof RestError && error.status === 404)) {
      return { kind: "failed", message: error instanceof RestError && error.detail ? error.detail : "The gateway did not delete this agent." };
    }
  }
  await loadProfiles();
  return { kind: "saved" };
}

/** Sets what an agent is for, in a line. */
export function describeAgent(name: string, description: string): Promise<AgentChange> {
  return configure(name, { description: description.trim() }, "description");
}

/** What the gateway has of an agent now (its personality, tools, MCP servers, skills); rejects when it cannot read it. */
export async function readAgent(name: string): Promise<ProfileDescription> {
  const client = gateway();
  if (!client) throw new Error("Not connected to the gateway.");
  return client.request<ProfileDescription>("profiles.describe", { name });
}

/** An agent's SOUL.md as the gateway has it now; rejects when it cannot read it. */
export async function readSoul(name: string): Promise<string> {
  const description = await readAgent(name);
  return typeof description.soul === "string" ? description.soul : "";
}

/** Gives an agent these toolsets, its own selection; none gives it Hermes' defaults back. */
export function setAgentToolsets(name: string, enabled: readonly string[]): Promise<AgentChange> {
  return configure(name, { enabled_toolsets: enabled }, "toolsets");
}

/** Turns these installed skills off for the agent, and the others on. */
export function setAgentDisabledSkills(name: string, disabled: readonly string[]): Promise<AgentChange> {
  return configure(name, { disabled_skills: disabled }, "skills");
}

/** Turns on these MCP servers of the agent's config, and the others off. */
export function setAgentMcpServers(name: string, enabled: readonly string[]): Promise<AgentChange> {
  return configure(name, { enabled_mcp_servers: enabled }, "mcp_servers");
}

/** Writes an agent's SOUL.md, whole. */
export function writeSoul(name: string, soul: string): Promise<AgentChange> {
  return configure(name, { soul }, "soul");
}

/** Sets the model an agent's new conversations start on; a guarded one asks to be confirmed, then goes with `confirmed`. */
export function setAgentModel(name: string, model: string, provider: string, confirmed = false): Promise<AgentChange> {
  return configure(name, { model, provider, ...(confirmed ? { confirm_expensive_model: true } : {}) }, "model");
}

/** Gives an agent a picture (a PNG, JPEG or WebP `data:` URL), or takes it away (`null`). */
export async function setAgentAvatar(name: string, dataUrl: string | null): Promise<AgentChange> {
  const client = gateway();
  if (!client) return offline;
  try {
    await client.request("profiles.set_asset", dataUrl ? { name, asset: "avatar", data: dataUrl } : { name, asset: "avatar", clear: true }, 60_000);
  } catch (error) {
    return { kind: "failed", message: avatarRefusal[error instanceof RpcError ? String(error.code) : ""] ?? "The gateway did not take this picture." };
  }
  const previous = avatars()[name];
  avatars.update(({ [name]: _gone, ...rest }) => (dataUrl ? { ...rest, [name]: objectUrlOf(dataUrl) } : rest));
  if (previous) URL.revokeObjectURL(previous);
  askedAvatars.add(name);
  await loadProfiles();
  return { kind: "saved" };
}

/** Asks the system's picker for an agent's picture and sends it, scaled down; `null` when the user cancels. */
export async function chooseAgentAvatar(name: string): Promise<AgentChange | null> {
  let picked: Awaited<ReturnType<typeof Picker.pickImages>>;
  try {
    picked = await Picker.pickImages({ maxDimension: avatarPixels, quality: 0.85 });
  } catch {
    return { kind: "failed", message: "The image picker did not open." };
  }
  const file = picked[0]?.file;
  if (!file) return null;
  if (!avatarTypes.has(file.type)) return { kind: "failed", message: avatarRefusal["4070"] };
  return setAgentAvatar(name, `data:${file.type};base64,${Buffer.from(await file.bytes()).toString("base64")}`);
}

// Twice the largest disc on a 2x display leaves room; the gateway takes up to 2 MB.
const avatarPixels = 512;
const avatarTypes = new Set(["image/png", "image/jpeg", "image/webp"]);

const offlineMessage = "Not connected to the gateway.";
const offline: AgentChange = { kind: "failed", message: offlineMessage };

// `profiles.set_asset`'s refusals (tui_gateway/methods_profiles.py).
const avatarRefusal: Record<string, string> = {
  "4069": "This picture is over 2 MB.",
  "4070": "Use a PNG, JPEG or WebP picture.",
};

type ConfiguredSection = Exclude<keyof ProfileConfigured["applied"], "ui_meta_conflicts">;

async function configure(name: string, change: Record<string, unknown>, section: ConfiguredSection): Promise<AgentChange> {
  const client = gateway();
  if (!client) return offline;
  try {
    const result = await client.request<ProfileConfigured>("profiles.configure", { name, ...change });
    if (result.confirm_required) return { kind: "confirm", message: result.confirm_message ?? "" };
    if (result.applied.ui_meta_conflicts) {
      await loadProfiles();
      return { kind: "failed", message: "It changed elsewhere meanwhile: try again." };
    }
    if (!result.applied[section]) return { kind: "failed", message: "The gateway did not save it." };
  } catch (error) {
    return { kind: "failed", message: error instanceof Error && error.message ? error.message : "The gateway did not save it." };
  }
  await loadProfiles();
  return { kind: "saved" };
}

async function loadAvatar(name: string) {
  const client = gateway();
  if (!client) return;
  askedAvatars.add(name);
  const epoch = gatewayEpoch;
  try {
    const asset = await client.request<ProfileAsset>("profiles.get_asset", { name, asset: "avatar" });
    if (epoch !== gatewayEpoch) return;
    if (asset?.found && typeof asset.data === "string" && asset.data.startsWith("data:image/")) {
      const url = objectUrlOf(asset.data);
      avatars.update((all) => ({ ...all, [name]: url }));
    }
  } catch {
    // The initial stays.
  }
}

onGatewayReady(() => void loadProfiles());
/** Lets go of a deleted agent's picture: an agent created later under its name starts without it. */
export function forgetAvatar(name: string) {
  askedAvatars.delete(name);
  const url = avatars()[name];
  if (!url) return;
  avatars.update(({ [name]: _gone, ...rest }) => rest);
  URL.revokeObjectURL(url);
}

onGatewayForgotten(() => {
  revision++;
  gatewayEpoch++;
  askedAvatars.clear();
  for (const url of Object.values(avatars())) URL.revokeObjectURL(url);
  batch(() => {
    roster.set([]);
    avatars.set({});
  });
});
