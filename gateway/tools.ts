// What an agent can use, as Agent Settings shows and writes it: its skills, toolsets and MCP servers, and the provider
// each toolset uses. Pure functions over gateway shapes.
import { isRecord, record, text, trimmed } from "./decode";
import type { ProfileDescription, ProfileMcpServer, ProfileSkill, ProfileToolset } from "./protocol";
import { defaultProfileId } from "./profiles";

/** An agent's tools as `profiles.describe` gave them, the malformed entries left out. */
export interface AgentToolsList {
  toolsets: ProfileToolset[];
  /** It has a selection of its own, else Hermes' defaults apply. */
  pinned: boolean;
  mcp: ProfileMcpServer[];
  skills: ProfileSkill[];
}

const named = <T extends { name?: unknown }>(entries: unknown): T[] =>
  Array.isArray(entries) ? entries.filter((entry): entry is T => typeof (entry as T | null)?.name === "string" && (entry as T).name !== "") : [];

/** The tools of a `profiles.describe` answer; an entry without a name is skipped, one without `enabled` reads as off. */
export function agentToolsOf(description: ProfileDescription): AgentToolsList {
  return {
    toolsets: named<ProfileToolset>(description.toolsets).map((t) => ({ ...t, enabled: t.enabled === true })),
    pinned: description.toolsets_pinned === true,
    mcp: named<ProfileMcpServer>(description.mcp_servers).map((m) => ({ ...m, enabled: m.enabled === true })),
    skills: named<ProfileSkill>(description.skills).map((s) => ({ ...s, enabled: s.enabled === true })),
  };
}

// Hermes starts each label with an emoji and its variation selector ("👁️  Vision / Image Analysis").
const leadingSymbols = /^(?:[\p{Extended_Pictographic}\p{Regional_Indicator}\u200D\uFE0F\u20E3]|\s)+/u;

/** A toolset's label without the emoji Hermes puts before it; its id when it has no label. */
export function toolsetLabel(toolset: ProfileToolset): string {
  return (toolset.label ?? "").replace(leadingSymbols, "").trim() || toolset.name;
}

/** How an MCP server is reached, as a row shows it: Local for a command, else its transport (HTTP, SSE). */
export function mcpReach(server: ProfileMcpServer): string {
  const transport = (server.transport ?? "").trim();
  return !transport || transport === "stdio" ? "Local" : transport.toUpperCase();
}

/** The names on, in order, once `name` is switched to `on`. */
export function switchedOn<T extends { name: string; enabled: boolean }>(entries: readonly T[], name: string, on: boolean): string[] {
  return entries.filter((entry) => (entry.name === name ? on : entry.enabled)).map((entry) => entry.name);
}

/** The toolsets whose label, id or tools hold `query` (case ignored), in Hermes' order. */
export function matchingToolsets(toolsets: readonly ProfileToolset[], query: string): ProfileToolset[] {
  const needle = query.trim().toLowerCase();
  return needle
    ? toolsets.filter((t) => [toolsetLabel(t), t.name, t.description ?? ""].some((text) => text.toLowerCase().includes(needle)))
    : [...toolsets];
}

/** The MCP servers whose name holds `query` (case ignored), in the config's order. */
export function matchingMcpServers(servers: readonly ProfileMcpServer[], query: string): ProfileMcpServer[] {
  const needle = query.trim().toLowerCase();
  return servers.filter((server) => !needle || server.name.toLowerCase().includes(needle));
}

/** The skills Hermes keeps on whatever the config says (agent/skill_utils.py, ESSENTIAL_SKILLS). */
export const essentialSkills: ReadonlySet<string> = new Set(["hermes-agent"]);

/** The skills whose name holds `query` (case ignored), by name. */
export function matchingSkills(skills: readonly ProfileSkill[], query: string): ProfileSkill[] {
  const needle = query.trim().toLowerCase();
  return skills
    .filter((skill) => !needle || skill.name.toLowerCase().includes(needle))
    .sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
}

/** The skills to list as off, once `name` is switched to `on`; the essential ones never are. */
export function skillsOff(skills: readonly ProfileSkill[], name: string, on: boolean): string[] {
  return skills
    .filter((skill) => !essentialSkills.has(skill.name) && !(skill.name === name ? on : skill.enabled))
    .map((skill) => skill.name);
}

/** The skill that teaches an agent to theme Talari (skills/talari-skins), shipped with the app. */
export const skinSkillName = "talari-skins";

/** How an agent's copy of a skill stands against the app's: none, older, or as new. */
export type SkillStanding = "missing" | "outdated" | "current";

