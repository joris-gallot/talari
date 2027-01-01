// The gateway's stored conversations, for the sidebar: the list and its pages, search, and the commands on a row.
import { batch, LayoutAnimation, signal, Storage } from "nsh";
import { type Agent, gatewayOf, profileOf } from "../gateway/agent";
import {
  appendPage,
  insertAt,
  insertByActivity,
  interleave,
  type ListedSession,
  mergeFirstPage,
  mergeSearchResults,
  type SearchResult,
  searchResultOf,
  sessionTitle,
  unreadProfiles,
} from "../gateway/sessions";
import { codeOf, refusalClause, refusalOf } from "../gateway/errors";
import { type GatewayRest, type SessionShelf, sessionPageSize } from "../gateway/rest";
import { animateLayout, duration } from "../ui/motion";
import { agentApi, agentOf, agentOn, gatewayApi, gatewayId, onGatewayEvent, onGatewayReady, onGatewayShown } from "./connection";
import type { LoadPhase } from "./keyed";
import { onProfilesLoaded, profileList, profilesShown } from "./profiles";
import { emitter } from "./emitter";

export type ListState = "idle" | LoadPhase;
export type SearchState = "idle" | "searching" | "done" | "failed";

const sessions = signal<ListedSession[]>([]);
const listState = signal<ListState>("idle");
const total = signal(0);
const loadingMore = signal(false);
const query = signal("");
const hits = signal<SearchResult[] | null>(null);
const searchState = signal<SearchState>("idle");
const actionError = signal<string | null>(null);
const archived = signal<ListedSession[]>([]);
const archivedTotal = signal(0);
const archivedOpen = signal(false);
// "idle" until the section is first opened: only the count loads before.
const archivedState = signal<ListState>("idle");
// The conversation archived last, while its Undo is offered.
const undoable = signal<ListedSession | null>(null);
// The one profile the sidebar shows, `null` for all of them.
const filter = signal<Agent | null>(null);
let undoTimer: number | undefined;

// Started here and not listed yet: the list skips a conversation until its first message is stored.
const unlisted = new Map<string, ListedSession>();
// Writes in flight, applied over every list that loads meanwhile.
const leaving = new Set<string>();
const renaming = new Map<string, string>();
const sessionLeaving = emitter<[id: string, reason: LeaveReason], Promise<void> | void>();
const sessionRenamed = emitter<[id: string, title: string]>();
const sessionRestored = emitter<[id: string]>();
let revision = 0;
// The conversations marked read or unread here, with the list's revision then: a list read before says so too late.
const readMarks = new Map<string, { read: boolean; at: number }>();
const reading = new Set<string>();
let archivedRevision = 0;
let searchRevision = 0;
let searchTimer: number | undefined;
// The gateway has no list across profiles (before them): the list is its own profile's.
let acrossUnsupported = false;

const searchDelayMs = 200;
const undoMs = 8_000;
const archivedOpenKey = "talari.archived-open";
const filterKey = "talari.profile-filter";

/** The stored conversations, most recently active first (tracked where it is read). */
export const allSessions = () => sessions();

/** Whether the list loaded (tracked where it is read). */
export const sessionListState = () => listState();

/** Whether the gateway has older conversations than those listed (tracked where it is read). */
export const hasMoreSessions = () => listedCount(sessions()) < total();

const hasMoreArchived = () => archived().length < archivedTotal();

/** Whether the next page is loading, of the list or of the archived section (tracked where it is read). */
export const loadingMoreSessions = () => loadingMore();

/** The archived conversations loaded so far, most recently active first (tracked where it is read). */
export const archivedSessions = () => archived();

/** How many conversations the gateway keeps archived (tracked where it is read). */
export const archivedCount = () => archivedTotal();

/** Whether the sidebar's Archived section is open (tracked where it is read). */
export const archivedSectionOpen = () => archivedOpen();

