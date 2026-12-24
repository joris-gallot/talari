// The subset of the Hermes gateway protocol (`hermes-gateway-v1`, JSON-RPC 2.0 over a WebSocket) Talari speaks.
// Shapes follow hermes-agent's tui_gateway/contracts; only the fields Talari reads are typed.

/** A notification's envelope (`method: "event"`). */
export interface GatewayEvent {
  type: string;
  session_id?: string;
  payload?: Record<string, unknown>;
  seq?: number;
  execution_generation?: number;
}

export interface ReadyPayload {
  heartbeat?: boolean;
  resumed_handshake?: boolean;
}

/** A row of the Webapp's `GET /api/sessions` (times in epoch seconds). */
export interface SessionSummary {
  id: string;
  title?: string | null;
  preview?: string | null;
  started_at?: number | null;
  last_active?: number | null;
  message_count?: number;
}

export interface SessionListResult {
  sessions: SessionSummary[];
}

/** A stored message row of a snapshot or a transcript page. */
export interface TranscriptRow {
  role: string;
  text?: string | null;
  row_id?: string | number;
  name?: string | null;
  context?: string | null;
  reasoning?: string | null;
}

/** What `session.create` and `session.resume` answer. */
export interface SessionSnapshot {
  /** The live id: prompts and interrupts go to it. */
  session_id: string;
  /** The stored id: lists and resumes use it. */
  stored_session_id?: string;
  messages?: TranscriptRow[];
  running?: boolean;
  execution_generation?: number;
  info?: { title?: string | null; model?: string | null };
}

export interface AdmissionStatus {
  admission_id?: string;
  status: "queued" | "started" | "unknown" | "terminal";
  execution_generation?: number;
}

/** The choices an approval card offers, as the gateway names them. */
export type ApprovalChoice = "once" | "session" | "always" | "deny";

/** The client's identity, for attribution only: it grants nothing. */
export const clientIdentity = { name: "talari", version: "0.1.0", kind: "desktop" } as const;

/** A gateway's address as the user writes it, checked. */
export type ParsedAddress = { ok: true; origin: string } | { ok: false; reason: "empty" | "invalid" | "scheme" };

/** Reads `http(s)://host[:port]` or `ws(s)://...`; a bare `host:port` is taken as `http://`. */
export function parseAddress(input: string): ParsedAddress {
  const trimmed = input.trim();
  if (!trimmed) return { ok: false, reason: "empty" };
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return { ok: false, reason: "invalid" };
  }
  if (!["http:", "https:", "ws:", "wss:"].includes(url.protocol)) return { ok: false, reason: "scheme" };
  if (!url.hostname) return { ok: false, reason: "invalid" };
  const scheme = url.protocol === "https:" || url.protocol === "wss:" ? "https:" : "http:";
  return { ok: true, origin: `${scheme}//${url.host}` };
}

/** The gateway socket of an origin from `parseAddress`. */
/** The header the Webapp's REST routes read the session token from. */
export const sessionTokenHeader = "X-Hermes-Session-Token";

// Sources the Hermes desktop keeps out of its recents: background runs, not conversations.
const backgroundSources = ["acp", "cron", "kanban", "oneshot", "subagent", "tool"];

/** The conversations with at least one message, most recently active first, as the Hermes sidebar lists them. */
export function sessionsUrl(origin: string, limit: number): string {
  return `${origin}/api/sessions?limit=${limit}&offset=0&min_messages=1&archived=exclude&order=recent&exclude_sources=${backgroundSources.join(",")}`;
}

export function socketUrl(origin: string, token: string): string {
  const ws = origin.replace(/^http/, "ws");
  return `${ws}/api/ws?token=${encodeURIComponent(token)}`;
}
