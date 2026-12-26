// What each agent can use, as Agent Settings edits it: its skills, toolsets and MCP servers, read from the gateway and switched one by one.
import { signal } from "nsh";
import { type AgentToolsList, agentToolsOf, essentialSkills, skillsOff, switchedOn } from "../gateway/tools";
import { onGatewayForgotten, onGatewayReady } from "./connection";
import { type AgentChange, readAgent, setAgentDisabledSkills, setAgentMcpServers, setAgentToolsets } from "./profiles";

/** An agent's tools in the window: as last read, with the switches not yet answered applied, and the last refusal. */
export interface AgentTools extends AgentToolsList {
  state: "loading" | "ready" | "failed";
  /** The last refusal, and the card it belongs under. */
  error: { at: ToolsCard; message: string } | null;
}

export type ToolsCard = "skills" | "toolsets" | "mcp";

const empty: AgentToolsList = { toolsets: [], pinned: false, mcp: [], skills: [] };

const all = signal<Record<string, AgentTools>>({});
const reads = new Map<string, number>();
// Writes run one after another per agent; each sends the switches as they are when its turn comes.
const queues = new Map<string, Promise<void>>();
const pending = new Map<string, number>();

/** An agent's tools, `null` before they were asked for (tracked where it is read). */
export const agentTools = (agent: string) => all()[agent] ?? null;

/** Forgets what was read of an agent's tools (it was deleted: another may take its name). */
export function forgetTools(agent: string) {
  all.update(({ [agent]: _gone, ...rest }) => rest);
}

/** Reads an agent's tools from the gateway, unless they are known; `again` reads them after a failure too. */
export async function loadTools(agent: string, again = false) {
  const known = all()[agent];
  if (known && (known.state === "loading" || (known.state === "ready" && !again))) return;
  put(agent, { ...empty, state: "loading", error: null });
  await read(agent);
}

/** Turns a toolset on or off; the last one on stays, as none would bring Hermes' defaults back. */
export function switchToolset(agent: string, name: string, on: boolean) {
  const tools = all()[agent];
  if (tools?.state !== "ready" || (!on && switchedOn(tools.toolsets, name, false).length === 0)) return;
  update(agent, (now) => ({ ...now, toolsets: now.toolsets.map((t) => (t.name === name ? { ...t, enabled: on } : t)), error: null }));
  write(agent, "toolsets", (now) => setAgentToolsets(agent, now.toolsets.filter((t) => t.enabled).map((t) => t.name)));
}

/** Gives the agent Hermes' default toolsets back, in place of its own selection. */
export function resetToolsets(agent: string) {
  if (all()[agent]?.state !== "ready") return;
  update(agent, (now) => ({ ...now, error: null }));
  write(agent, "toolsets", () => setAgentToolsets(agent, []));
}

/** Turns one of the agent's MCP servers on or off. */
export function switchMcpServer(agent: string, name: string, on: boolean) {
  if (all()[agent]?.state !== "ready") return;
  update(agent, (now) => ({ ...now, mcp: now.mcp.map((m) => (m.name === name ? { ...m, enabled: on } : m)), error: null }));
  write(agent, "mcp", (now) => setAgentMcpServers(agent, now.mcp.filter((m) => m.enabled).map((m) => m.name)));
}

/** Turns one of the agent's skills on or off; the essential ones stay on. */
export function switchSkill(agent: string, name: string, on: boolean) {
  if (all()[agent]?.state !== "ready" || essentialSkills.has(name)) return;
  update(agent, (now) => ({ ...now, skills: now.skills.map((s) => (s.name === name ? { ...s, enabled: on } : s)), error: null }));
  write(agent, "skills", (now) => setAgentDisabledSkills(agent, skillsOff(now.skills, name, on)));
}

function write(agent: string, at: ToolsCard, send: (now: AgentTools) => Promise<AgentChange>) {
  pending.set(agent, (pending.get(agent) ?? 0) + 1);
  const run = async () => {
    const now = all()[agent];
    const change: AgentChange = now ? await send(now) : { kind: "failed", message: "The gateway did not save it." };
    const left = (pending.get(agent) ?? 1) - 1;
    pending.set(agent, left);
    if (change.kind !== "saved") {
      const message = change.kind === "failed" ? change.message : "The gateway did not save it.";
      update(agent, (tools) => ({ ...tools, error: { at, message } }));
    }
    // Read back once the last switch is answered: what Hermes kept, a refused one put back.
    if (left === 0) await read(agent, true);
  };
  const next = (queues.get(agent) ?? Promise.resolve()).then(run, run);
  queues.set(agent, next);
}

async function read(agent: string, keepError = false) {
  const mine = (reads.get(agent) ?? 0) + 1;
  reads.set(agent, mine);
  try {
    const tools = agentToolsOf(await readAgent(agent));
    if (reads.get(agent) !== mine || (pending.get(agent) ?? 0) > 0) return;
    put(agent, { ...tools, state: "ready", error: keepError ? (all()[agent]?.error ?? null) : null });
  } catch {
    if (reads.get(agent) !== mine) return;
    const known = all()[agent];
    if (known?.state === "ready") update(agent, (now) => ({ ...now, error: now.error ?? { at: "toolsets", message: "Could not read this agent's tools again." } }));
    else put(agent, { ...empty, state: "failed", error: null });
  }
}

function put(agent: string, tools: AgentTools) {
  all.update((known) => ({ ...known, [agent]: tools }));
}

function update(agent: string, change: (tools: AgentTools) => AgentTools) {
  const tools = all()[agent];
  if (tools) put(agent, change(tools));
}

// Read again when next shown after a reconnection: another client may have changed them.
onGatewayReady(() => {
  if ([...pending.values()].every((n) => n === 0)) all.set({});
});
onGatewayForgotten(() => {
  for (const [agent, read] of reads) reads.set(agent, read + 1);
  all.set({});
});