/** The conversation just archived, while its archive can be undone (tracked where it is read). */
export const archiveToUndo = () => undoable();

/** Whether the archived conversations loaded (tracked where it is read). */
export const archivedListState = () => archivedState();

/** What the sidebar searches for, as typed (tracked where it is read). */
export const searchQuery = () => query();

/** Where the gateway's search stands (tracked where it is read). */
export const sessionSearchState = () => searchState();

/** Why the last command on a conversation failed, until the next one (tracked where it is read). */
export const sessionActionError = () => actionError();

/** The one profile the sidebar lists, `null` for all of them (tracked where it is read). */
export const profileFilter = () => filter();

/** Narrows the sidebar to one agent's conversations (`null`: every agent's), kept for the next launch. */
export function setProfileFilter(agent: Agent | null) {
  if (agent === filter()) return;
  filter.set(agent);
  void Storage.setItem(filterKey, agent ?? "").catch(() => {});
  restartLists();
  void refreshSessions();
  if (query().trim()) setSearchQuery(query());
}

/** The search's results: the gateway's ranked hits once they came, then the listed conversations that match and it did not return. */
export function searchResults(): SearchResult[] {
  const text = query().trim();
  return text ? mergeSearchResults(sessions(), text, hits()) : [];
}

/** Loads the first page again, keeping the older pages already loaded; a slower, older load never replaces a newer one. */
export async function refreshSessions() {
  const client = api();
  if (!client) return;
  const mine = ++revision;
  void refreshArchived();
  if (!sessions().length) listState.set("loading");
  try {
    const page = await listPage(client, 0, "listed");
    if (mine !== revision) return;
    for (const [id, mark] of readMarks) if (mark.at < mine) readMarks.delete(id);
    const rows = page.sessions.map((row) => {
      const mark = readMarks.get(row.id);
      return mark ? withRead(row, mark.read) : row;
    });
    batch(() => {
      sessions.update((previous) => withUnlisted(mergeFirstPage(pending(rows), listedOnly(previous), sessionPageSize, unreadProfiles(page))));
      total.set(page.total);
      listState.set("ready");
    });
  } catch {
    if (mine === revision) listState.set("failed");
  }
}

/** Loads the page after the listed conversations, then, once they all are and the section is open, after the archived ones. */
export async function loadMoreSessions() {
  const client = api();
  if (!client || loadingMore() || query().trim()) return;
  const shelf: SessionShelf | null = hasMoreSessions() ? "listed" : archivedOpen() && archivedState() === "ready" && hasMoreArchived() ? "archived" : null;
  if (!shelf) return;
  const mine = shelf === "listed" ? revision : archivedRevision;
  const stale = () => mine !== (shelf === "listed" ? revision : archivedRevision);
  loadingMore.set(true);
  try {
    const page = await listPage(client, shelf === "listed" ? listedCount(sessions()) : archived().length, shelf);
    // A refresh started meanwhile: the offset it was asked at may be stale.
    if (stale()) return;
    batch(() => {
      if (shelf === "listed") {
        sessions.update((current) => appendPage(current, pending(page.sessions)));
        total.set(page.total);
      } else {
        archived.update((current) => appendPage(current, pending(page.sessions)));
        archivedTotal.set(page.total);
      }
    });
  } catch {
    // The next scroll to the end asks again.
  } finally {
    loadingMore.set(false);
  }
}

/** Opens or closes the Archived section; the first opening loads its conversations. */
export function toggleArchivedSection() {
  animateLayout();
  const open = !archivedOpen();
  archivedOpen.set(open);
  void Storage.setItem(archivedOpenKey, open ? "open" : "closed").catch(() => {});
  if (open && archivedState() !== "ready") void refreshArchived();
}

