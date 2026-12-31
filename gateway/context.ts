// What fills a conversation's context window, as `session.context_breakdown` estimates it: its parts (the system
// prompt, the tools' definitions, the conversation...), from hermes-agent's agent/compaction/ui/display.py.
import { finite, record, records, text } from "./decode";

/** The parts Hermes counts, by id, as the usage details name them. */
const partNames = {
  system_prompt: "System prompt",
  tool_definitions: "Tools",
  rules: "Rules",
  skills: "Skills",
  mcp: "MCP servers",
  subagent_definitions: "Subagents",
  memory: "Memory",
  conversation: "Conversation",
} as const;

export type ContextPartId = keyof typeof partNames;

export interface ContextPart {
  id: ContextPartId;
  name: string;
  /** An estimate: about a token per four characters. */
  tokens: number;
}

/** A context window's parts with tokens, in Hermes' order; a part Talari does not know is left out. */
export function contextParts(result: unknown): ContextPart[] {
  const parts: ContextPart[] = [];
  for (const entry of records((result as { categories?: unknown } | null)?.categories)) {
    const id = text(entry.id);
    const tokens = Math.max(0, Math.round(finite(entry.tokens) ?? 0));
    if (id in partNames && tokens > 0) parts.push({ id: id as ContextPartId, name: partNames[id as ContextPartId], tokens });
  }
  return parts;
}

/** How full a context window is, as the breakdown estimates it; `estimated` unless a model call counted it. */
export interface ContextWindow {
  used: number;
  max: number;
  percent: number;
  estimated: boolean;
}

/** The context window the breakdown reports, `null` when Hermes does not know the model's window. */
export function contextWindow(result: unknown): ContextWindow | null {
  const fields = record(result);
  const max = Math.round(finite(fields.context_max) ?? 0);
  if (max <= 0) return null;
  const used = Math.max(0, Math.min(max, Math.round(finite(fields.context_used) ?? 0)));
  const percent = Math.max(0, Math.min(100, Math.round(finite(fields.context_percent) ?? (used / max) * 100)));
  return { used, max, percent, estimated: fields.context_estimated !== false };
}

/** Each part's share of the whole, from 0 to 1, in the same order. */
export function partShares(parts: readonly ContextPart[]): number[] {
  const total = parts.reduce((sum, part) => sum + part.tokens, 0);
  return parts.map((part) => (total ? part.tokens / total : 0));
}
