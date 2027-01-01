// The gateway's Hermes profiles: their roster, pictures and colors, and the changes the Agents settings make to them.
import { batch, computed, Picker, signal, untracked } from "nsh";
import { type Agent, agentAt, gatewayOf, profileOf } from "../gateway/agent";
import { codeOf, messageOf, refusalText } from "../gateway/errors";
import { hex, parseOklch } from "../gateway/color";
import { coloredMeta, defaultProfileOf, nearestTone, pickedColor, profileLabel, profileRows, profileTitle, titledMeta } from "../gateway/profiles";
import type { ProfileConfigured, ProfileDescription, ProfileRow } from "../gateway/protocol";
import { agentApi, agentOn, clientAt, gatewayIds, gatewayLabel, offlineLine, onGatewayForgotten, onGatewayReady } from "./connection";
import { keyed, keyOfGateway } from "./keyed";
import { objectUrlOf } from "./media";
import { emitter } from "./emitter";
import base from "../theme.json";

/** The colors a profile without a picture can take (`profile-1` to `profile-6` in the theme), as light shows them. */
const tones = [1, 2, 3, 4, 5, 6].map((n) => parseOklch(base.cssVars.light[`profile-${n}` as keyof typeof base.cssVars.light])!);

/** How many colors a profile can take. */
const profileToneCount = tones.length;

/** A profile the gateway lists, with the agent it is. */
export type AgentRow = ProfileRow & { agent: Agent };

// Each gateway's roster, by its id.
const rosters = signal<Readonly<Record<string, readonly AgentRow[]>>>({});
const avatars = keyed<string>();
const askedAvatars = new Set<Agent>();
const profilesLoaded = emitter<[rows: readonly AgentRow[], gateway: string]>();
const agentDeleted = emitter<[agent: Agent]>();
const revisions = new Map<string, number>();
const none: readonly AgentRow[] = [];

const rosterOf = (gateway: string | null) => (gateway === null ? none : (rosters()[gateway] ?? none));

/** Every gateway's profiles, gateway after gateway in the order they were added, each in its order (tracked where it is read). */
export const profileList = computed((): readonly AgentRow[] => gatewayIds().flatMap((id) => rosterOf(id)));

/** Whether the window works across several profiles: the gateways have more than one (tracked where it is read). */
export const profilesShown = () => profileList().length > 1;

/** The profiles of the gateway `id`, in its order (tracked where it is read). */
export const gatewayProfiles = (id: string) => rosterOf(id);

/** An agent's row of its gateway's roster, `null` when the gateway does not list it (tracked where it is read). */
/** The agents of the gateway `id`, or the one its socket serves before its roster loads (untracked). */
export function gatewayAgents(id: string): Agent[] {
  const rows = untracked(() => rosterOf(id));
  return rows.length ? rows.map((row) => row.agent) : [agentOn(id, null)];
}

export const profileRow = (agent: Agent | null) => (agent ? (rosterOf(gatewayOf(agent)).find((row) => row.agent === agent) ?? null) : null);

// An agent's name on its gateway alone: its label when the gateway has several or the Hermes app named it, else Hermes
// (an untitled lone default reads as the machine's name).
const plainName = (row: AgentRow) => (rosterOf(gatewayOf(row.agent)).length > 1 || profileTitle(row) ? profileLabel(row) : "Hermes");

// The names agents of several gateways share: each of them is told apart by its gateway's name.
const sharedNames = computed(() => {
  const gateways = new Map<string, Set<string>>();
  for (const row of profileList()) {
    for (const name of new Set([plainName(row), profileLabel(row)])) {
      const of = gateways.get(name) ?? new Set<string>();
      of.add(gatewayOf(row.agent));
      gateways.set(name, of);
    }
  }
  return new Set([...gateways].filter(([, of]) => of.size > 1).map(([name]) => name));
});

const toldApart = (agent: Agent, name: string) => (sharedNames().has(name) ? `${name} · ${gatewayLabel(gatewayOf(agent))}` : name);