/** Counts the archived conversations, and once the section was opened, loads their first page again too. */
export async function refreshArchived() {
  const client = api();
  if (!client) return;
  const mine = ++archivedRevision;
  const rows = archivedOpen() || archivedState() === "ready";
  if (rows && archivedState() !== "ready") archivedState.set("loading");
  try {
    const page = await listPage(client, 0, "archived", rows ? sessionPageSize : 1);
    if (mine !== archivedRevision) return;
    batch(() => {
      if (rows) {
        archived.update((previous) => mergeFirstPage(pending(page.sessions), previous, sessionPageSize, unreadProfiles(page)));
        archivedState.set("ready");
      }
      archivedTotal.set(page.total);
    });
  } catch {
    if (mine === archivedRevision && rows && archivedState() !== "ready") archivedState.set("failed");
  }
}

/** The conversation with this id among those loaded: listed, archived or found by search. */
export function findSession(id: string): ListedSession | undefined {
  return sessions().find((s) => s.id === id) ?? archived().find((s) => s.id === id) ?? hits()?.find((hit) => hit.session.id === id)?.session;
}

const withRead = (session: ListedSession, read: boolean): ListedSession =>
  read ? { ...session, unread: false, last_read_at: session.last_read_at || Date.now() / 1000 } : { ...session, unread: true, last_read_at: 0 };

/**
 * Marks a conversation read or unread on the gateway, for every device it serves: shown so here at once. One Hermes
 * never tracked (never read anywhere) starts to be, so a reply after it shows unread elsewhere too. `asked`: the user
 * chose it, and a refusal says so; the reads Talari marks on its own fail quietly, marked again as a list shows them.
 */
export async function setSessionRead(id: string, read: boolean, asked = false): Promise<void> {
  const session = findSession(id);
  const client = session && agentApi(session.agent);
  if (!session || !client || (reading.has(id) && !asked)) return;
  reading.add(id);
  readMarks.set(id, { read, at: revision });
  const shown = (list: ListedSession[]) => list.map((s) => (s.id === id ? withRead(s, read) : s));
  batch(() => {
    sessions.update(shown);
    archived.update(shown);
    if (asked) actionError.set(null);
  });
  try {
    await client.setRead(id, read);
  } catch (error) {
    readMarks.delete(id);
    if (!asked) return;
    const back = (list: ListedSession[]) => list.map((s) => (s.id === id ? { ...s, unread: session.unread, last_read_at: session.last_read_at } : s));
    batch(() => {
      sessions.update(back);
      archived.update(back);
      actionError.set(failure(read ? "mark as read" : "mark as unread", session, error));
    });
  } finally {
    reading.delete(id);
  }
}

/** Puts a conversation the user just started at the top, before the list includes it. */
export function addSession(session: ListedSession) {
  const only = filter();
  if (only && session.agent !== only) return;
  unlisted.set(session.id, session);
  animateLayout();
  sessions.update((list) => [session, ...list.filter((s) => s.id !== session.id)]);
}

/** Takes back a conversation put at the top whose first message did not go: the gateway does not list it. */
export function dropAddedSession(id: string) {
  if (!unlisted.delete(id)) return;
  animateLayout();
  sessions.update((list) => list.filter((s) => s.id !== id));
}

/** Searches as the user types: the listed conversations at once, the gateway's whole store a moment later. */
export function setSearchQuery(text: string) {
  clearTimeout(searchTimer);
  const mine = ++searchRevision;
  const trimmed = text.trim();
  batch(() => {
    query.set(text);
    hits.set(null);
    searchState.set(trimmed ? "searching" : "idle");
  });
  if (!trimmed || !api()) return;
  // Each profile has its own search: all of them are asked, their rankings interleaved.
  const only = filter();
  const scopes = only ? [only] : profilesShown() ? profileList().map((row) => row.agent) : [agentOf(null)];
  searchTimer = setTimeout(async () => {
    const answers = await Promise.allSettled(
      scopes.map(async (agent) => {
        const client = agentApi(agent);
        if (!client) throw new Error("offline");
        const result = await client.search(trimmed);
        return result.results.filter((hit) => !leaving.has(hit.session_id)).map((hit) => searchResultOf(hit, agent));
      }),
    );
    if (mine !== searchRevision) return;
    const found = answers.flatMap((answer) => (answer.status === "fulfilled" ? [answer.value] : []));
    batch(() => {
      if (found.length) hits.set(interleave(found));
      searchState.set(found.length ? "done" : "failed");
    });
  }, searchDelayMs);
}

