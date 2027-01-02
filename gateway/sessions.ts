// The gateway's stored conversations as the sidebar lists them: titles, pages merged, search results, ages and date
// groups. Pure functions.
import { type Agent, gatewayOf, profileOf } from "./agent";
import { previewText } from "./attachments";
import { type InboxRun, inboxShown } from "./inbox";
import { isRecord, text } from "./decode";
import type { SessionListResult, SessionSearchHit, SessionSummary } from "./protocol";
import { defaultProfileId } from "./profiles";

/**
 * A stored conversation and the profile it lives on, fixed once created: what opens it again, as its id alone does not
 * say whom to ask. `profile` is `null` on a gateway without profiles.
 */
/** A conversation of the sidebar's list, with the agent it is with. */
export type ListedSession = SessionSummary & { agent: Agent };

/** A gateway's agents all together, as the sidebar's filter names them: `@gateway`, an agent without its profile. */
export type GatewayScope = `@${string}`;

/** What the sidebar lists: one agent's conversations, one gateway's agents', or `null`, every agent's. */
export type ListScope = Agent | GatewayScope | null;

/** The scope of the gateway `id`'s agents. */
export const gatewayScope = (id: string): GatewayScope => `@${id}`;

/** The one agent a scope lists, `null` for a gateway's or every one. */
export const scopeAgent = (scope: ListScope): Agent | null => (scope && !scope.startsWith("@") ? (scope as Agent) : null);

/** The one gateway a scope lists, `null` for every one. */
export const scopeGateway = (scope: ListScope): string | null => (scope ? scope.slice(scope.indexOf("@") + 1) : null);

/** Whether an agent's conversations are in a scope. */
export const inScope = (scope: ListScope, agent: Agent): boolean =>
  !scope || (scopeAgent(scope) ? agent === scope : gatewayOf(agent) === scopeGateway(scope));

export interface ConversationRef {
  id: string;
  agent: Agent;
}

/** A search hit's text without the gateway's match markers. */
export function plainSnippet(snippet: string): string {
  return snippet.replaceAll(">>>", "").replaceAll("<<<", "").replace(/\s+/g, " ").trim();
}

/** A row of search results: the conversation, and the text that matched when the gateway found it by content. */
export interface SearchResult {
  session: ListedSession;
  snippet: string | null;
}

/** A conversation's title, or a fallback from its first words. */
export function sessionTitle(session: SessionSummary): string {
  return session.title?.trim() || previewText(session.preview ?? "").slice(0, 60) || "New conversation";
}

/** When the conversation was last active, in epoch milliseconds (0 when unknown). */
export const lastActive = (session: SessionSummary) => (session.last_active || session.started_at || 0) * 1000;

/** The profiles a list could not read (their store missing, locked or broken), whose rows it left out. */
export function unreadProfiles(result: SessionListResult): Set<string> {
  const errors = Array.isArray(result.errors) ? result.errors : [];
  return new Set(errors.filter(isRecord).map((error) => text(error.profile) || defaultProfileId));
}

/**
 * The first page just loaded, then the older pages already loaded. An older row missing from the new first page while
 * more recent than its last row was deleted or archived elsewhere, and goes; one of a profile the list could not read
 * (`unread`) stays in its place.
 */
export function mergeFirstPage(
  page: readonly ListedSession[],
  previous: readonly ListedSession[],
  pageSize: number,
  unread: ReadonlySet<string> = new Set(),
): ListedSession[] {
  const complete = page.length < pageSize;
  const ids = new Set(page.map((s) => s.id));
  const boundary = complete ? 0 : lastActive(page[page.length - 1]);
  const merged = complete ? [...page] : [...page, ...previous.filter((s) => !ids.has(s.id) && lastActive(s) <= boundary)];
  // Older ones are already in, with the pages after it.
  const kept = previous.filter((s) => !ids.has(s.id) && unread.has(s.profile || defaultProfileId) && lastActive(s) > boundary);
  return kept.reduce((list, s) => insertByActivity(list, s, complete), merged);
}

/**
 * Several gateways' lists as one, most recently active first, each list's own order kept; a conversation two of them
 * list (one Hermes kept under two addresses) shows once, as the first list has it.
 */
