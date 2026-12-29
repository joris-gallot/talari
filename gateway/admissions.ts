// The messages a session authority admitted and has not settled: one whose turn was lost as the gateway restarted
// holds the rest back until the user lets it go (`contracts/canonical_sessions.py`, `CanonicalPendingAdmission`).
import { integer, records, text } from "./decode";

/** A message whose turn the gateway lost: what `prompt.resolve_unknown` names, and its text, to send again. */
export interface LostTurn {
  admission: string;
  generation: number;
  text: string;
}

/**
 * The first lost turn of a `pending` list, `null` when none; `undefined` when there is no list (an older gateway, or a
 * `session.info` that does not publish it). A turn Hermes still checks (`detached_hold`) is not lost yet.
 */
export function lostTurnOf(pending: unknown): LostTurn | null | undefined {
  if (!Array.isArray(pending)) return undefined;
  for (const row of records(pending)) {
    const generation = integer(row.execution_generation);
    if (row.status !== "unknown" || row.detached_hold || !text(row.admission_id) || generation === null) continue;
    return { admission: text(row.admission_id), generation, text: text(row.text) };
  }
  return null;
}
