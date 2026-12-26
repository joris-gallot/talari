// What an agent can use, as Agent Settings shows and writes it: its skills, toolsets and MCP servers. Pure functions over gateway shapes.
import type { ProfileDescription, ProfileMcpServer, ProfileSkill, ProfileToolset } from "./protocol";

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