export type LeaveReason = "archive" | "delete";

/** Runs before a conversation is archived or deleted, so the open conversation can let go of it first. */
export const onSessionLeaving = sessionLeaving.on;

/** Hears each rename the gateway accepted. */
export const onSessionRenamed = sessionRenamed.on;

/** Renames a conversation, showing the new title at once; it goes back if the gateway refuses it. */
export async function renameSession(session: ListedSession, title: string): Promise<void> {
  const client = agentApi(session.agent);
  const next = title.trim();
  if (!client || !next || next === sessionTitle(session)) return;
  const previous = session.title ?? null;
  actionError.set(null);
  renaming.set(session.id, next);
  retitle(session.id, next);
  try {
    await client.rename(session.id, next);
    sessionRenamed.emit(session.id, next);
  } catch (error) {
    retitle(session.id, previous);
    actionError.set(failure("rename", session, error));
  } finally {
    renaming.delete(session.id);
  }
}

/** Archives a conversation: it leaves the list at once, and comes back if the gateway refuses. */
export function archiveSession(session: ListedSession): Promise<void> {
  return removeSession(session, "archive", (client) => client.setArchived(session.id, true));
}

/** Deletes a conversation and its messages from the gateway. Ask the user first: it cannot be undone. */
export function deleteSession(session: ListedSession): Promise<void> {
  return removeSession(session, "delete", (client) => client.remove(session.id));
}

/** Hears each conversation brought back from the archive. */
export const onSessionRestored = sessionRestored.on;

/** Takes back the last archive while its notice shows. */
export function undoArchive() {
  const session = undoable();
  if (!session) return;
  dropUndo();
  void unarchiveSession({ ...session, archived: true });
}

/** Brings an archived conversation back among the dated groups at once; it returns to the archive if the gateway refuses. */
export async function unarchiveSession(session: ListedSession): Promise<void> {
  const client = agentApi(session.agent);
  if (!client || leaving.has(session.id)) return;
  actionError.set(null);
  if (undoable()?.id === session.id) dropUndo();
  leaving.add(session.id);
  const index = archived().findIndex((s) => s.id === session.id);
  const restored: ListedSession = { ...session, archived: false };
  animateLayout();
  batch(() => {
    archived.update((list) => list.filter((s) => s.id !== session.id));
    markArchived(session.id, false);
  });
  try {
    await client.setArchived(session.id, false);
    const complete = !hasMoreSessions();
    animateLayout();
    batch(() => {
      sessions.update((list) => insertByActivity(list, restored, complete));
      total.update((n) => n + 1);
      archivedTotal.update((n) => Math.max(0, n - 1));
    });
    sessionRestored.emit(session.id);
  } catch (error) {
    animateLayout();
    batch(() => {
      if (index >= 0) archived.update((list) => insertAt(list, index, session));
      markArchived(session.id, true);
    });
    actionError.set(failure("unarchive", session, error));
  } finally {
    leaving.delete(session.id);
  }
  void refreshSessions();
}

/** Hides the last failure. */
export function dismissSessionError() {
  actionError.set(null);
}

