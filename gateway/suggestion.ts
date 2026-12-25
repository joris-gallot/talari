// The message Hermes expects next, after a finished turn (`prompt.suggestion`, `{text, turn_id}`). The gateway sends it
// only while the session is idle on that turn; a replayed or reordered stream is still checked against the turn here.
// Reference: hermes-agent's apps/shared/src/prompt-suggestion.ts and gateway/session_prompt_suggestion.py.
import type { GatewayEvent } from "./protocol";

export interface SuggestionTrack {
  /** The last `message.start`'s turn id, `null` before one or when it had none. */
  turnId: string | null;
  /** That turn's `message.complete` arrived. */
  turnDone: boolean;
  /** The suggestion for that turn, once it arrived. */
  text: string | null;
  /** Escape hid it, until the next turn's. */
  dismissed: boolean;
}

export const noSuggestion: SuggestionTrack = { turnId: null, turnDone: false, text: null, dismissed: false };

/** The track after one of the conversation's events, in the order they came. */
export function trackSuggestion(track: SuggestionTrack, event: GatewayEvent): SuggestionTrack {
  const p = event.payload ?? {};
  if (event.type === "message.start") return { ...noSuggestion, turnId: typeof p.turn_id === "string" && p.turn_id ? p.turn_id : null };
  if (event.type === "message.complete") return track.turnDone ? track : { ...track, turnDone: true };
  if (event.type !== "prompt.suggestion") return track;
  const text = typeof p.text === "string" ? p.text.trim() : "";
  if (!text || !track.turnDone || track.turnId === null || p.turn_id !== track.turnId) return track;
  return { ...track, text, dismissed: false };
}

/** Escape: hidden until the next turn brings another. */
export const dismissSuggestion = (track: SuggestionTrack): SuggestionTrack =>
  track.text === null || track.dismissed ? track : { ...track, dismissed: true };

/** What the composer offers now: nothing while it holds a draft or a turn runs. */
export function offeredSuggestion(track: SuggestionTrack, composer: { hasDraft: boolean; busy: boolean }): string | null {
  return track.text === null || track.dismissed || !track.turnDone || composer.hasDraft || composer.busy ? null : track.text;
}