export function mergeLists(lists: readonly (readonly ListedSession[])[]): ListedSession[] {
  const at = lists.map(() => 0);
  const out: ListedSession[] = [];
  const seen = new Set<string>();
  for (;;) {
    let next = -1;
    lists.forEach((list, i) => {
      if (at[i]! < list.length && (next < 0 || lastActive(list[at[i]!]!) > lastActive(lists[next]![at[next]!]!))) next = i;
    });
    if (next < 0) return out;
    const session = lists[next]![at[next]!++]!;
    if (!seen.has(session.id)) {
      seen.add(session.id);
      out.push(session);
    }
  }
}

/**
 * A merged list without the rows whose place is not sure yet: a gateway's row older than the last one loaded of another
 * gateway with more pages, whose next page may hold newer ones. `frontiers`: those last rows' times, by gateway.
 */
export function settledRows(list: ListedSession[], frontiers: ReadonlyMap<string, number>): ListedSession[] {
  if (!frontiers.size) return list;
  return list.filter((session) => {
    const own = gatewayOf(session.agent);
    let boundary = 0;
    for (const [gateway, at] of frontiers) if (gateway !== own) boundary = Math.max(boundary, at);
    return lastActive(session) >= boundary;
  });
}

/** The list with a later page after it; a row that moved up between the two loads stays where it is. */
export function appendPage(current: readonly ListedSession[], page: readonly ListedSession[]): ListedSession[] {
  const ids = new Set(current.map((s) => s.id));
  return [...current, ...page.filter((s) => !ids.has(s.id))];
}

/**
 * The list with a conversation in its place by last activity, most recent first. Past the last loaded row of a list with
 * more pages it is left to the page that holds it: listing it early would shift the next page's offset.
 */
export function insertByActivity(list: readonly ListedSession[], session: ListedSession, complete: boolean): ListedSession[] {
  const rest = list.filter((s) => s.id !== session.id);
  const at = rest.findIndex((s) => lastActive(s) < lastActive(session));
  if (at < 0 && !complete) return rest;
  return insertAt(rest, at < 0 ? rest.length : at, session);
}

/** Ranked hits first (a listed conversation stands for its hit: its title is the freshest), then listed matches. */
export function mergeSearchResults(listed: readonly ListedSession[], text: string, ranked: readonly SearchResult[] | null): SearchResult[] {
  const needle = text.toLowerCase();
  const local = listed.filter((s) => sessionTitle(s).toLowerCase().includes(needle) || !!s.preview?.toLowerCase().includes(needle));
  if (!ranked) return local.map((session) => ({ session, snippet: null }));
  const byId = new Map(listed.map((s) => [s.id, s]));
  const out = ranked.map((hit) => ({ session: byId.get(hit.session.id) ?? hit.session, snippet: hit.snippet }));
  const seen = new Set(out.map((r) => r.session.id));
  for (const session of local) if (!seen.has(session.id)) out.push({ session, snippet: null });
  return out;
}

/** Rankings of several searches as one: the first hit of each, then the second of each, and so on, without repeats. */
export function interleave(rankings: readonly (readonly SearchResult[])[]): SearchResult[] {
  const out: SearchResult[] = [];
  const seen = new Set<string>();
  const longest = Math.max(0, ...rankings.map((ranking) => ranking.length));
  for (let rank = 0; rank < longest; rank++) {
    for (const ranking of rankings) {
      const hit = ranking[rank];
      if (hit && !seen.has(hit.session.id)) {
        seen.add(hit.session.id);
        out.push(hit);
      }
    }
  }
  return out;
}

/** A search hit of `agent`'s as a row of results; its snippet when it says more than the preview. */
export function searchResultOf(hit: SessionSearchHit, agent: Agent): SearchResult {
  const snippet = plainSnippet(hit.snippet ?? "");
  return {
    session: {
      id: hit.session_id,
      profile: profileOf(agent),
      agent,
      title: hit.title,
      preview: hit.preview,
      last_active: hit.last_active ?? hit.session_started,
      archived: hit.archived,
    },
    snippet: snippet && snippet !== hit.preview?.trim() ? snippet : null,
  };
}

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

/** A heading of the sidebar's list: the pinned conversations, then the others by date. */
export type SessionGroup = "pinned" | "today" | "yesterday" | "week" | "older";

export const sessionGroupLabel: Record<SessionGroup, string> = {
  pinned: "Pinned",
  today: "Today",
  yesterday: "Yesterday",
  week: "Previous 7 days",
  older: "Older",
};