/** Whom a conversation of `agent` talks to, as the thread names it, with its gateway's name when another's has it too (tracked where it is read). */
export function agentName(agent: Agent | null): string {
  const row = profileRow(agent);
  return row ? toldApart(row.agent, plainName(row)) : "Hermes";
}

/**
 * An agent's name as Agent Settings shows it: its label, else its id, told apart as `agentName`, unless `bare` (under
 * its gateway's name) (tracked where it is read).
 */
export function agentLabel(agent: Agent, bare = false): string {
  const row = profileRow(agent);
  if (!row) return profileOf(agent);
  return bare ? profileLabel(row) : toldApart(agent, profileLabel(row));
}

/** The agent a new conversation starts on when nothing else says: the first gateway's default, or `gateway`'s (tracked where it is read). */
export function defaultProfile(gateway: string | null = null): Agent | null {
  for (const id of gateway ? [gateway] : gatewayIds()) {
    const profile = defaultProfileOf(rosterOf(id), clientAt(id)?.profile ?? null);
    if (profile) return agentAt(id, profile);
  }
  return null;
}

/** An agent's picture as an `Image` source, `null` while it has none or it has not arrived (tracked where it is read). */
export const profileAvatar = (agent: Agent) => avatars.get(agent);

/** A profile's color, 1 to `profileToneCount`: the one picked for it, else its place's in the gateway's order (tracked where it is read). */
export function profileTone(agent: Agent): number {
  return pickedTone(agent) ?? orderTone(agent);
}

/** The color picked for a profile, the nearest of the theme's, `null` while it takes its place's (tracked where it is read). */
export function pickedTone(agent: Agent): number | null {
  const row = profileRow(agent);
  const color = row ? pickedColor(row) : null;
  return color ? nearestTone(color, tones) : null;
}

/** The color a profile's place in the gateway's order gives it (tracked where it is read). */
export function orderTone(agent: Agent): number {
  const index = profileList().findIndex((row) => row.agent === agent);
  return (Math.max(index, 0) % profileToneCount) + 1;
}

/** Hears each agent deleted: the stores let go of what they hold of it, so one created later under its name starts afresh. */
export const onAgentDeleted = agentDeleted.on;

/** Hears each roster a gateway answers with, and which gateway. */
export const onProfilesLoaded = profilesLoaded.on;

