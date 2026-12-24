// The gateway's stored conversations, for the sidebar.
import { signal } from "nsh";
import { type SessionListResult, type SessionSummary, sessionsUrl, sessionTokenHeader } from "../gateway/protocol";
import { connectionSettings, onGatewayEvent, onGatewayReady } from "./connection";

export type ListState = "idle" | "loading" | "ready" | "failed";

const sessions = signal<SessionSummary[]>([]);
const listState = signal<ListState>("idle");
// Started here and not listed yet: the list skips a conversation until its first message is stored.
const unlisted = new Map<string, SessionSummary>();
let revision = 0;

/** The stored conversations, most recently active first (tracked where it is read). */
export const allSessions = () => sessions();

/** Whether the list loaded (tracked where it is read). */
export const sessionListState = () => listState();

/** Loads the list again; a slower, older load never replaces a newer one. */
export async function refreshSessions() {
  const settings = connectionSettings();
  if (!settings) return;
  const mine = ++revision;
  if (!sessions().length) listState.set("loading");
  try {
    const response = await fetch(sessionsUrl(settings.origin, 100), { headers: { [sessionTokenHeader]: settings.token } });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const result = (await response.json()) as SessionListResult;
    if (mine !== revision) return;
    sessions.set(withUnlisted(result.sessions));
    listState.set("ready");
  } catch {
    if (mine === revision) listState.set("failed");
  }
}

function withUnlisted(listed: SessionSummary[]): SessionSummary[] {
  for (const session of listed) unlisted.delete(session.id);
  return [...unlisted.values(), ...listed];
}

/** Puts a conversation the user just started at the top, before the list includes it. */
export function addSession(session: SessionSummary) {
  unlisted.set(session.id, session);
  sessions.update((list) => [session, ...list.filter((s) => s.id !== session.id)]);
}

/** A conversation's title, or a fallback from its first words. */
export function sessionTitle(session: SessionSummary): string {
  return session.title?.trim() || session.preview?.trim().slice(0, 60) || "New conversation";
}

/** When the conversation was last active, in epoch milliseconds (0 when unknown). */
export const lastActive = (session: SessionSummary) => (session.last_active || session.started_at || 0) * 1000;

const minute = 60_000;
const hour = 60 * minute;
const day = 24 * hour;

/** A compact age for a row: `now`, `5m`, `3h`, `2d`, `3w`, `4mo`, `1y`. */
export function ageLabel(at: number, now: number): string {
  const elapsed = Math.max(0, now - at);
  if (elapsed < minute) return "now";
  if (elapsed < hour) return `${Math.floor(elapsed / minute)}m`;
  if (elapsed < day) return `${Math.floor(elapsed / hour)}h`;
  if (elapsed < 7 * day) return `${Math.floor(elapsed / day)}d`;
  if (elapsed < 30 * day) return `${Math.floor(elapsed / (7 * day))}w`;
  if (elapsed < 365 * day) return `${Math.floor(elapsed / (30 * day))}mo`;
  return `${Math.floor(elapsed / (365 * day))}y`;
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
  const at = lastActive(session);
  if (at >= startOfToday.getTime()) return "today";
  if (at >= startOfToday.getTime() - day) return "yesterday";
  if (at >= startOfToday.getTime() - 7 * day) return "week";
  return "older";
}

onGatewayReady(() => void refreshSessions());
onGatewayEvent((event) => {
  if (event.type === "session.title" || event.type === "message.complete") void refreshSessions();
});