/** Which date group a conversation falls in, from `now`. */
export function sessionGroup(session: SessionSummary, now: number): Exclude<SessionGroup, "pinned"> {
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const at = lastActive(session);
  if (at >= startOfToday.getTime()) return "today";
  if (at >= startOfToday.getTime() - day) return "yesterday";
  if (at >= startOfToday.getTime() - 7 * day) return "week";
  return "older";
}

/** The list with `item` at `index`, or at its end past it. */
export function insertAt<T>(list: readonly T[], index: number, item: T): T[] {
  const at = Math.min(index, list.length);
  return [...list.slice(0, at), item, ...list.slice(at)];
}

/** A row of the sidebar's list. */
export type SidebarRow =
  | { kind: "inbox"; id: string; count: number; unread: number }
  | { kind: "run"; id: string; run: InboxRun }
  | { kind: "inbox-more"; id: string; count: number }
  | { kind: "group"; id: string; group: SessionGroup }
  | { kind: "session"; id: string; session: ListedSession; snippet: string | null; markArchived: boolean }
  | { kind: "archived"; id: string }
  | { kind: "archived-status"; id: string; failed: boolean };

/** What the sidebar lists outside a search. */
export interface SidebarState {
  /** The listed conversations, most recently active first. */
  sessions: readonly ListedSession[];
  /** The pinned ones, most recently active first, however old: they show above the others, not in their date group. */
  pinned: readonly ListedSession[];
  now: number;
  /** The scheduled tasks' runs, newest first; `only` is the filter. */
  inbox: { runs: readonly InboxRun[]; only: ListScope; open: boolean; all: boolean };
  /** The Archived section, `null` until every listed conversation is loaded and some are archived. */
  archived: { open: boolean; state: "idle" | "loading" | "ready" | "failed"; sessions: readonly ListedSession[] } | null;
}

/** The list's rows: the Inbox, the pinned conversations, a header before each date group, then its conversations, then the Archived section. */
export function sidebarRows(state: SidebarState): SidebarRow[] {
  const out = inboxRows(state.inbox);
  if (state.pinned.length) out.push({ kind: "group", id: "group:pinned", group: "pinned" });
  for (const session of state.pinned) out.push({ kind: "session", id: session.id, session, snippet: null, markArchived: false });
  const pinned = new Set(state.pinned.map((s) => s.id));
  let previous: SessionGroup | null = null;
  for (const session of state.sessions) {
    if (pinned.has(session.id)) continue;
    const group = sessionGroup(session, state.now);
    if (group !== previous) out.push({ kind: "group", id: `group:${group}`, group });
    previous = group;
    out.push({ kind: "session", id: session.id, session, snippet: null, markArchived: false });
  }
  return [...out, ...archivedRows(state.archived, state.sessions)];
}

// The Inbox section, once the filter's agents have runs: its header, and while open, the newest runs or all of them.
function inboxRows(inbox: SidebarState["inbox"]): SidebarRow[] {
  const runs = inbox.runs.filter((run) => inScope(inbox.only, run.agent));
  if (!runs.length) return [];
  const out: SidebarRow[] = [{ kind: "inbox", id: "section:inbox", count: runs.length, unread: runs.filter((run) => run.unread).length }];
  if (!inbox.open) return out;
  const shown = inbox.all ? runs : runs.slice(0, inboxShown);
  for (const run of shown) out.push({ kind: "run", id: `run:${run.sessionId}`, run });
  if (shown.length < runs.length) out.push({ kind: "inbox-more", id: "section:inbox-more", count: runs.length - shown.length });
  return out;
}

// The Archived section: its header, and its rows while open, without those the listed ones already show.
function archivedRows(archived: SidebarState["archived"], listed: readonly ListedSession[]): SidebarRow[] {
  if (!archived) return [];
  const out: SidebarRow[] = [{ kind: "archived", id: "section:archived" }];
  if (!archived.open) return out;
  if (archived.state !== "ready") return [...out, { kind: "archived-status", id: "section:archived-status", failed: archived.state === "failed" }];
  const ids = new Set(listed.map((s) => s.id));
  for (const session of archived.sessions) {
    if (!ids.has(session.id)) out.push({ kind: "session", id: session.id, session, snippet: null, markArchived: false });
  }
  return out;
}

/** Search results stay in their rank, with no date groups; archived ones say so. */
export function resultRows(results: readonly SearchResult[]): SidebarRow[] {
  return results.map((result) => ({ kind: "session", id: result.session.id, session: result.session, snippet: result.snippet, markArchived: !!result.session.archived }));
}