async function removeSession(session: ListedSession, reason: LeaveReason, write: (client: GatewayRest) => Promise<unknown>) {
  const client = agentApi(session.agent);
  if (!client || leaving.has(session.id)) return;
  actionError.set(null);
  if (undoable()?.id === session.id) dropUndo();
  leaving.add(session.id);
  const listIndex = sessions().findIndex((s) => s.id === session.id);
  const archivedIndex = archived().findIndex((s) => s.id === session.id);
  const hitIndex = hits()?.findIndex((hit) => hit.session.id === session.id) ?? -1;
  const hit = hitIndex >= 0 ? hits()![hitIndex] : null;
  animateLayout();
  batch(() => {
    sessions.update((list) => list.filter((s) => s.id !== session.id));
    archived.update((list) => list.filter((s) => s.id !== session.id));
    hits.update((list) => list?.filter((h) => h.session.id !== session.id) ?? null);
  });
  try {
    await sessionLeaving.emitInTurn(session.id, reason);
    await write(client);
    const wasListed = !unlisted.delete(session.id);
    const archiveComplete = !hasMoreArchived();
    batch(() => {
      if (session.archived) archivedTotal.update((n) => Math.max(0, n - 1));
      else if (wasListed) total.update((n) => Math.max(0, n - 1));
      if (reason === "archive" && !session.archived) {
        archivedTotal.update((n) => n + 1);
        if (archivedState() === "ready") archived.update((list) => insertByActivity(list, { ...session, archived: true }, archiveComplete));
      }
    });
    if (reason === "archive" && !session.archived) offerUndo(session);
  } catch (error) {
    animateLayout();
    batch(() => {
      if (listIndex >= 0) sessions.update((list) => insertAt(list, listIndex, session));
      if (archivedIndex >= 0) archived.update((list) => insertAt(list, archivedIndex, session));
      if (hit) hits.update((list) => (list ? insertAt(list, hitIndex, hit) : list));
    });
    actionError.set(failure(reason, session, error));
  } finally {
    leaving.delete(session.id);
  }
}

type Action = LeaveReason | "rename" | "unarchive" | "mark as read" | "mark as unread";

// The gateway's refusals a user can act on; anything else reads as the plain failure.
const refusalReason: Record<string, string> = {
  session_busy: "it is running a turn",
  revision_conflict: "it changed elsewhere, try again",
  stale_generation: "it changed elsewhere, try again",
  not_found: "it no longer exists",
  storage_unavailable: "the gateway's storage is busy",
};

function failure(action: Action, session: ListedSession, error: unknown): string {
  const detail = refusalClause(error, "", refusalReason);
  return `Could not ${action} “${sessionTitle(session)}”${detail ? `: ${detail}` : "."}`;
}

const api = () => gatewayApi();

/** A page of the sidebar's list: across profiles (or the filter's one) where the gateway lists them so. */
async function listPage(client: GatewayRest, offset: number, shelf: SessionShelf, limit = sessionPageSize) {
  const at = gatewayId() ?? "";
  const page = await listedPage(client, offset, shelf, limit);
  // A row as the sidebar keeps it: with its agent, its own profile's, else the one the socket serves.
  return { ...page, sessions: page.sessions.map((session): ListedSession => ({ ...session, agent: agentOn(at, session.profile) })) };
}

async function listedPage(client: GatewayRest, offset: number, shelf: SessionShelf, limit: number) {
  if (!acrossUnsupported) {
    try {
      const only = filter();
      return await client.listAcross(offset, shelf, only && profileOf(only), limit);
    } catch (error) {
      // An older gateway has no such route (FastAPI's bare "Not Found"); a 404 naming a profile is about the filter.
      const reason = refusalOf(error);
      if (codeOf(error) !== 404 || (reason !== null && reason !== "Not Found")) throw error;
      acrossUnsupported = true;
    }
  }
  return client.list(offset, shelf, limit);
}

/** The lists start over, and loads still in flight are dropped; the search's text stays. */
function restartLists() {
  revision++;
  archivedRevision++;
  searchRevision++;
  clearTimeout(searchTimer);
  unlisted.clear();
  batch(() => {
    sessions.set([]);
    total.set(0);
    listState.set("loading");
    hits.set(null);
    searchState.set("idle");
    archived.set([]);
    archivedTotal.set(0);
    archivedState.set("idle");
  });
}