/** A SKILL.md's `version` from its front matter, as numbers ("1.2.0": [1, 2, 0]); `null` without one. */
export function skillVersion(content: string): number[] | null {
  const front = /^---\r?\n([\s\S]*?)\r?\n---/.exec(content)?.[1];
  const version = front ? /^version:\s*["']?(\d+(?:\.\d+)*)/m.exec(front)?.[1] : undefined;
  return version ? version.split(".").map(Number) : null;
}

/** Where the agent's copy (`null`: none) stands against `shipped`: older by version, one without a version being older. */
export function skillStanding(installed: string | null, shipped: string): SkillStanding {
  if (installed === null) return "missing";
  const theirs = skillVersion(installed);
  const ours = skillVersion(shipped);
  if (!ours) return "current";
  if (!theirs) return "outdated";
  for (let i = 0; i < Math.max(theirs.length, ours.length); i++) {
    const diff = (theirs[i] ?? 0) - (ours[i] ?? 0);
    if (diff !== 0) return diff < 0 ? "outdated" : "current";
  }
  return "current";
}

/** Where a toolset's provider stands (`provider_readiness_status`): ready, or what it lacks. */
export type ProviderStatus = "ready" | "needs_keys" | "needs_auth" | "needs_setup";

/** A key a provider reads from the profile's `.env`, and whether it is set (never its value). */
export interface ProviderKey {
  key: string;
  /** What it is, as `hermes tools` asks for it. */
  prompt: string;
  /** Where to get one. */
  url: string | null;
  set: boolean;
}

/** One of the services a toolset can use, as `hermes tools` offers it. */
export interface ToolProvider {
  name: string;
  /** What it costs: `free`, `paid` or `subscription` as Hermes says it; `null` when it does not. */
  price: string | null;
  /** What it offers, in a line. */
  about: string;
  keys: ProviderKey[];
  status: ProviderStatus;
  /** The toolset uses it. */
  active: boolean;
  /** The install its setup runs (`hermes tools post-setup <key>`), `null` without one. */
  setup: string | null;
}

/** The providers of a toolset and the one in use; `null` for a toolset Hermes offers none for. */
export interface ToolsetSetup {
  providers: ToolProvider[];
  active: string | null;
}

const statuses: readonly ProviderStatus[] = ["ready", "needs_keys", "needs_auth", "needs_setup"];

/** A toolset's `/api/tools/toolsets/{name}/config`: `null` when it has no providers; a row without a name is skipped. */
export function toolsetSetupOf(raw: unknown): ToolsetSetup | null {
  const answer = record(raw);
  if (answer.has_category !== true || !Array.isArray(answer.providers)) return null;
  const providers = answer.providers
    .filter((row): row is Record<string, unknown> => isRecord(row) && trimmed(row.name) !== "")
    .map((row): ToolProvider => ({
      name: trimmed(row.name),
      price: trimmed(row.badge) || null,
      about: trimmed(row.tag),
      keys: (Array.isArray(row.env_vars) ? row.env_vars : [])
        .filter((entry): entry is Record<string, unknown> => isRecord(entry) && trimmed(entry.key) !== "")
        .map((entry) => ({ key: trimmed(entry.key), prompt: trimmed(entry.prompt) || trimmed(entry.key), url: /^https?:\/\//.test(text(entry.url)) ? text(entry.url) : null, set: entry.is_set === true })),
      // A state Talari does not know warns of nothing.
      status: statuses.includes(row.status as ProviderStatus) ? (row.status as ProviderStatus) : "ready",
      active: row.is_active === true,
      setup: trimmed(row.post_setup) || null,
    }));
  const active = trimmed(answer.active_provider) || providers.find((provider) => provider.active)?.name || null;
  return { providers: providers.map((provider) => ({ ...provider, active: provider.name === active })), active };
}

/** What keeps a toolset that is on from working: no provider picked, or the picked one's missing key, sign-in or setup. */
export type SetupNeed = "provider" | "keys" | "sign-in" | "setup";

// Toolsets with no provider of Hermes' own to fall back on: unpicked, they offer the agent nothing.
const needProvider: ReadonlySet<string> = new Set(["image_gen", "video_gen"]);

const needOf: Record<Exclude<ProviderStatus, "ready">, SetupNeed> = { needs_keys: "keys", needs_auth: "sign-in", needs_setup: "setup" };

/** What the toolset `name` lacks to work, `null` when it works (or Hermes falls back on its own provider). */
export function setupNeed(name: string, setup: ToolsetSetup): SetupNeed | null {
  const active = setup.providers.find((provider) => provider.active);
  if (!active) return needProvider.has(name) ? "provider" : null;
  return active.status === "ready" ? null : needOf[active.status];
}

/** The toolsets whose provider has models to pick from. */
export const modelToolsets: ReadonlySet<string> = new Set(["image_gen", "video_gen"]);

/** A model a toolset's provider can use (image or video generation), as its select lists it. */
export interface ToolModel {
  id: string;
  title: string;
}

/** A toolset's `/models` answer: the provider's catalog and the model in use (else its default); `null` without one. */
export function toolModelsOf(raw: unknown): { models: ToolModel[]; current: string | null } | null {
  const answer = record(raw);
  if (answer.has_models !== true || !Array.isArray(answer.models)) return null;
  const models = answer.models
    .filter((row): row is Record<string, unknown> => isRecord(row) && trimmed(row.id) !== "")
    .map((row) => {
      const id = trimmed(row.id);
      const about = [trimmed(row.speed), trimmed(row.price)].filter(Boolean).join(", ");
      return { id, title: `${trimmed(row.display) || id}${about ? ` (${about})` : ""}` };
    });
  if (!models.length) return null;
  const current = [trimmed(answer.current), trimmed(answer.default)].find((id) => models.some((model) => model.id === id)) ?? null;
  return { models, current };
}

/** The command that runs Hermes' tools picker for an agent, on the gateway's machine (`default` needs no profile). */
export const toolsCommand = (agent: string) => (agent === defaultProfileId ? "hermes tools" : `hermes -p ${agent} tools`);
