// The gateway's stored conversations, for the sidebar.
import { signal } from "nsh";
import type { SessionListResult, SessionSummary } from "../gateway/protocol";
import { gateway, onGatewayEvent, onGatewayReady } from "./connection";

export type ListState = "idle" | "loading" | "ready" | "failed";

const sessions = signal<SessionSummary[]>([]);
const listState = signal<ListState>("idle");
let revision = 0;

/** The stored conversations, most recent first (tracked where it is read). */
export const allSessions = () => sessions();

/** Whether the list loaded (tracked where it is read). */
export const sessionListState = () => listState();

/** Loads the list again; a slower, older load never replaces a newer one. */
export async function refreshSessions() {
  const client = gateway();
  if (!client) return;
  const mine = ++revision;
  if (!sessions().length) listState.set("loading");
  try {
    const result = await client.request<SessionListResult>("session.list", { scope: "stored", picker: true, limit: 100 });
    if (mine !== revision) return;
    sessions.set([...result.sessions].sort((a, b) => toMillis(lastActive(b)) - toMillis(lastActive(a))));
    listState.set("ready");
  } catch {
    if (mine === revision) listState.set("failed");
  }
}

/** Puts a conversation the user just started at the top, before the next refresh confirms it. */
export function addSession(session: SessionSummary) {
  sessions.update((list) => [session, ...list.filter((s) => s.session_id !== session.session_id)]);
}

/** A conversation's title, or a fallback from its first words. */
export function sessionTitle(session: SessionSummary): string {
  return session.title?.trim() || session.preview?.trim().slice(0, 60) || "New conversation";
}

export const lastActive = (session: SessionSummary) => session.last_active_at ?? session.started_at ?? null;

/** The gateway sends epoch seconds; milliseconds and ISO strings are read too. */
export function toMillis(value: number | string | null | undefined): number {
  if (value === null || value === undefined) return 0;
  if (typeof value === "number") return value < 1e12 ? value * 1000 : value;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? 0 : parsed;
}

export type SessionGroup = "today" | "yesterday" | "week" | "older";

export const sessionGroupLabel: Record<SessionGroup, string> = {
  today: "Today",
  yesterday: "Yesterday",
  week: "Previous 7 days",
  older: "Older",
};

/** Which date group a conversation falls in, from `now`. */
export function sessionGroup(session: SessionSummary, now: number): SessionGroup {
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const day = 86_400_000;
  const at = toMillis(lastActive(session));
  if (at >= startOfToday.getTime()) return "today";
  if (at >= startOfToday.getTime() - day) return "yesterday";
  if (at >= startOfToday.getTime() - 7 * day) return "week";
  return "older";
}

onGatewayReady(() => void refreshSessions());
onGatewayEvent((event) => {
  if (event.type === "session.title" || event.type === "message.complete") void refreshSessions();
});
