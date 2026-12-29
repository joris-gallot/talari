// The gateway's Hermes profiles: their roster, pictures and colors, and the changes the Agents settings make to them.
import { batch, Picker, signal } from "nsh";
import { codeOf, messageOf, refusalText } from "../gateway/errors";
import { hex, parseOklch } from "../gateway/color";
import { coloredMeta, defaultProfileOf, nearestTone, pickedColor, profileLabel, profileRows, profileTitle, titledMeta } from "../gateway/profiles";
import type { ProfileConfigured, ProfileDescription, ProfileRow } from "../gateway/protocol";
import { gateway, gatewayApi, offlineLine, onGatewayForgotten, onGatewayReady } from "./connection";
import { keyed } from "./keyed";
import { objectUrlOf } from "./media";
import { emitter } from "./emitter";
import base from "../theme.json";

/** The colors a profile without a picture can take (`profile-1` to `profile-6` in the theme), as light shows them. */
const tones = [1, 2, 3, 4, 5, 6].map((n) => parseOklch(base.cssVars.light[`profile-${n}` as keyof typeof base.cssVars.light])!);

/** How many colors a profile can take. */
const profileToneCount = tones.length;

const roster = signal<ProfileRow[]>([]);
const avatars = keyed<string>();
const askedAvatars = new Set<string>();
const profilesLoaded = emitter<[rows: readonly ProfileRow[]]>();
const agentDeleted = emitter<[name: string]>();
let revision = 0;

/** The gateway's profiles, in its order (tracked where it is read). */
export const profileList = () => roster();

/** Whether the window works across several profiles: the gateway has more than one (tracked where it is read). */
export const profilesShown = () => roster().length > 1;

/** A profile of the roster by name, `null` when the gateway does not list it (tracked where it is read). */
export const profileRow = (name: string | null) => (name ? (roster().find((row) => row.name === name) ?? null) : null);

/**
 * Whom a conversation of `profile` talks to, as the thread names it: its agent, when the gateway has several or the
 * Hermes app named it, else Hermes (an untitled lone default reads as the machine's name) (tracked where it is read).
 */
export function agentName(profile: string | null): string {
  const row = profileRow(profile);
  return row && (profilesShown() || profileTitle(row)) ? profileLabel(row) : "Hermes";
}

/** An agent's name as Agent Settings shows it: its label, else its id (tracked where it is read). */
export function agentLabel(name: string): string {
  const row = profileRow(name);
  return row ? profileLabel(row) : name;
}

/** The profile a new conversation starts on when nothing else says (tracked where it is read). */
export const defaultProfile = () => defaultProfileOf(roster(), gateway()?.profile ?? null);

/** A profile's picture as an `Image` source, `null` while it has none or it has not arrived (tracked where it is read). */
export const profileAvatar = (name: string) => avatars.get(name);

/** A profile's color, 1 to `profileToneCount`: the one picked for it, else its place's in the gateway's order (tracked where it is read). */
export function profileTone(name: string): number {
  return pickedTone(name) ?? orderTone(name);
}

/** The color picked for a profile, the nearest of the theme's, `null` while it takes its place's (tracked where it is read). */
export function pickedTone(name: string): number | null {
  const row = profileRow(name);
  const color = row ? pickedColor(row) : null;
  return color ? nearestTone(color, tones) : null;
}

/** The color a profile's place in the gateway's order gives it (tracked where it is read). */
export function orderTone(name: string): number {
  const index = roster().findIndex((row) => row.name === name);
  return (Math.max(index, 0) % profileToneCount) + 1;
}

/** Hears each agent deleted: the stores let go of what they hold of it, so one created later under its name starts afresh. */
export const onAgentDeleted = agentDeleted.on;

/** Hears each roster the gateway answers with. */
export const onProfilesLoaded = profilesLoaded.on;

/** Lists the profiles again; a gateway that does not list them keeps the window on its own. */
export async function loadProfiles() {
  const client = gateway();
  if (!client) return;
  const mine = ++revision;
  try {
    const rows = profileRows(await client.request("profiles.list", { include_sessions: false }));
    if (mine !== revision) return;
    roster.set(rows);
    profilesLoaded.emit(rows);
    for (const row of rows) if (row.has_avatar && !askedAvatars.has(row.name)) void loadAvatar(row.name);
  } catch {
    // Kept as it was: the next connection asks again.
  }
}

