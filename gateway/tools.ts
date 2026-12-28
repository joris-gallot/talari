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