/** Lists the profiles of the gateway `id` (of each, without) again; one that does not list them keeps the window on its own. */
export async function loadProfiles(id?: string) {
  if (id === undefined) return void (await Promise.all(gatewayIds().map((each) => loadProfiles(each))));
  const client = clientAt(id);
  if (!client) return;
  const mine = (revisions.get(id) ?? 0) + 1;
  revisions.set(id, mine);
  try {
    const rows = profileRows(await client.request("profiles.list", { include_sessions: false })).map((row) => ({ ...row, agent: agentAt(id, row.name) }));
    if (mine !== revisions.get(id)) return;
    rosters.set({ ...rosters(), [id]: rows });
    profilesLoaded.emit(rows, id);
    for (const row of rows) if (row.has_avatar && !askedAvatars.has(row.agent)) void loadAvatar(row.agent);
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
export function renameAgent(agent: Agent, title: string): Promise<AgentChange> {
  return writeLook(agent, (row) => titledMeta(row, title));
}

/** Gives an agent's avatar one of the theme's colors (1 to `profileToneCount`), where the Hermes app keeps it; `null` gives it its place's again. */
export function setAgentTone(agent: Agent, tone: number | null): Promise<AgentChange> {
  return writeLook(agent, (row) => coloredMeta(row, tone === null ? null : hex(tones[tone - 1])));
}

// Writes the agent's `hermes-bots` entry, the one the Hermes app keeps its look in, unless it changed since it was read.
async function writeLook(agent: Agent, entry: (row: ProfileRow) => Record<string, unknown>): Promise<AgentChange> {
  const row = profileRow(agent);
  if (!row) return { kind: "failed", message: "This agent is no longer on the gateway." };
  return configure(agent, {
    ui_meta: { "hermes-bots": entry(row) },
    ui_meta_expected_revisions: { "hermes-bots": row.ui_meta_revisions?.["hermes-bots"] ?? 0 },
  }, "ui_meta");
}

/** How making an agent ended: made, under its id, or refused with what to show. */
export type AgentCreation = { kind: "created"; agent: Agent } | { kind: "failed"; message: string };

// Hermes copies its bundled skills into a new profile, which can take minutes (CREATE_RPC_TIMEOUT).
const createTimeoutMs = 300_000;

/** Makes an agent under `id` on the gateway `here`, then gives it `title` (the name the Hermes app shows) when that is not its id. */
export async function createAgent(here: string, id: string, title: string, description: string): Promise<AgentCreation> {
  const client = clientAt(here);
  if (!client) return { kind: "failed", message: offlineLine };
  const agent = agentAt(here, id);
  try {
    await client.request("profiles.create", { name: id, ...(description.trim() ? { description: description.trim() } : {}) }, createTimeoutMs);
  } catch (error) {
    // A failure that is not a refusal (5062) may come after the profile was made.
    await loadProfiles(here);
    if (!profileRow(agent) || (codeOf(error) !== null && codeOf(error) !== 5062)) {
      return { kind: "failed", message: refusalText(error, "The gateway did not make this agent.") };
    }
  }
  await loadProfiles(here);
  if (title.trim() && title.trim() !== id) await renameAgent(agent, title.trim());
  return { kind: "created", agent };
}

/** Deletes an agent and all it holds; one the gateway no longer has counts as deleted. */
export async function deleteAgent(agent: Agent): Promise<AgentChange> {
  const api = agentApi(agent);
  if (!api) return offline;
  try {
    await api.removeProfile(profileOf(agent));
  } catch (error) {
    if (codeOf(error) !== 404) {
      // Hermes says "profile"; the user reads "agent".
      const message = /default profile/i.test(messageOf(error, "")) ? "The default agent cannot be deleted." : refusalText(error, "The gateway did not delete this agent.");
      return { kind: "failed", message };
    }
  }
  agentDeleted.emit(agent);
  await loadProfiles(gatewayOf(agent));
  return { kind: "saved" };
}

/** Sets what an agent is for, in a line. */
export function describeAgent(agent: Agent, description: string): Promise<AgentChange> {
  return configure(agent, { description: description.trim() }, "description");
}

/** What the gateway has of an agent now (its personality, tools, MCP servers, skills); rejects when it cannot read it. */
export async function readAgent(agent: Agent): Promise<ProfileDescription> {
  const client = clientOf(agent);
  if (!client) throw new Error(offlineLine);
  return client.request("profiles.describe", { name: profileOf(agent) });
}

/** An agent's SOUL.md as the gateway has it now; rejects when it cannot read it. */
export async function readSoul(agent: Agent): Promise<string> {
  const description = await readAgent(agent);
  return typeof description.soul === "string" ? description.soul : "";
}

/** Gives an agent these toolsets, its own selection; none gives it Hermes' defaults back. */
export function setAgentToolsets(agent: Agent, enabled: readonly string[]): Promise<AgentChange> {
  return configure(agent, { enabled_toolsets: enabled }, "toolsets");
}

/** Turns these installed skills off for the agent, and the others on. */
export function setAgentDisabledSkills(agent: Agent, disabled: readonly string[]): Promise<AgentChange> {
  return configure(agent, { disabled_skills: disabled }, "skills");
}

/** Turns on these MCP servers of the agent's config, and the others off. */
export function setAgentMcpServers(agent: Agent, enabled: readonly string[]): Promise<AgentChange> {
  return configure(agent, { enabled_mcp_servers: enabled }, "mcp_servers");
}

/** Writes an agent's SOUL.md, whole. */
export function writeSoul(agent: Agent, soul: string): Promise<AgentChange> {
  return configure(agent, { soul }, "soul");
}

/** Sets the model an agent's new conversations start on; a guarded one asks to be confirmed, then goes with `confirmed`. */
export function setAgentModel(agent: Agent, model: string, provider: string, confirmed = false): Promise<AgentChange> {
  return configure(agent, { model, provider, ...(confirmed ? { confirm_expensive_model: true } : {}) }, "model");
}

/** Gives an agent a picture (a PNG, JPEG or WebP `data:` URL), or takes it away (`null`). */
export async function setAgentAvatar(agent: Agent, dataUrl: string | null): Promise<AgentChange> {
  const client = clientOf(agent);
  if (!client) return offline;
  const name = profileOf(agent);
  try {
    await client.request("profiles.set_asset", dataUrl ? { name, asset: "avatar", data: dataUrl } : { name, asset: "avatar", clear: true }, 60_000);
  } catch (error) {
    return { kind: "failed", message: avatarRefusal[String(codeOf(error) ?? "")] ?? "The gateway did not take this picture." };
  }
  replaceAvatar(agent, dataUrl ? objectUrlOf(dataUrl) : null);
  askedAvatars.add(agent);
  await loadProfiles(gatewayOf(agent));
  return { kind: "saved" };
}

/** Asks the system's picker for an agent's picture and sends it, scaled down; `null` when the user cancels. */
export async function chooseAgentAvatar(agent: Agent): Promise<AgentChange | null> {
  let picked: Awaited<ReturnType<typeof Picker.pickImages>>;
  try {
    picked = await Picker.pickImages({ maxDimension: avatarPixels, quality: 0.85 });
  } catch {
    return { kind: "failed", message: "The image picker did not open." };
  }
  const file = picked[0]?.file;
  if (!file) return null;
  if (!avatarTypes.has(file.type)) return { kind: "failed", message: avatarRefusal["4070"] };
  return setAgentAvatar(agent, `data:${file.type};base64,${Buffer.from(await file.bytes()).toString("base64")}`);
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

async function configure(agent: Agent, change: Record<string, unknown>, section: ConfiguredSection): Promise<AgentChange> {
  const client = clientOf(agent);
  if (!client) return offline;
  try {
    const result = await client.request("profiles.configure", { name: profileOf(agent), ...change });
    if (result.confirm_required) return { kind: "confirm", message: result.confirm_message ?? "" };
    if (result.applied.ui_meta_conflicts) {
      await loadProfiles(gatewayOf(agent));
      return { kind: "failed", message: "It changed elsewhere meanwhile: try again." };
    }
    if (!result.applied[section]) return { kind: "failed", message: notSaved };
  } catch (error) {
    return { kind: "failed", message: refusalText(error, notSaved) };
  }
  await loadProfiles(gatewayOf(agent));
  return { kind: "saved" };
}

// The client of `agent`'s gateway, while it is connected.
const clientOf = (agent: Agent) => clientAt(gatewayOf(agent));

async function loadAvatar(agent: Agent) {
  const client = clientOf(agent);
  if (!client) return;
  askedAvatars.add(agent);
  const latest = avatars.read(agent);
  try {
    const asset = await client.request("profiles.get_asset", { name: profileOf(agent), asset: "avatar" });
    if (latest() && asset?.found && typeof asset.data === "string" && asset.data.startsWith("data:image/")) {
      replaceAvatar(agent, objectUrlOf(asset.data));
    }
  } catch {
    // The initial stays.
  }
}

onGatewayReady((gateway) => void loadProfiles(gateway));
// A deleted agent's picture goes: an agent created later under its name starts without it.
agentDeleted.on((agent) => {
  askedAvatars.delete(agent);
  replaceAvatar(agent, null);
});

// Shows an agent's new picture (`null`: none), letting go of the one before; one still being read lands nowhere.
function replaceAvatar(agent: Agent, url: string | null) {
  const previous = avatars.get(agent);
  avatars.remove(agent);
  if (url) avatars.put(agent, url);
  if (previous) URL.revokeObjectURL(previous);
}

onGatewayForgotten((gateway) => {
  revisions.set(gateway, (revisions.get(gateway) ?? 0) + 1);
  const gone = keyOfGateway(gateway);
  for (const agent of askedAvatars) if (gone(agent)) askedAvatars.delete(agent);
  for (const [agent, url] of Object.entries(avatars.all())) if (gone(agent)) URL.revokeObjectURL(url);
  batch(() => {
    const { [gateway]: _, ...rest } = rosters();
    rosters.set(rest);
    avatars.drop(gone);
  });
});