function markArchived(id: string, value: boolean) {
  hits.update((list) => list?.map((hit) => (hit.session.id === id ? { ...hit, session: { ...hit.session, archived: value } } : hit)) ?? null);
}

function retitle(id: string, title: string | null) {
  const apply = (s: ListedSession) => (s.id === id ? { ...s, title } : s);
  batch(() => {
    sessions.update((list) => list.map(apply));
    archived.update((list) => list.map(apply));
    hits.update((list) => list?.map((hit) => ({ ...hit, session: apply(hit.session) })) ?? null);
  });
}

/** A loaded page, with the writes in flight applied over it. */
function pending(page: readonly ListedSession[]): ListedSession[] {
  return page.filter((s) => !leaving.has(s.id)).map((s) => (renaming.has(s.id) ? { ...s, title: renaming.get(s.id)! } : s));
}

function listedOnly(list: readonly ListedSession[]) {
  return list.filter((s) => !unlisted.has(s.id));
}

function listedCount(list: readonly ListedSession[]) {
  return listedOnly(list).length;
}

function withUnlisted(listed: ListedSession[]): ListedSession[] {
  for (const session of listed) unlisted.delete(session.id);
  return [...unlisted.values(), ...listed];
}

function offerUndo(session: ListedSession) {
  clearTimeout(undoTimer);
  fadeNotice();
  undoable.set(session);
  undoTimer = setTimeout(dropUndo, undoMs);
}

function dropUndo() {
  clearTimeout(undoTimer);
  if (!undoable()) return;
  fadeNotice();
  undoable.set(null);
}

/** The undo notice comes and goes fading, and the list above it gives it room in the same motion. */
function fadeNotice() {
  animateLayout(LayoutAnimation.create(duration.base, "easeInEaseOut", "opacity"));
}

// The Archived section opens as the user left it.
void Storage.getItem(archivedOpenKey)
  .then((saved) => {
    if (saved !== "open" || archivedOpen()) return;
    archivedOpen.set(true);
    if (api()) void refreshArchived();
  })
  .catch(() => {});

// The sidebar shows the agent it was filtered to last, once: versions before several gateways kept a bare profile,
// the shown gateway's.
let savedFilter: Promise<string | null> | null = Storage.getItem(filterKey).catch(() => null);

onGatewayReady((gateway) => {
  if (gateway !== gatewayId()) return;
  acrossUnsupported = false;
  const saved = savedFilter;
  savedFilter = null;
  if (!saved) return void refreshSessions();
  void saved.then((name) => {
    const agent = name && (name.includes("@") ? (name as Agent) : agentOn(gateway, name));
    if (agent && gatewayOf(agent) === gatewayId() && filter() === null) filter.set(agent);
    return refreshSessions();
  });
});
// Another gateway's conversations and profiles are not this one's: the lists start over, on every profile.
onGatewayShown((gateway) => {
  acrossUnsupported = false;
  restartLists();
  leaving.clear();
  renaming.clear();
  clearTimeout(undoTimer);
  batch(() => {
    listState.set("idle");
    query.set("");
    actionError.set(null);
    undoable.set(null);
    filter.set(null);
  });
  void Storage.removeItem(filterKey).catch(() => {});
  if (gateway !== null) void refreshSessions();
});
// A filter on a profile the gateway no longer has shows them all again.
onProfilesLoaded((rows, gateway) => {
  const only = filter();
  if (only && gatewayOf(only) === gateway && !rows.some((row) => row.agent === only)) setProfileFilter(null);
});
onGatewayEvent((event, gateway) => {
  if (gateway !== gatewayId()) return;
  if (event.type === "session.title" || event.type === "message.complete") void refreshSessions();
});
