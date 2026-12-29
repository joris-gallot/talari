// What an agent asks the user for outside its messages: Hermes' server requests for a skill's secret (an environment
// variable it saves in the agent's .env) and for a sudo password. An answer is `{ value }`, `""` to skip.

export type AskKind = "secret" | "sudo";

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

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

/** The ask a server request is, `null` for one Talari does not answer (the gateway then asks another window). */
export function askOf(id: string, method: string, params: Record<string, unknown>): Ask | null {
  const sessionId = text(params.session_id);
  if (!id || !sessionId) return null;
  if (method === "sudo") return { id, sessionId, kind: "sudo", name: "", detail: text(params.command) };
  if (method === "secret" && text(params.env_var)) return { id, sessionId, kind: "secret", name: text(params.env_var), detail: text(params.prompt) };
  return null;
}
