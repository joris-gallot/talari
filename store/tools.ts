// What each agent can use, as Agent Settings edits it: its skills, toolsets and MCP servers, read from the gateway and
// switched one by one, the provider each toolset uses (picked, its keys, model and setup), and the talari-skins skill
// the app ships, installed on an agent from there.
import skinSkillUrl from "../skills/talari-skins/SKILL.md?url";
import { refusalText } from "../gateway/errors";
import { actionOutcome } from "../gateway/hub";
import type { GatewayRest } from "../gateway/rest";
import {
  type AgentToolsList,
  agentToolsOf,
  essentialSkills,
  modelToolsets,
  type SkillStanding,
  skillStanding,
  skillsOff,
  skinSkillName,
  switchedOn,
  type ToolModel,
  toolModelsOf,
  type ToolsetSetup,
  toolsetSetupOf,
} from "../gateway/tools";
import { gatewayApi, onGatewayForgotten, onGatewayReady } from "./connection";
import { followAction } from "./hub";
import { keyed, keyOfAgent, type Loaded, load } from "./keyed";
import { type AgentChange, onAgentDeleted, readAgent, setAgentDisabledSkills, setAgentMcpServers, setAgentToolsets } from "./profiles";

/** An agent's tools in the window: as last read, with the switches not yet answered applied, and the last refusal. */
export interface AgentTools extends AgentToolsList {
  state: "loading" | "ready" | "failed";
  /** The last refusal, and the card it belongs under. */
  error: { at: ToolsCard; message: string } | null;
}

export type ToolsCard = "skills" | "toolsets" | "mcp";

const empty: AgentToolsList = { toolsets: [], pinned: false, mcp: [], skills: [] };

const all = keyed<AgentTools>();
// Writes run one after another per agent; each sends the switches as they are when its turn comes.
const queues = new Map<string, Promise<void>>();
const pending = new Map<string, number>();

/** An agent's tools, `null` before they were asked for (tracked where it is read). */
export const agentTools = (agent: string) => all.get(agent);

/** Forgets what was read of an agent's tools (it was deleted: another may take its name). */
onAgentDeleted((agent) => {
  all.drop(keyOfAgent(agent));
  skinSkills.drop(keyOfAgent(agent));
  providers.drop(keyOfAgent(agent));
});

/** Reads an agent's tools from the gateway, unless they are known; `again` reads them after a failure too. */
export async function loadTools(agent: string, again = false) {
  const known = all.get(agent);
  if (known && (known.state === "loading" || (known.state === "ready" && !again))) return;
  all.put(agent, { ...empty, state: "loading", error: null });
  await read(agent);
}

/** Reads an agent's tools again over what shows (a skill came or went), when they were read. */
export async function rereadTools(agent: string) {
  if (all.get(agent)?.state === "ready") await read(agent);
}

/** Turns a toolset on or off; the last one on stays, as none would bring Hermes' defaults back. */
export function switchToolset(agent: string, name: string, on: boolean) {
  const tools = all.get(agent);
  if (tools?.state !== "ready" || (!on && switchedOn(tools.toolsets, name, false).length === 0)) return;
  all.update(agent, (now) => ({ ...now, toolsets: now.toolsets.map((t) => (t.name === name ? { ...t, enabled: on } : t)), error: null }));
  write(agent, "toolsets", (now) => setAgentToolsets(agent, now.toolsets.filter((t) => t.enabled).map((t) => t.name)));
}

/** Gives the agent Hermes' default toolsets back, in place of its own selection. */
export function resetToolsets(agent: string) {
  if (all.get(agent)?.state !== "ready") return;
  all.update(agent, (now) => ({ ...now, error: null }));
  write(agent, "toolsets", () => setAgentToolsets(agent, []));
}

/** Turns one of the agent's MCP servers on or off. */
export function switchMcpServer(agent: string, name: string, on: boolean) {
  if (all.get(agent)?.state !== "ready") return;
  all.update(agent, (now) => ({ ...now, mcp: now.mcp.map((m) => (m.name === name ? { ...m, enabled: on } : m)), error: null }));
  write(agent, "mcp", (now) => setAgentMcpServers(agent, now.mcp.filter((m) => m.enabled).map((m) => m.name)));
}

/** Turns one of the agent's skills on or off; the essential ones stay on. */
export function switchSkill(agent: string, name: string, on: boolean) {
  if (all.get(agent)?.state !== "ready" || essentialSkills.has(name)) return;
  all.update(agent, (now) => ({ ...now, skills: now.skills.map((s) => (s.name === name ? { ...s, enabled: on } : s)), error: null }));
  write(agent, "skills", (now) => setAgentDisabledSkills(agent, skillsOff(now.skills, name, on)));
}

