// The messages sent before, as the composer brings them back with Up and Down: the open conversation's, then the rest
// of its agent's prompt history (hermes-agent's gateway/session_prompt_history.py, the file the CLI and TUI keep).
import { records, strings } from "./decode";

/** What `prompt.history.list` answers: the agent's prompts, newest first. */
export const historyEntries = (result: unknown): string[] => strings((result as { entries?: unknown } | null)?.entries);

/** The messages Up walks, newest first, each once: the conversation's own before the rest of its agent's. */
export function recallRing(conversation: readonly string[], agent: readonly string[]): string[] {
  const seen = new Set<string>();
  const ring: string[] = [];
  for (const entry of [...conversation, ...agent]) {
    const text = entry.trim();
    if (text && !seen.has(text)) {
      seen.add(text);
      ring.push(text);
    }
  }
  return ring;
}

/** Where Up and Down stand: the ring taken as the first Up was pressed, the message shown, and what was written before. */
export interface Recall {
  ring: string[];
  /** The ring's message in the field; -1 before the first Up. */
  at: number;
  draft: string;
}

export const notRecalling: Recall = { ring: [], at: -1, draft: "" };

/** Whether `draft` is the message Up brought back, as it was: walking on replaces nothing the user wrote. */
const showing = (recall: Recall, draft: string) => recall.at >= 0 && draft === recall.ring[recall.at];

/** Whether Up brings back a message rather than moving the caret: the field is empty, or shows one brought back. */
export const canRecallOlder = (recall: Recall, draft: string, ring: () => readonly string[]) =>
  showing(recall, draft) ? recall.at < recall.ring.length - 1 : !draft.trim() && ring().length > 0;

/** Whether Down walks back toward what was written: the field shows a message Up brought back. */
export const canRecallNewer = (recall: Recall, draft: string) => showing(recall, draft);

/** Up: the next older message, and where the walk stands; `ring` is read as the walk starts. */
export function recallOlder(recall: Recall, draft: string, ring: () => readonly string[]): { recall: Recall; text: string } | null {
  if (!canRecallOlder(recall, draft, ring)) return null;
  const next = showing(recall, draft) ? { ...recall, at: recall.at + 1 } : { ring: [...ring()], at: 0, draft };
  return { recall: next, text: next.ring[next.at] };
}

/** Down: the next newer message, or what was written before the first Up, the walk then over. */
export function recallNewer(recall: Recall, draft: string): { recall: Recall; text: string } | null {
  if (!canRecallNewer(recall, draft)) return null;
  if (recall.at === 0) return { recall: notRecalling, text: recall.draft };
  const next = { ...recall, at: recall.at - 1 };
  return { recall: next, text: next.ring[next.at] };
}

/** The texts of the user's messages in a conversation's rows, newest first. */
export function sentTexts(items: readonly { kind: string; text?: string }[]): string[] {
  return records(items)
    .filter((item) => item.kind === "user" && typeof item.text === "string")
    .map((item) => item.text as string)
    .reverse();
}