/** How a change to an agent ended: written, refused with what to show, or a model to confirm first. */
export type AgentChange = { kind: "saved" } | { kind: "failed"; message: string } | { kind: "confirm"; message: string };

const notSaved = "The gateway did not save it.";

/** Why a change did not land: its refusal, else the plain failure (a change left to confirm, where nothing asks). */
export const changeError = (change: Exclude<AgentChange, { kind: "saved" }>) => (change.kind === "failed" ? change.message : notSaved);

/** Gives an agent the name the Hermes app shows (empty: its display name comes back). */
export function renameAgent(name: string, title: string): Promise<AgentChange> {
  return writeLook(name, (row) => titledMeta(row, title));
}

/** Gives an agent's avatar one of the theme's colors (1 to `profileToneCount`), where the Hermes app keeps it; `null` gives it its place's again. */
export function setAgentTone(name: string, tone: number | null): Promise<AgentChange> {
  return writeLook(name, (row) => coloredMeta(row, tone === null ? null : hex(tones[tone - 1])));
}

// Writes the agent's `hermes-bots` entry, the one the Hermes app keeps its look in, unless it changed since it was read.
async function writeLook(name: string, entry: (row: ProfileRow) => Record<string, unknown>): Promise<AgentChange> {
  const row = profileRow(name);
  if (!row) return { kind: "failed", message: "This agent is no longer on the gateway." };
  return configure(name, {
    ui_meta: { "hermes-bots": entry(row) },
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
  if (!client) return { kind: "failed", message: offlineLine };
  try {
    await client.request("profiles.create", { name: id, ...(description.trim() ? { description: description.trim() } : {}) }, createTimeoutMs);
  } catch (error) {
    // A failure that is not a refusal (5062) may come after the profile was made.
    await loadProfiles();
    if (!profileRow(id) || (codeOf(error) !== null && codeOf(error) !== 5062)) {
      return { kind: "failed", message: refusalText(error, "The gateway did not make this agent.") };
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
    if (codeOf(error) !== 404) {
      // Hermes says "profile"; the user reads "agent".
      const message = /default profile/i.test(messageOf(error, "")) ? "The default agent cannot be deleted." : refusalText(error, "The gateway did not delete this agent.");
      return { kind: "failed", message };
    }
  }
  agentDeleted.emit(name);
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
  if (!client) throw new Error(offlineLine);
  return client.request("profiles.describe", { name });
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
    return { kind: "failed", message: avatarRefusal[String(codeOf(error) ?? "")] ?? "The gateway did not take this picture." };
  }
  replaceAvatar(name, dataUrl ? objectUrlOf(dataUrl) : null);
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

const offline: AgentChange = { kind: "failed", message: offlineLine };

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
    const result = await client.request("profiles.configure", { name, ...change });
    if (result.confirm_required) return { kind: "confirm", message: result.confirm_message ?? "" };
    if (result.applied.ui_meta_conflicts) {
      await loadProfiles();
      return { kind: "failed", message: "It changed elsewhere meanwhile: try again." };
    }
    if (!result.applied[section]) return { kind: "failed", message: notSaved };
  } catch (error) {
    return { kind: "failed", message: refusalText(error, notSaved) };
  }
  await loadProfiles();
  return { kind: "saved" };
}

async function loadAvatar(name: string) {
  const client = gateway();
  if (!client) return;
  askedAvatars.add(name);
  const latest = avatars.read(name);
  try {
    const asset = await client.request("profiles.get_asset", { name, asset: "avatar" });
    if (latest() && asset?.found && typeof asset.data === "string" && asset.data.startsWith("data:image/")) {
      replaceAvatar(name, objectUrlOf(asset.data));
    }
  } catch {
    // The initial stays.
  }
}

onGatewayReady(() => void loadProfiles());
// A deleted agent's picture goes: an agent created later under its name starts without it.
agentDeleted.on((name) => {
  askedAvatars.delete(name);
  replaceAvatar(name, null);
});

// Shows an agent's new picture (`null`: none), letting go of the one before; one still being read lands nowhere.
function replaceAvatar(name: string, url: string | null) {
  const previous = avatars.get(name);
  avatars.remove(name);
  if (url) avatars.put(name, url);
  if (previous) URL.revokeObjectURL(previous);
}

onGatewayForgotten(() => {
  revision++;
  askedAvatars.clear();
  for (const url of Object.values(avatars.all())) URL.revokeObjectURL(url);
  batch(() => {
    roster.set([]);
    avatars.clear();
  });
});