function write(agent: string, at: ToolsCard, send: (now: AgentTools) => Promise<AgentChange>) {
  pending.set(agent, (pending.get(agent) ?? 0) + 1);
  const run = async () => {
    const now = all.get(agent);
    const change: AgentChange = now ? await send(now) : { kind: "failed", message: "The gateway did not save it." };
    const left = (pending.get(agent) ?? 1) - 1;
    pending.set(agent, left);
    if (change.kind !== "saved") {
      const message = change.kind === "failed" ? change.message : "The gateway did not save it.";
      all.update(agent, (tools) => ({ ...tools, error: { at, message } }));
    }
    // Read back once the last switch is answered: what Hermes kept, a refused one put back.
    if (left === 0) await read(agent, true);
  };
  const next = (queues.get(agent) ?? Promise.resolve()).then(run, run);
  queues.set(agent, next);
}

/** A toolset's providers as the window knows them, and what is under way on them. */
export interface ToolsetProviders {
  /** `null`: Hermes offers no provider for it. */
  setup: ToolsetSetup | null;
  /** The models of the provider in use, for image and video generation. */
  models: { models: ToolModel[]; current: string | null } | null;
  /** The provider being picked. */
  picking: string | null;
  busy: "keys" | "install" | null;
  /** The last refusal, and where it shows: under the list, the keys, the setup's Install or the model. */
  error: { at: "list" | "keys" | "install" | "model"; message: string } | null;
}

const providers = keyed<Loaded<ToolsetProviders>>();
const providersKey = (agent: string, toolset: string) => `${agent}\n${toolset}`;

/** A toolset's providers, `null` before they were asked for (tracked where it is read). */
export const toolsetProviders = (agent: string, toolset: string) => providers.get(providersKey(agent, toolset));

async function readProviders(api: GatewayRest, toolset: string): Promise<ToolsetProviders> {
  const setup = toolsetSetupOf(await api.toolsetSetup(toolset));
  const models = setup?.active && modelToolsets.has(toolset) ? toolModelsOf(await api.toolsetModels(toolset).catch(() => null)) : null;
  return { setup, models, picking: null, busy: null, error: null };
}

/** Reads the providers of an agent's toolsets, each once; `again` reads them over what shows. */
export function loadToolsetProviders(agent: string, toolsets: readonly string[], again = false) {
  const api = gatewayApi(agent);
  for (const toolset of toolsets) void load(providers, providersKey(agent, toolset), api && (() => readProviders(api, toolset)), again);
}

function changeProviders(agent: string, toolset: string, change: (now: ToolsetProviders) => Partial<ToolsetProviders>) {
  providers.update(providersKey(agent, toolset), (now) => (now.state === "ready" ? { ...now, ...change(now) } : now));
}

/** Reads a toolset's providers again after a change, keeping `error` (a refusal to show). */
async function reread(agent: string, toolset: string, error: ToolsetProviders["error"] = null) {
  const api = gatewayApi(agent);
  const key = providersKey(agent, toolset);
  const latest = providers.read(key);
  const value = api ? await readProviders(api, toolset).catch(() => null) : null;
  if (!latest()) return;
  if (value) providers.put(key, { ...value, error, state: "ready" });
  else changeProviders(agent, toolset, () => ({ picking: null, busy: null, error: error ?? { at: "list", message: "Could not read this tool's providers again." } }));
}

/** Makes `provider` the one the agent's toolset uses. */
export async function pickProvider(agent: string, toolset: string, provider: string) {
  const api = gatewayApi(agent);
  const now = toolsetProviders(agent, toolset);
  if (!api || now?.state !== "ready" || now.picking || now.setup?.active === provider) return;
  changeProviders(agent, toolset, () => ({ picking: provider, error: null }));
  try {
    await api.pickToolsetProvider(toolset, provider);
    await reread(agent, toolset);
  } catch (refused) {
    await reread(agent, toolset, { at: "list", message: refusalText(refused, "The gateway did not save the provider.") });
  }
}

/** Saves the keys typed for a toolset's provider; whether the gateway took them. */
export async function saveProviderKeys(agent: string, toolset: string, keys: Record<string, string>): Promise<boolean> {
  const api = gatewayApi(agent);
  const typed = Object.fromEntries(Object.entries(keys).filter(([, value]) => value.trim()));
  if (!api || toolsetProviders(agent, toolset)?.state !== "ready" || !Object.keys(typed).length) return false;
  changeProviders(agent, toolset, () => ({ busy: "keys", error: null }));
  try {
    await api.saveToolsetKeys(toolset, typed);
    await reread(agent, toolset);
    return true;
  } catch (refused) {
    await reread(agent, toolset, { at: "keys", message: refusalText(refused, "The gateway did not save the keys.") });
    return false;
  }
}

