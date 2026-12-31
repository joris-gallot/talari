// What an agent asks the user for outside its messages: Hermes' server requests for a skill's secret (an environment
// variable it saves in the agent's .env) and for a sudo password. An answer is `{ value }`, `""` to skip.
import { trimmed } from "./decode";
import type { HermesServerRequest } from "./hermes-contract";

/** Typed by Hermes' contract: a request it no longer sends does not compile. */
export type AskKind = Extract<HermesServerRequest, "secret" | "sudo">;

/** A request waiting on the user, in the live session `sessionId`. */
export interface Ask {
  id: string;
  sessionId: string;
  kind: AskKind;
  /** The secret's variable (`OPENAI_API_KEY`); empty for sudo. */
  name: string;
  /** What the skill says it is for, or the command sudo runs. */
  detail: string;
}

/** The ask a server request is, `null` for one Talari does not answer (the gateway then asks another window). */
export function askOf(id: string, method: string, params: Record<string, unknown>): Ask | null {
  const sessionId = trimmed(params.session_id);
  if (!id || !sessionId) return null;
  if (method === "sudo") return { id, sessionId, kind: "sudo", name: "", detail: trimmed(params.command) };
  if (method === "secret" && trimmed(params.env_var)) return { id, sessionId, kind: "secret", name: trimmed(params.env_var), detail: trimmed(params.prompt) };
  return null;
}
