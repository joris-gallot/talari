// The gateway's stored conversations, for the sidebar: the list and its pages, search, and the commands on a row.
import { batch, LayoutAnimation, reduceMotion, signal, Storage } from "nsh";
import { previewText } from "../gateway/attachments";
import { plainSnippet, type SessionSearchHit, type SessionShelf, type SessionSummary, sessionPageSize } from "../gateway/protocol";
import { RestError, type SessionsApi } from "../gateway/sessions-api";
import { duration, layoutMove } from "../ui/motion";
import { gatewayApi, onGatewayEvent, onGatewayForgotten, onGatewayReady } from "./connection";
import { onProfilesLoaded, profileList, profilesShown } from "./profiles";

export type ListState = "idle" | "loading" | "ready" | "failed";
export type SearchState = "idle" | "searching" | "done" | "failed";

/** A row of search results: the conversation, and the text that matched when the gateway found it by content. */
export interface SearchResult {
  session: SessionSummary;
  snippet: string | null;
}

const sessions = signal<SessionSummary[]>([]);
const listState = signal<ListState>("idle");
const total = signal(0);
const loadingMore = signal(false);
const query = signal("");
const hits = signal<SearchResult[] | null>(null);
const searchState = signal<SearchState>("idle");
const actionError = signal<string | null>(null);
const archived = signal<SessionSummary[]>([]);
const archivedTotal = signal(0);
const archivedOpen = signal(false);
// "idle" until the section is first opened: only the count loads before.
const archivedState = signal<ListState>("idle");
// The conversation archived last, while its Undo is offered.
const undoable = signal<SessionSummary | null>(null);
// The one profile the sidebar shows, `null` for all of them.
const filter = signal<string | null>(null);
let undoTimer: number | undefined;

// Started here and not listed yet: the list skips a conversation until its first message is stored.
const unlisted = new Map<string, SessionSummary>();
// Writes in flight, applied over every list that loads meanwhile.
const leaving = new Set<string>();
const renaming = new Map<string, string>();
const leavingListeners = new Set<(id: string, reason: LeaveReason) => Promise<void> | void>();
const renamedListeners = new Set<(id: string, title: string) => void>();
const restoredListeners = new Set<(id: string) => void>();
let revision = 0;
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

/** Narrows the sidebar to one profile's conversations (`null`: every profile's), kept for the next launch. */
export function setProfileFilter(name: string | null) {
  if (name === filter()) return;
  filter.set(name);
  void Storage.setItem(filterKey, name ?? "").catch(() => {});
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
    batch(() => {
      sessions.update((previous) => withUnlisted(mergeFirstPage(pending(page.sessions), listedOnly(previous), sessionPageSize)));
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
        archived.update((previous) => mergeFirstPage(pending(page.sessions), previous, sessionPageSize));
        archivedState.set("ready");
      }
      archivedTotal.set(page.total);
    });
  } catch {
    if (mine === archivedRevision && rows && archivedState() !== "ready") archivedState.set("failed");
  }
}

/** The conversation with this id among those loaded: listed, archived or found by search. */
export function findSession(id: string): SessionSummary | undefined {
  return sessions().find((s) => s.id === id) ?? archived().find((s) => s.id === id) ?? hits()?.find((hit) => hit.session.id === id)?.session;
}

