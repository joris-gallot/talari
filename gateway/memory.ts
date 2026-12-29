// An agent's memory as Hermes keeps it: the entries of its USER.md (what it knows of the user) and MEMORY.md (its notes
// on its work), as the learning graph lists them (`agent/learning_graph.py`), each changed or removed by its node id.
import { refusalLine } from "./errors";

/** Which file an entry is in: `user` (USER.md) or `notes` (MEMORY.md). */
export type MemoryShelf = "user" | "notes";

export type MemoryEntry = {
  /** The graph's node id, `memory:<source>:<index>:<fingerprint>`: Hermes finds the entry by its text with it. */
  id: string;
  shelf: MemoryShelf;
  text: string;
  /** Hermes cut the text for the graph: the whole of it is read before an edit. */
  cut: boolean;
};

export type AgentMemory = { user: MemoryEntry[]; notes: MemoryEntry[] };

// The graph's names for the files, and where it cuts a card's body.
const shelfOfSource: Record<string, MemoryShelf> = { profile: "user", memory: "notes" };
const cardLimit = 1200;

/** The entries of a `GET /api/learning/graph` answer, each file's in its order. */
export function agentMemoryOf(graph: unknown): AgentMemory {
  const memory: AgentMemory = { user: [], notes: [] };
  const cards = (graph as { memory?: unknown } | null)?.memory;
  if (!Array.isArray(cards)) return memory;
  cards.forEach((card: unknown, index) => {
    if (!card || typeof card !== "object") return;
    const { source, body, fingerprint } = card as { source?: unknown; body?: unknown; fingerprint?: unknown };
    const shelf = typeof source === "string" ? shelfOfSource[source] : undefined;
    if (!shelf || typeof body !== "string" || !body.trim()) return;
    // The index counts every card, MEMORY.md's first, as Hermes' node ids do.
    const id = `memory:${source}:${index}${typeof fingerprint === "string" && fingerprint ? `:${fingerprint}` : ""}`;
    memory[shelf].push({ id, shelf, text: body.trim(), cut: body.length >= cardLimit });
  });
  return memory;
}

/** The memory provider the agent also remembers through (`GET /api/memory`'s `active`), `null` for Hermes' own only. */
export function memoryProviderOf(status: unknown): string | null {
  const active = (status as { active?: unknown } | null)?.active;
  if (typeof active !== "string" || !active.trim()) return null;
  const name = active.trim();
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/** What is wrong with an entry's new text before it is sent, `null` when nothing. */
export function memoryProblem(text: string): string | null {
  return text.trim() ? null : "Write what the agent should remember, or remove this memory instead.";
}

/** Why Hermes refused a change, as a line; `stale` when the entry changed since it was read. */
export function memoryRefusal(message: string): { text: string; stale: boolean } {
  const line = refusalLine(message);
  // An index past the end: entries went away since it was read.
  if (/stale|index \d+ out of range/i.test(line)) return { text: "This memory changed meanwhile: here is what the agent has now.", stale: true };
  const over = /at ([\d,]+)\/([\d,]+) chars/.exec(line);
  if (over) return { text: `Too long: the file would hold ${over[1]} characters, and Hermes keeps ${over[2]} at most. Shorten it.`, stale: false };
  return { text: line, stale: false };
}

export const memoryCount = (memory: AgentMemory) => memory.user.length + memory.notes.length;