/** Picks the model of a toolset's provider (image or video generation): shown at once, put back if refused. */
export async function pickToolModel(agent: string, toolset: string, model: string) {
  const api = gatewayApi(agent);
  const now = toolsetProviders(agent, toolset);
  if (!api || now?.state !== "ready" || !now.models) return;
  changeProviders(agent, toolset, (was) => ({ models: was.models && { ...was.models, current: model }, error: null }));
  try {
    await api.pickToolsetModel(toolset, model);
  } catch (refused) {
    await reread(agent, toolset, { at: "model", message: refusalText(refused, "The gateway did not save the model.") });
  }
}

/** Runs the install a toolset's provider needs to be ready, followed until Hermes is done. */
export async function installProviderSetup(agent: string, toolset: string, key: string) {
  const api = gatewayApi(agent);
  const now = toolsetProviders(agent, toolset);
  if (!api || now?.state !== "ready" || now.busy) return;
  changeProviders(agent, toolset, () => ({ busy: "install", error: null }));
  let error: ToolsetProviders["error"] = null;
  try {
    const ended = actionOutcome(await followAction(api, await api.installToolsetSetup(toolset, key)));
    if (!ended.ok) error = { at: "install", message: ended.message };
  } catch (refused) {
    error = { at: "install", message: refusalText(refused, "Hermes did not finish the setup.") };
  }
  await reread(agent, toolset, error);
}

/** Where an agent stands with the talari-skins skill: being read, unread (it failed), or its standing; and the last refusal. */
export interface SkinSkill {
  standing: SkillStanding | "checking" | "unread";
  installing: boolean;
  error: string | null;
}

const skinSkills = keyed<SkinSkill>();
let shipped: Promise<string> | null = null;
const shippedSkill = () => (shipped ??= fetch(skinSkillUrl).then((response) => response.text()));

/** An agent's standing with the talari-skins skill, `null` before it was asked for (tracked where it is read). */
export const skinSkill = (agent: string) => skinSkills.get(agent);

/** Reads whether an agent has the talari-skins skill, and how old its copy is; `again` reads it once known too. */
export async function checkSkinSkill(agent: string, again = false) {
  const known = skinSkills.get(agent);
  if (known && (known.standing === "checking" || known.installing || (known.standing !== "unread" && !again))) return;
  skinSkills.put(agent, { standing: "checking", installing: false, error: null });
  const latest = skinSkills.read(agent);
  const standing = await standingOf(agent);
  if (latest()) skinSkills.update(agent, (now) => ({ ...now, standing }));
}

/** Writes the app's talari-skins skill to an agent, new or over an older copy, then reads its skills again. */
export async function installSkinSkill(agent: string) {
  const known = skinSkills.get(agent);
  const api = gatewayApi(agent);
  if (!api || !known || known.installing || (known.standing !== "missing" && known.standing !== "outdated")) return;
  skinSkills.update(agent, (now) => ({ ...now, installing: true, error: null }));
  const latest = skinSkills.read(agent);
  let error: string | null = null;
  try {
    const content = await shippedSkill();
    if (known.standing === "missing") await api.createSkill(skinSkillName, content);
    else await api.writeSkill(skinSkillName, content);
  } catch (refused) {
    error = refusalText(refused, "The gateway did not save the skill.");
  }
  const standing = await standingOf(agent);
  if (latest()) skinSkills.put(agent, { standing, installing: false, error });
  if (!error && all.get(agent)?.state === "ready") await read(agent);
}

async function standingOf(agent: string): Promise<SkinSkill["standing"]> {
  const api = gatewayApi(agent);
  if (!api) return "unread";
  try {
    const [installed, ours] = await Promise.all([api.skillContent(skinSkillName), shippedSkill()]);
    return skillStanding(installed, ours);
  } catch {
    return "unread";
  }
}

async function read(agent: string, keepError = false) {
  const latest = all.read(agent);
  try {
    const tools = agentToolsOf(await readAgent(agent));
    if (!latest() || (pending.get(agent) ?? 0) > 0) return;
    all.put(agent, { ...tools, state: "ready", error: keepError ? (all.get(agent)?.error ?? null) : null });
  } catch {
    if (!latest()) return;
    const known = all.get(agent);
    if (known?.state === "ready") all.update(agent, (now) => ({ ...now, error: now.error ?? { at: "toolsets", message: "Could not read this agent's tools again." } }));
    else all.put(agent, { ...empty, state: "failed", error: null });
  }
}


// Read again when next shown after a reconnection: another client may have changed them.
onGatewayReady(() => {
  if ([...pending.values()].every((n) => n === 0)) all.clear();
  skinSkills.keep((skill) => skill.installing);
  providers.keep((value) => value.state === "ready" && (!!value.picking || !!value.busy));
});
onGatewayForgotten(() => {
  all.clear();
  skinSkills.clear();
  providers.clear();
});