/** Puts a conversation the user just started at the top, before the list includes it. */
export function addSession(session: SessionSummary) {
  const only = filter();
  if (only && session.profile && session.profile !== only) return;
  unlisted.set(session.id, session);
  sessions.update((list) => [session, ...list.filter((s) => s.id !== session.id)]);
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
  const scopes = filter() ? [filter()] : profilesShown() ? profileList().map((row) => row.name) : [null];
  searchTimer = setTimeout(async () => {
    const answers = await Promise.allSettled(
      scopes.map(async (profile) => {
        const result = await api(profile)!.search(trimmed);
        return result.results.filter((hit) => !leaving.has(hit.session_id)).map((hit) => fromHit(hit, profile));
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
export function onSessionLeaving(listener: (id: string, reason: LeaveReason) => Promise<void> | void): () => void {
  leavingListeners.add(listener);
  return () => leavingListeners.delete(listener);
}

/** Hears each rename the gateway accepted. */
export function onSessionRenamed(listener: (id: string, title: string) => void): () => void {
  renamedListeners.add(listener);
  return () => renamedListeners.delete(listener);
}

/** Renames a conversation, showing the new title at once; it goes back if the gateway refuses it. */
export async function renameSession(session: SessionSummary, title: string): Promise<void> {
  const client = api(session.profile);
  const next = title.trim();
  if (!client || !next || next === sessionTitle(session)) return;
  const previous = session.title ?? null;
  actionError.set(null);
  renaming.set(session.id, next);
  retitle(session.id, next);
  try {
    await client.rename(session.id, next);
    for (const listener of renamedListeners) listener(session.id, next);
  } catch (error) {
    retitle(session.id, previous);
    actionError.set(failure("rename", session, error));
  } finally {
    renaming.delete(session.id);
  }
}

/** Archives a conversation: it leaves the list at once, and comes back if the gateway refuses. */
export function archiveSession(session: SessionSummary): Promise<void> {
  return removeSession(session, "archive", (client) => client.setArchived(session.id, true));
}

/** Deletes a conversation and its messages from the gateway. Ask the user first: it cannot be undone. */
export function deleteSession(session: SessionSummary): Promise<void> {
  return removeSession(session, "delete", (client) => client.remove(session.id));
}

/** Hears each conversation brought back from the archive. */
export function onSessionRestored(listener: (id: string) => void): () => void {
  restoredListeners.add(listener);
  return () => restoredListeners.delete(listener);
}

/** Takes back the last archive while its notice shows. */
export function undoArchive() {
  const session = undoable();
  if (!session) return;
  dropUndo();
  void unarchiveSession({ ...session, archived: true });
}

/** Brings an archived conversation back among the dated groups at once; it returns to the archive if the gateway refuses. */
export async function unarchiveSession(session: SessionSummary): Promise<void> {
  const client = api(session.profile);
  if (!client || leaving.has(session.id)) return;
  actionError.set(null);
  if (undoable()?.id === session.id) dropUndo();
  leaving.add(session.id);
  const index = archived().findIndex((s) => s.id === session.id);
  const restored: SessionSummary = { ...session, archived: false };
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
    for (const listener of restoredListeners) listener(session.id);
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

async function removeSession(session: SessionSummary, reason: LeaveReason, write: (client: SessionsApi) => Promise<unknown>) {
  const client = api(session.profile);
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
    for (const listener of leavingListeners) await listener(session.id, reason);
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

/** A conversation's title, or a fallback from its first words. */
export function sessionTitle(session: SessionSummary): string {
  return session.title?.trim() || previewText(session.preview ?? "").slice(0, 60) || "New conversation";
}

/** When the conversation was last active, in epoch milliseconds (0 when unknown). */
export const lastActive = (session: SessionSummary) => (session.last_active || session.started_at || 0) * 1000;

/**
 * The first page just loaded, then the older pages already loaded. An older row missing from the new first page while
 * more recent than its last row was deleted or archived elsewhere, and goes.
 */
export function mergeFirstPage(page: readonly SessionSummary[], previous: readonly SessionSummary[], pageSize: number): SessionSummary[] {
  if (page.length < pageSize) return [...page];
  const ids = new Set(page.map((s) => s.id));
  const boundary = lastActive(page[page.length - 1]);
  return [...page, ...previous.filter((s) => !ids.has(s.id) && lastActive(s) <= boundary)];
}

/** The list with a later page after it; a row that moved up between the two loads stays where it is. */
export function appendPage(current: readonly SessionSummary[], page: readonly SessionSummary[]): SessionSummary[] {
  const ids = new Set(current.map((s) => s.id));
  return [...current, ...page.filter((s) => !ids.has(s.id))];
}

/**
 * The list with a conversation in its place by last activity, most recent first. Past the last loaded row of a list with
 * more pages it is left to the page that holds it: listing it early would shift the next page's offset.
 */
export function insertByActivity(list: readonly SessionSummary[], session: SessionSummary, complete: boolean): SessionSummary[] {
  const rest = list.filter((s) => s.id !== session.id);
  const at = rest.findIndex((s) => lastActive(s) < lastActive(session));
  if (at < 0 && !complete) return rest;
  return insertAt(rest, at < 0 ? rest.length : at, session);
}

/** Ranked hits first (a listed conversation stands for its hit: its title is the freshest), then listed matches. */
export function mergeSearchResults(listed: readonly SessionSummary[], text: string, ranked: readonly SearchResult[] | null): SearchResult[] {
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

function fromHit(hit: SessionSearchHit, profile: string | null): SearchResult {
  const snippet = plainSnippet(hit.snippet ?? "");
  return {
    session: {
      id: hit.session_id,
      profile,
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

type Action = LeaveReason | "rename" | "unarchive";

const actionVerb: Record<Action, string> = {
  rename: "rename",
  archive: "archive",
  unarchive: "unarchive",
  delete: "delete",
};

// The gateway's refusals a user can act on; anything else reads as the plain failure.
const refusalReason: Record<string, string> = {
  session_busy: "it is running a turn",
  revision_conflict: "it changed elsewhere, try again",
  stale_generation: "it changed elsewhere, try again",
  not_found: "it no longer exists",
  storage_unavailable: "the gateway's storage is busy",
};

function failure(action: Action, session: SessionSummary, error: unknown): string {
  const detail = error instanceof RestError && error.detail ? refusalReason[error.detail] : undefined;
  return `Could not ${actionVerb[action]} “${sessionTitle(session)}”${detail ? `: ${detail}` : "."}`;
}

const api = (profile: string | null = null) => gatewayApi(profile ?? null);

/** A page of the sidebar's list: across profiles (or the filter's one) where the gateway lists them so. */
async function listPage(client: SessionsApi, offset: number, shelf: SessionShelf, limit = sessionPageSize) {
  if (!acrossUnsupported) {
    try {
      return await client.listAcross(offset, shelf, filter(), limit);
    } catch (error) {
      if (!(error instanceof RestError && error.status === 404)) throw error;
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
  const apply = (s: SessionSummary) => (s.id === id ? { ...s, title } : s);
  batch(() => {
    sessions.update((list) => list.map(apply));
    archived.update((list) => list.map(apply));
    hits.update((list) => list?.map((hit) => ({ ...hit, session: apply(hit.session) })) ?? null);
  });
}

/** A loaded page, with the writes in flight applied over it. */
function pending(page: readonly SessionSummary[]): SessionSummary[] {
  return page.filter((s) => !leaving.has(s.id)).map((s) => (renaming.has(s.id) ? { ...s, title: renaming.get(s.id)! } : s));
}

function listedOnly(list: readonly SessionSummary[]) {
  return list.filter((s) => !unlisted.has(s.id));
}

function listedCount(list: readonly SessionSummary[]) {
  return listedOnly(list).length;
}

function withUnlisted(listed: SessionSummary[]): SessionSummary[] {
  for (const session of listed) unlisted.delete(session.id);
  return [...unlisted.values(), ...listed];
}

function insertAt<T>(list: readonly T[], index: number, item: T): T[] {
  const at = Math.min(index, list.length);
  return [...list.slice(0, at), item, ...list.slice(at)];
}

function offerUndo(session: SessionSummary) {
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
  if (!reduceMotion()) LayoutAnimation.configureNext(LayoutAnimation.create(duration.base, "easeInEaseOut", "opacity"));
}

/** Rows leaving or coming back: the rows around them glide into place. */
function animateLayout() {
  if (!reduceMotion()) LayoutAnimation.configureNext(layoutMove);
}

// The Archived section opens as the user left it.
void Storage.getItem(archivedOpenKey)
  .then((saved) => {
    if (saved !== "open" || archivedOpen()) return;
    archivedOpen.set(true);
    if (api()) void refreshArchived();
  })
  .catch(() => {});

// The sidebar shows the profile it was filtered to last.
const savedFilter = Storage.getItem(filterKey)
  .then((saved) => {
    if (saved && filter() === null) filter.set(saved);
  })
  .catch(() => {});

onGatewayReady(() => {
  acrossUnsupported = false;
  void savedFilter.then(() => refreshSessions());
});
// Another gateway's conversations and profiles are not this one's: the lists start over, on every profile.
onGatewayForgotten(() => {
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
});
// A filter on a profile the gateway no longer has shows them all again.
onProfilesLoaded((rows) => {
  const only = filter();
  if (only && !rows.some((row) => row.name === only)) setProfileFilter(null);
});
onGatewayEvent((event) => {
  if (event.type === "session.title" || event.type === "message.complete") void refreshSessions();
});
