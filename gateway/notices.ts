// What Hermes tells the user outside the conversation's messages: its notices (a degraded memory provider, credits
// running low, a recovery), each replaced or withdrawn by its key, and what its background review of a turn saved.
import { finite, isRecord, text } from "./decode";

export type NoticeLevel = "info" | "warn" | "error" | "success";

export interface Notice {
  /** What replaces or withdraws it. */
  key: string;
  text: string;
  detail: string;
  level: NoticeLevel;
  /** How long it shows, for one that goes on its own; `null` stays until withdrawn or dismissed. */
  ttlMs: number | null;
}

const levels: readonly NoticeLevel[] = ["info", "warn", "error", "success"];

/** A `notification.show` payload; `null` without text. */
export function noticeOf(raw: unknown): Notice | null {
  if (!isRecord(raw)) return null;
  const said = text(raw.text).trim();
  if (!said) return null;
  const ttl = finite(raw.ttl_ms);
  return {
    key: text(raw.key) || text(raw.id) || said,
    text: said,
    detail: text(raw.detail).trim(),
    level: levels.includes(raw.level as NoticeLevel) ? (raw.level as NoticeLevel) : "info",
    ttlMs: raw.kind === "ttl" && ttl !== null && ttl > 0 ? ttl : null,
  };
}

/** A review's summary as a line says it: without the emoji Hermes opens it with ("💾 Self-improvement review: …"). */
export const reviewLine = (said: string) => said.trim().replace(/^[^\p{L}\p{N}]+/u, "");

/** Which of the agent's settings a review's summary speaks of: its skills, else its memory. */
export const reviewedSection = (line: string): "skills" | "memory" => (/\bskill/i.test(line) ? "skills" : "memory");
