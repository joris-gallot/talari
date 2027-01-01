// Each agent's memory, as Agent Settings shows it: what it remembers about the user and its notes, read from the
// gateway, each entry changed or removed there, or all of it forgotten.
import type { Agent } from "../gateway/agent";
import { refusalText } from "../gateway/errors";
import { type AgentMemory, agentMemoryOf, type MemoryEntry, memoryProviderOf, memoryRefusal } from "../gateway/memory";
import { agentScoped } from "./agent-scoped";
import { agentApi, offlineLine } from "./connection";
import { keyed, load, type Loaded, type Note } from "./keyed";

export type MemoryRead = Loaded<{ memory: AgentMemory; provider: string | null }>;

/** How an entry's edit ended: a refusal shows under its field, unless the entry changed meanwhile (then it is read again). */
export type MemorySave = { kind: "saved" } | { kind: "failed"; message: string } | { kind: "stale" };

const reads = keyed<MemoryRead>();
// The line under an agent's memory: what was refused, or why it was read again.
const notes = keyed<Note>();

/** An agent's memory, `null` before it was asked for (tracked where it is read). */
export const agentMemory = (agent: Agent) => reads.get(agent);

/** The line under an agent's memory, `null` for none (tracked where it is read). */
export const memoryNote = (agent: Agent) => notes.get(agent);

/** Reads an agent's memory, unless it is known; `again` reads it over what is shown, without a skeleton. */
export function loadMemory(agent: Agent, again = false) {
  const api = agentApi(agent);
  return load(
    reads,
    agent,
    api &&
      (async () => {
        // A gateway without `/api/memory` still lists the entries: the provider is only a line.
        const [graph, provider] = await Promise.all([api.learningGraph(), api.memoryStatus().then(memoryProviderOf, () => null)]);
        return { memory: agentMemoryOf(graph), provider };
      }),
    again,
  );
}


function without(agent: Agent, drop: (entry: MemoryEntry) => boolean) {
  reads.update(agent, (now) => (now.state === "ready" ? { ...now, memory: { user: now.memory.user.filter((e) => !drop(e)), notes: now.memory.notes.filter((e) => !drop(e)) } } : now));
  notes.set(agent, null);
}

/** An entry's whole text, for its editor: the graph's own unless Hermes cut it there. */
export async function memoryText(agent: Agent, entry: MemoryEntry): Promise<string> {
  if (!entry.cut) return entry.text;
  const api = agentApi(agent);
  if (!api) throw new Error(offlineLine);
  return api.memoryEntry(entry.id);
}

/** Rewrites an entry; when it changed meanwhile, the memory is read again and the line under it says so. */
export async function saveMemory(agent: Agent, entry: MemoryEntry, text: string): Promise<MemorySave> {
  const api = agentApi(agent);
  if (!api) return { kind: "failed", message: offlineLine };
  try {
    await api.writeMemory(entry.id, text.trim());
  } catch (error) {
    const refusal = memoryRefusal(refusalText(error, "The gateway did not save the memory."));
    if (!refusal.stale) return { kind: "failed", message: refusal.text };
    await loadMemory(agent, true);
    notes.set(agent, { text: refusal.text, tone: "muted" });
    return { kind: "stale" };
  }
  notes.set(agent, null);
  await loadMemory(agent, true);
  return { kind: "saved" };
}

/** Removes an entry: it leaves at once, and comes back with the refusal when the gateway keeps it. */
export async function deleteMemory(agent: Agent, entry: MemoryEntry) {
  const api = agentApi(agent);
  if (!api) return;
  without(agent, (e) => e.id === entry.id);
  try {
    await api.removeMemory(entry.id);
  } catch (error) {
    await loadMemory(agent, true);
    const refusal = memoryRefusal(refusalText(error, "The memory was not removed."));
    notes.set(agent, { text: refusal.text, tone: refusal.stale ? "muted" : "destructive" });
    return;
  }
  await loadMemory(agent, true);
}

/** Erases all the agent remembers, about the user and its notes. */
export async function eraseMemory(agent: Agent) {
  const api = agentApi(agent);
  if (!api) return;
  without(agent, () => true);
  try {
    await api.resetMemory();
  } catch (error) {
    await loadMemory(agent, true);
    notes.set(agent, { text: memoryRefusal(refusalText(error, "The memory was not erased.")).text, tone: "destructive" });
    return;
  }
  await loadMemory(agent, true);
}

agentScoped([reads, notes], [reads]);
