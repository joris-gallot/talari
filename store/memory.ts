// Each agent's memory, as Agent Settings shows it: what it remembers about the user and its notes, read from the
// gateway, each entry changed or removed there, or all of it forgotten.
import { refusalText } from "../gateway/errors";
import { type AgentMemory, agentMemoryOf, type MemoryEntry, memoryProviderOf, memoryRefusal } from "../gateway/memory";
import { gatewayApi, onGatewayForgotten } from "./connection";
import { keyed, keyOfAgent } from "./keyed";
import { onAgentDeleted } from "./profiles";

/** A line under an agent's memory: what was refused, or why it was read again. */
export type MemoryNote = { text: string; tone: "muted" | "destructive" };

export type MemoryRead =
  | { state: "loading" }
  | { state: "failed" }
  | { state: "ready"; memory: AgentMemory; provider: string | null; note: MemoryNote | null };

/** How an entry's edit ended: a refusal shows under its field, unless the entry changed meanwhile (then it is read again). */
export type MemorySave = { kind: "saved" } | { kind: "failed"; message: string } | { kind: "stale" };

const reads = keyed<MemoryRead>();

/** An agent's memory, `null` before it was asked for (tracked where it is read). */
export const agentMemory = (agent: string) => reads.get(agent);

/** Reads an agent's memory, unless it is known; `again` reads it over what is shown, without a skeleton. */
export async function loadMemory(agent: string, again = false) {
  const known = reads.get(agent);
  if (known && (known.state === "loading" || (!again && known.state === "ready"))) return;
  const api = gatewayApi(agent);
  if (!api) return;
  if (known?.state !== "ready") reads.put(agent, { state: "loading" });
  const latest = reads.read(agent);
  try {
    // A gateway without `/api/memory` still lists the entries: the provider is only a line.
    const [graph, provider] = await Promise.all([api.learningGraph(), api.memoryStatus().then(memoryProviderOf, () => null)]);
    if (!latest()) return;
    const now = reads.get(agent);
    reads.put(agent, { state: "ready", memory: agentMemoryOf(graph), provider, note: now?.state === "ready" ? now.note : null });
  } catch {
    if (latest() && reads.get(agent)?.state !== "ready") reads.put(agent, { state: "failed" });
  }
}

function setNote(agent: string, note: MemoryNote | null) {
  reads.update(agent, (now) => (now.state === "ready" ? { ...now, note } : now));
}

function without(agent: string, drop: (entry: MemoryEntry) => boolean) {
  reads.update(agent, (now) =>
    now.state === "ready" ? { ...now, memory: { user: now.memory.user.filter((e) => !drop(e)), notes: now.memory.notes.filter((e) => !drop(e)) }, note: null } : now,
  );
}

/** An entry's whole text, for its editor: the graph's own unless Hermes cut it there. */
export async function memoryText(agent: string, entry: MemoryEntry): Promise<string> {
  const api = gatewayApi(agent);
  if (!entry.cut || !api) return entry.text;
  try {
    return await api.memoryEntry(entry.id);
  } catch {
    return entry.text;
  }
}

/** Rewrites an entry; when it changed meanwhile, the memory is read again and the line under it says so. */
export async function saveMemory(agent: string, entry: MemoryEntry, text: string): Promise<MemorySave> {
  const api = gatewayApi(agent);
  if (!api) return { kind: "failed", message: "Talari is not connected to the gateway." };
  try {
    await api.writeMemory(entry.id, text.trim());
  } catch (error) {
    const refusal = memoryRefusal(refusalText(error, "The gateway did not save the memory."));
    if (!refusal.stale) return { kind: "failed", message: refusal.text };
    await loadMemory(agent, true);
    setNote(agent, { text: refusal.text, tone: "muted" });
    return { kind: "stale" };
  }
  setNote(agent, null);
  await loadMemory(agent, true);
  return { kind: "saved" };
}

/** Removes an entry: it leaves at once, and comes back with the refusal when the gateway keeps it. */
export async function deleteMemory(agent: string, entry: MemoryEntry) {
  const api = gatewayApi(agent);
  if (!api) return;
  without(agent, (e) => e.id === entry.id);
  try {
    await api.removeMemory(entry.id);
  } catch (error) {
    await loadMemory(agent, true);
    const refusal = memoryRefusal(refusalText(error, "The memory was not removed."));
    setNote(agent, { text: refusal.text, tone: refusal.stale ? "muted" : "destructive" });
    return;
  }
  await loadMemory(agent, true);
}

/** Erases all the agent remembers, about the user and its notes. */
export async function eraseMemory(agent: string) {
  const api = gatewayApi(agent);
  if (!api) return;
  without(agent, () => true);
  try {
    await api.resetMemory();
  } catch (error) {
    await loadMemory(agent, true);
    setNote(agent, { text: memoryRefusal(refusalText(error, "The memory was not erased.")).text, tone: "destructive" });
    return;
  }
  await loadMemory(agent, true);
}

/** Forgets what was read of an agent's memory (it was deleted: another may take its name). */
onAgentDeleted((agent) => reads.drop(keyOfAgent(agent)));

onGatewayForgotten(() => reads.clear());
