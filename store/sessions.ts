// The gateways' stored conversations, for the sidebar: every gateway's list merged, each with its own pages, search,
// and the commands on a row.
import { batch, computed, LayoutAnimation, type Signal, signal, Storage, untracked } from "nsh";
import { type Agent, gatewayOf, profileOf } from "../gateway/agent";
import {
  appendPage,
  inScope,
  insertAt,
  insertByActivity,
  interleave,
  lastActive,
  type ListedSession,
  type ListScope,
  mergeFirstPage,
  mergeLists,
  mergeSearchResults,
  scopeAgent,
  scopeGateway,
  type SearchResult,
  searchResultOf,
  sessionTitle,
  settledRows,
  unreadProfiles,
} from "../gateway/sessions";
import { codeOf, refusalClause, refusalOf } from "../gateway/errors";
import type { SessionSummary } from "../gateway/protocol";
import { type GatewayRest, type SessionShelf, sessionPageSize } from "../gateway/rest";
import { animateLayout, duration } from "../ui/motion";
import { agentApi, agentOn, connectionStateOf, firstConnecting, gatewayApi, gatewayIds, onDisconnected, onGatewayEvent, onGatewayForgotten, onGatewayReady } from "./connection";
import type { LoadPhase } from "./keyed";
import { gatewayAgents, onProfilesLoaded } from "./profiles";
import { emitter } from "./emitter";

export type ListState = "idle" | LoadPhase;
export type SearchState = "idle" | "searching" | "done" | "failed";

/** One gateway's share of a list: its rows loaded, how many it keeps, and whether they loaded. */
interface Part {
  rows: ListedSession[];
  total: number;
  state: ListState;
}
type Parts = Record<string, Part>;
const none: Part = { rows: [], total: 0, state: "idle" };

const listed = signal<Parts>({});
// The pinned conversations, by gateway, most recently active first: all of them, as the first page of its list holds them.
const pins = signal<Record<string, ListedSession[]>>({});
// The archived conversations, by gateway; a part's state stays "idle" until the section is first opened: only the
// count loads before.
const shelved = signal<Parts>({});
const loadingMore = signal(false);
const query = signal("");
const hits = signal<SearchResult[] | null>(null);
const searchState = signal<SearchState>("idle");
const actionError = signal<string | null>(null);
const archivedOpen = signal(false);
// The conversation archived last, while its Undo is offered.
const undoable = signal<ListedSession | null>(null);
// The one agent the sidebar shows, or one gateway's agents, `null` for all of them.
const filter = signal<ListScope>(null);
let undoTimer: number | undefined;

// Started here and not listed yet: the list skips a conversation until its first message is stored.
const unlisted = new Map<string, ListedSession>();
// Writes in flight, applied over every list that loads meanwhile.
const leaving = new Set<string>();
const renaming = new Map<string, string>();
const pinning = new Map<string, { session: ListedSession; pinned: boolean }>();
const sessionLeaving = emitter<[id: string, reason: LeaveReason], Promise<void> | void>();
const sessionRenamed = emitter<[id: string, title: string]>();
const sessionRestored = emitter<[id: string]>();
// Each gateway's latest load of each list, numbered from one counter: a slower, older load never replaces a newer one.
let issued = 0;
const listLoads = new Map<string, number>();
const shelfLoads = new Map<string, number>();
// The conversations marked read or unread here, with the count then: a list of their gateway read before says so too late.
const readMarks = new Map<string, { read: boolean; at: number; gateway: string }>();
const reading = new Set<string>();
let searchRevision = 0;
let searchTimer: number | undefined;
// The gateways with no list across profiles (before them): their list is their socket's profile's.
const acrossUnsupported = new Set<string>();

const searchDelayMs = 200;
const undoMs = 8_000;
const archivedOpenKey = "talari.archived-open";
const filterKey = "talari.profile-filter";

const partOf = (parts: Parts, gateway: string) => parts[gateway] ?? none;
const listedMore = (part: Part) => listedCount(part.rows) < part.total;
const archivedMore = (part: Part) => part.rows.length < part.total;

/** The gateways the sidebar lists: the filter's, else every one kept (tracked where it is read). */
function listedGateways(): string[] {
  const only = scopeGateway(filter());
  return only ? [only] : gatewayIds();
}

/** The gateways' rows as one list, none shown before a gateway whose next page may hold newer ones has loaded it. */
function merged(parts: Parts, more: (part: Part) => boolean): ListedSession[] {
  const entries = Object.entries(parts);
  const frontiers = new Map<string, number>();
  for (const [gateway, part] of entries) {
    const last = part.rows.at(-1);
    if (last && more(part)) frontiers.set(gateway, lastActive(last));
  }
  return settledRows(mergeLists(entries.map(([, part]) => part.rows)), frontiers);
}

/** The gateway with more to load whose last row loaded is the newest: its next page comes first in the list. */
function frontierOf(parts: Parts, more: (part: Part) => boolean): string | null {
  let found: string | null = null;
  let newest = -1;
  for (const [gateway, part] of Object.entries(parts)) {
    if (!more(part) || !gatewayApi(gateway)) continue;
    const last = part.rows.at(-1);
    const at = last ? lastActive(last) : Number.POSITIVE_INFINITY;
    if (at > newest) [found, newest] = [gateway, at];
  }
  return found;
}

// A gateway that has not listed yet is loading while it first connects: its list comes next.
function stateOf(parts: Parts): ListState {
  const states = listedGateways().map((gateway) => {
    const state = partOf(parts, gateway).state;
    if (state !== "idle") return state;
    return firstConnecting(gateway) || connectionStateOf(gateway).kind === "ready" ? "loading" : "idle";
  });
  return (["ready", "loading", "failed"] as const).find((state) => states.includes(state)) ?? "idle";
}

/** Changes a gateway's part; one no longer kept gets none. */
function patch(list: Signal<Parts>, gateway: string, change: (part: Part) => Partial<Part>) {
  list.update((parts) => {
    if (!parts[gateway] && !untracked(gatewayIds).includes(gateway)) return parts;
    const part = partOf(parts, gateway);
    return { ...parts, [gateway]: { ...part, ...change(part) } };
  });
}

/** Changes every row loaded, listed, pinned or archived. */
function mapRows(change: (session: ListedSession) => ListedSession) {
  const apply = (parts: Parts) => Object.fromEntries(Object.entries(parts).map(([gateway, part]) => [gateway, { ...part, rows: part.rows.map(change) }]));
  batch(() => {
    listed.update(apply);
    shelved.update(apply);
    pins.update((all) => Object.fromEntries(Object.entries(all).map(([gateway, rows]) => [gateway, rows.map(change)])));
  });
}

const loadedRows = (parts: Parts) => Object.values(parts).flatMap((part) => part.rows);
const byActivity = (rows: readonly ListedSession[]) => [...rows].sort((a, b) => lastActive(b) - lastActive(a));

const sessions = computed(() => merged(listed(), listedMore));
const pinned = computed(() => {
  const scope = filter();
  return mergeLists(listedGateways().map((gateway) => pins()[gateway] ?? [])).filter((session) => inScope(scope, session.agent));
});
const archived = computed(() => merged(shelved(), archivedMore));

/** The stored conversations, most recently active first (tracked where it is read). */
export const allSessions = () => sessions();

/** The pinned conversations, most recently active first, however old (tracked where it is read). */
export const pinnedSessions = () => pinned();

/** Whether the list loaded: `idle` while no gateway it lists is connected (tracked where it is read). */
export const sessionListState = () => stateOf(listed());

/** Whether a gateway has older conversations than those listed (tracked where it is read). */
export const hasMoreSessions = () => Object.values(listed()).some(listedMore);

/** Whether the next page is loading, of the list or of the archived section (tracked where it is read). */
export const loadingMoreSessions = () => loadingMore();

/** The archived conversations loaded so far, most recently active first (tracked where it is read). */
export const archivedSessions = () => archived();

/** How many conversations the gateways keep archived (tracked where it is read). */
export const archivedCount = () => Object.values(shelved()).reduce((sum, part) => sum + part.total, 0);

/** Whether the sidebar's Archived section is open (tracked where it is read). */
export const archivedSectionOpen = () => archivedOpen();

/** The conversation just archived, while its archive can be undone (tracked where it is read). */
export const archiveToUndo = () => undoable();

/** Whether the archived conversations loaded (tracked where it is read). */
export const archivedListState = () => stateOf(shelved());

/** What the sidebar searches for, as typed (tracked where it is read). */
export const searchQuery = () => query();

/** Where the gateway's search stands (tracked where it is read). */
export const sessionSearchState = () => searchState();

/** Why the last command on a conversation failed, until the next one (tracked where it is read). */
export const sessionActionError = () => actionError();

/** What the sidebar lists: one agent, one gateway's agents, or `null` for all of them (tracked where it is read). */
export const listScope = () => filter();

/** The one agent the sidebar lists, `null` for a gateway's or all of them (tracked where it is read). */
export const profileFilter = () => scopeAgent(filter());

/** Narrows the sidebar to one agent's conversations or one gateway's (`null`: every agent's), kept for the next launch. */
export function setListScope(scope: ListScope) {
  if (scope === filter()) return;
  filter.set(scope);
  void Storage.setItem(filterKey, scope ?? "").catch(() => {});
  restartLists();
  void refreshSessions();
  if (query().trim()) setSearchQuery(query());
}

/** The search's results: the gateway's ranked hits once they came, then the listed conversations that match and it did not return. */
export function searchResults(): SearchResult[] {
  const text = query().trim();
  return text ? mergeSearchResults(sessions(), text, hits()) : [];
}

/**
 * Loads the first page again, of `gateway`'s list or of every gateway listed, keeping the older pages already loaded; a
 * slower, older load never replaces a newer one.
 */
export async function refreshSessions(gateway?: string): Promise<void> {
  if (gateway === undefined) return void (await Promise.all(untracked(listedGateways).map((id) => refreshSessions(id))));
  const client = gatewayApi(gateway);
  if (!client || !untracked(listedGateways).includes(gateway)) return;
  const mine = ++issued;
  listLoads.set(gateway, mine);
  void refreshArchived(gateway);
  if (!partOf(untracked(listed), gateway).rows.length) patch(listed, gateway, () => ({ state: "loading" }));
  try {
    const page = await listPage(client, gateway, 0, "listed");
    if (listLoads.get(gateway) !== mine) return;
    for (const [id, mark] of readMarks) if (mark.gateway === gateway && mark.at < mine) readMarks.delete(id);
    const marked = (row: ListedSession) => {
      const mark = readMarks.get(row.id);
      return mark ? withRead(row, mark.read) : row;
    };
    const rows = page.sessions.map(marked);
    batch(() => {
      patch(listed, gateway, (part) => ({
        rows: withUnlisted(gateway, mergeFirstPage(pending(rows), listedOnly(part.rows), sessionPageSize, unreadProfiles(page))),
        total: page.total,
        state: "ready",
      }));
      pins.update((all) => ({ ...all, [gateway]: pinsOf(gateway, pending(page.pinned.map(marked))) }));
    });
  } catch {
    if (listLoads.get(gateway) === mine) patch(listed, gateway, () => ({ state: "failed" }));
  }
}

/**
 * Loads the next page of the gateway whose rows come next in the list, then, once they all are and the section is
 * open, of the archived ones.
 */
export async function loadMoreSessions() {
  if (loadingMore() || query().trim()) return;
  let shelf: SessionShelf = "listed";
  let gateway = frontierOf(listed(), listedMore);
  if (!gateway && archivedOpen() && archivedListState() === "ready") {
    shelf = "archived";
    gateway = frontierOf(shelved(), archivedMore);
  }
  const client = gateway && gatewayApi(gateway);
  if (!gateway || !client) return;
  const list = shelf === "listed" ? listed : shelved;
  const loads = shelf === "listed" ? listLoads : shelfLoads;
  const mine = loads.get(gateway);
  const part = partOf(list(), gateway);
  loadingMore.set(true);
  try {
    const page = await listPage(client, gateway, shelf === "listed" ? listedCount(part.rows) : part.rows.length, shelf);
    // A refresh started meanwhile: the offset it was asked at may be stale.
    if (loads.get(gateway) !== mine) return;
    patch(list, gateway, (part) => ({ rows: appendPage(part.rows, pending(page.sessions)), total: page.total }));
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
  if (open && archivedListState() !== "ready") void refreshArchived();
}

/** Counts the archived conversations, of `gateway` or of every gateway listed, and once the section was opened, loads their first page again too. */
export async function refreshArchived(gateway?: string): Promise<void> {
  if (gateway === undefined) return void (await Promise.all(untracked(listedGateways).map((id) => refreshArchived(id))));
  const client = gatewayApi(gateway);
  if (!client) return;
  const mine = ++issued;
  shelfLoads.set(gateway, mine);
  const state = partOf(untracked(shelved), gateway).state;
  const rows = untracked(archivedOpen) || state === "ready";
  if (rows && state !== "ready") patch(shelved, gateway, () => ({ state: "loading" }));
  try {
    const page = await listPage(client, gateway, 0, "archived", rows ? sessionPageSize : 1);
    if (shelfLoads.get(gateway) !== mine) return;
    patch(shelved, gateway, (part) =>
      rows
        ? { rows: mergeFirstPage(pending(page.sessions), part.rows, sessionPageSize, unreadProfiles(page)), total: page.total, state: "ready" }
        : { total: page.total },
    );
  } catch {
    if (shelfLoads.get(gateway) === mine && rows) patch(shelved, gateway, (part) => (part.state === "ready" ? {} : { state: "failed" }));
  }
}

/** The conversation with this id among those loaded: listed, pinned, archived or found by search. */
export function findSession(id: string): ListedSession | undefined {
  return (
    loadedRows(listed()).find((s) => s.id === id) ??
    Object.values(pins()).flat().find((s) => s.id === id) ??
    loadedRows(shelved()).find((s) => s.id === id) ??
    hits()?.find((hit) => hit.session.id === id)?.session
  );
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
  readMarks.set(id, { read, at: issued, gateway: gatewayOf(session.agent) });
  batch(() => {
    mapRows((s) => (s.id === id ? withRead(s, read) : s));
    if (asked) actionError.set(null);
  });
  try {
    await client.setRead(id, read);
  } catch (error) {
    readMarks.delete(id);
    if (!asked) return;
    batch(() => {
      mapRows((s) => (s.id === id ? { ...s, unread: session.unread, last_read_at: session.last_read_at } : s));
      actionError.set(failure(read ? "mark as read" : "mark as unread", session, error));
    });
  } finally {
    reading.delete(id);
  }
}

/** Puts a conversation the user just started at the top, before the list includes it. */
export function addSession(session: ListedSession) {
  if (!inScope(filter(), session.agent)) return;
  unlisted.set(session.id, session);
  animateLayout();
  patch(listed, gatewayOf(session.agent), (part) => ({ rows: [session, ...part.rows.filter((s) => s.id !== session.id)] }));
}

/** Takes back a conversation put at the top whose first message did not go: the gateway does not list it. */
export function dropAddedSession(id: string) {
  const session = unlisted.get(id);
  if (!session) return;
  unlisted.delete(id);
  animateLayout();
  patch(listed, gatewayOf(session.agent), (part) => ({ rows: part.rows.filter((s) => s.id !== id) }));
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
  if (!trimmed || !untracked(gatewayIds).length) return;
  // Each profile has its own search: all of them are asked, on every gateway, their rankings interleaved.
  const only = scopeAgent(filter());
  const scopes = only ? [only] : untracked(listedGateways).flatMap(gatewayAgents);
  searchTimer = setTimeout(async () => {
    const found = await searchStored(trimmed, scopes);
    if (mine !== searchRevision) return;
    batch(() => {
      if (found) hits.set(found);
      searchState.set(found ? "done" : "failed");
    });
  }, searchDelayMs);
}

/** The stored conversations of `agents` that the gateways find for `text`, their rankings interleaved; `null` when every search failed. */
export async function searchStored(text: string, agents: readonly Agent[]): Promise<SearchResult[] | null> {
  const answers = await Promise.allSettled(
    agents.map(async (agent) => {
      const client = agentApi(agent);
      if (!client) throw new Error("offline");
      const result = await client.search(text);
      return result.results.filter((hit) => !leaving.has(hit.session_id)).map((hit) => searchResultOf(hit, agent));
    }),
  );
  const found = answers.flatMap((answer) => (answer.status === "fulfilled" ? [answer.value] : []));
  return found.length ? interleave(found) : null;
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
  const gateway = gatewayOf(session.agent);
  const index = partOf(shelved(), gateway).rows.findIndex((s) => s.id === session.id);
  const restored: ListedSession = { ...session, archived: false };
  animateLayout();
  batch(() => {
    patch(shelved, gateway, (part) => ({ rows: part.rows.filter((s) => s.id !== session.id) }));
    markArchived(session.id, false);
  });
  try {
    await client.setArchived(session.id, false);
    const complete = !listedMore(partOf(listed(), gateway));
    animateLayout();
    batch(() => {
      patch(listed, gateway, (part) => ({ rows: insertByActivity(part.rows, restored, complete), total: part.total + 1 }));
      patch(shelved, gateway, (part) => ({ total: Math.max(0, part.total - 1) }));
    });
    sessionRestored.emit(session.id);
  } catch (error) {
    animateLayout();
    batch(() => {
      if (index >= 0) patch(shelved, gateway, (part) => ({ rows: insertAt(part.rows, index, session) }));
      markArchived(session.id, true);
    });
    actionError.set(failure("unarchive", session, error));
  } finally {
    leaving.delete(session.id);
  }
  void refreshSessions(gateway);
}

/** Pins a conversation above the dated groups, or unpins it, for every device: shown so at once, put back if the gateway refuses. */
export async function setSessionPinned(session: ListedSession, pin: boolean): Promise<void> {
  const client = agentApi(session.agent);
  if (!client || session.archived || pinning.has(session.id) || leaving.has(session.id)) return;
  const gateway = gatewayOf(session.agent);
  pinning.set(session.id, { session, pinned: pin });
  animateLayout();
  batch(() => {
    actionError.set(null);
    showPinned(gateway, session, pin);
  });
  try {
    await client.setPinned(session.id, pin);
  } catch (error) {
    animateLayout();
    batch(() => {
      showPinned(gateway, session, !pin);
      actionError.set(failure(pin ? "pin" : "unpin", session, error));
    });
  } finally {
    pinning.delete(session.id);
  }
}

/** The conversation with this id if it can be pinned or unpinned: loaded and not archived. */
export function pinnableSession(id: string | null): ListedSession | null {
  const session = id ? findSession(id) : undefined;
  return session && !session.archived ? session : null;
}

function showPinned(gateway: string, session: ListedSession, pin: boolean) {
  mapRows((s) => (s.id === session.id ? { ...s, pinned: pin } : s));
  pins.update((all) => {
    const rest = (all[gateway] ?? []).filter((s) => s.id !== session.id);
    return { ...all, [gateway]: pin ? byActivity([...rest, { ...session, pinned: true }]) : rest };
  });
}

/** A gateway's pins as its list's first page has them, with the pins and unpins on their way. */
function pinsOf(gateway: string, rows: readonly ListedSession[]): ListedSession[] {
  const kept = rows.filter((s) => pinning.get(s.id)?.pinned !== false);
  const ids = new Set(kept.map((s) => s.id));
  for (const { session, pinned: pin } of pinning.values()) {
    if (pin && gatewayOf(session.agent) === gateway && !ids.has(session.id)) kept.push({ ...session, pinned: true });
  }
  return byActivity(kept);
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
  const gateway = gatewayOf(session.agent);
  const listIndex = partOf(listed(), gateway).rows.findIndex((s) => s.id === session.id);
  const archivedIndex = partOf(shelved(), gateway).rows.findIndex((s) => s.id === session.id);
  const hitIndex = hits()?.findIndex((hit) => hit.session.id === session.id) ?? -1;
  const hit = hitIndex >= 0 ? hits()![hitIndex] : null;
  const wasPinned = !!pins()[gateway]?.some((s) => s.id === session.id);
  animateLayout();
  batch(() => {
    patch(listed, gateway, (part) => ({ rows: part.rows.filter((s) => s.id !== session.id) }));
    patch(shelved, gateway, (part) => ({ rows: part.rows.filter((s) => s.id !== session.id) }));
    if (wasPinned) showPinned(gateway, session, false);
    hits.update((list) => list?.filter((h) => h.session.id !== session.id) ?? null);
  });
  try {
    await sessionLeaving.emitInTurn(session.id, reason);
    await write(client);
    const wasListed = !unlisted.delete(session.id);
    const archiveComplete = !archivedMore(partOf(shelved(), gateway));
    batch(() => {
      if (session.archived) patch(shelved, gateway, (part) => ({ total: Math.max(0, part.total - 1) }));
      else if (wasListed) patch(listed, gateway, (part) => ({ total: Math.max(0, part.total - 1) }));
      if (reason === "archive" && !session.archived) {
        patch(shelved, gateway, (part) => ({
          total: part.total + 1,
          // Archiving unpins it (GatewayRest.setArchived).
          rows: part.state === "ready" ? insertByActivity(part.rows, { ...session, archived: true, pinned: false }, archiveComplete) : part.rows,
        }));
      }
    });
    if (reason === "archive" && !session.archived) offerUndo({ ...session, pinned: false });
  } catch (error) {
    animateLayout();
    batch(() => {
      if (listIndex >= 0) patch(listed, gateway, (part) => ({ rows: insertAt(part.rows, listIndex, session) }));
      if (archivedIndex >= 0) patch(shelved, gateway, (part) => ({ rows: insertAt(part.rows, archivedIndex, session) }));
      if (hit) hits.update((list) => (list ? insertAt(list, hitIndex, hit) : list));
      if (wasPinned) showPinned(gateway, session, true);
    });
    actionError.set(failure(reason, session, error));
  } finally {
    leaving.delete(session.id);
  }
}

type Action = LeaveReason | "rename" | "unarchive" | "pin" | "unpin" | "mark as read" | "mark as unread";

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

/** A page of a gateway's list: across profiles (or the filter's one) where the gateway lists them so. */
async function listPage(client: GatewayRest, gateway: string, offset: number, shelf: SessionShelf, limit = sessionPageSize) {
  const page = await listedPage(client, gateway, offset, shelf, limit);
  // A row as the sidebar keeps it: with its agent, its own profile's, else the one the socket serves.
  const kept = (session: SessionSummary): ListedSession => ({ ...session, agent: agentOn(gateway, session.profile) });
  return { ...page, sessions: page.sessions.map(kept), pinned: page.pinned.map(kept) };
}

async function listedPage(client: GatewayRest, gateway: string, offset: number, shelf: SessionShelf, limit: number) {
  if (!acrossUnsupported.has(gateway)) {
    try {
      const only = scopeAgent(filter());
      return await client.listAcross(offset, shelf, only && profileOf(only), limit);
    } catch (error) {
      // An older gateway has no such route (FastAPI's bare "Not Found"); a 404 naming a profile is about the filter.
      const reason = refusalOf(error);
      if (codeOf(error) !== 404 || (reason !== null && reason !== "Not Found")) throw error;
      acrossUnsupported.add(gateway);
    }
  }
  return client.list(offset, shelf, limit);
}

/** The lists start over, and loads still in flight are dropped; the search's text stays. */
function restartLists() {
  listLoads.clear();
  shelfLoads.clear();
  searchRevision++;
  clearTimeout(searchTimer);
  unlisted.clear();
  const loading = untracked(listedGateways).filter((gateway) => gatewayApi(gateway));
  batch(() => {
    listed.set(Object.fromEntries(loading.map((gateway) => [gateway, { ...none, state: "loading" }])));
    pins.set({});
    shelved.set({});
    hits.set(null);
    searchState.set("idle");
  });
}

function markArchived(id: string, value: boolean) {
  hits.update((list) => list?.map((hit) => (hit.session.id === id ? { ...hit, session: { ...hit.session, archived: value } } : hit)) ?? null);
}

function retitle(id: string, title: string | null) {
  const apply = (s: ListedSession) => (s.id === id ? { ...s, title } : s);
  batch(() => {
    mapRows(apply);
    hits.update((list) => list?.map((hit) => ({ ...hit, session: apply(hit.session) })) ?? null);
  });
}

/** A loaded page, with the writes in flight applied over it. */
function pending(page: readonly ListedSession[]): ListedSession[] {
  return page
    .filter((s) => !leaving.has(s.id))
    .map((s) => (renaming.has(s.id) ? { ...s, title: renaming.get(s.id)! } : s))
    .map((s) => (pinning.has(s.id) ? { ...s, pinned: pinning.get(s.id)!.pinned } : s));
}

function listedOnly(list: readonly ListedSession[]): ListedSession[] {
  return list.filter((s) => !unlisted.has(s.id));
}

function listedCount(list: readonly ListedSession[]) {
  return listedOnly(list).length;
}

function withUnlisted(gateway: string, rows: ListedSession[]): ListedSession[] {
  for (const session of rows) unlisted.delete(session.id);
  return [...[...unlisted.values()].filter((session) => gatewayOf(session.agent) === gateway), ...rows];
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
    void refreshArchived();
  })
  .catch(() => {});

// The sidebar shows the agent or gateway it was filtered to last, once its gateway is kept: versions before several
// gateways kept a bare profile, of the gateway then shown.
let savedFilter: Promise<string | null> | null = Storage.getItem(filterKey).catch(() => null);

onGatewayReady((gateway) => {
  acrossUnsupported.delete(gateway);
  const saved = savedFilter;
  if (!saved) return void refreshSessions(gateway);
  void saved.then((name) => {
    if (savedFilter !== saved) return refreshSessions(gateway);
    savedFilter = null;
    const scope = name ? (name.includes("@") ? (name as ListScope) : agentOn(gateway, name)) : null;
    if (!scope || filter() !== null || !untracked(gatewayIds).includes(scopeGateway(scope)!)) return refreshSessions(gateway);
    filter.set(scope);
    restartLists();
    return refreshSessions();
  });
});
// A gateway removed takes its conversations with it, and the filter on it or one of its agents.
onGatewayForgotten((gateway) => {
  acrossUnsupported.delete(gateway);
  listLoads.delete(gateway);
  shelfLoads.delete(gateway);
  for (const [id, session] of unlisted) if (gatewayOf(session.agent) === gateway) unlisted.delete(id);
  for (const [id, mark] of readMarks) if (mark.gateway === gateway) readMarks.delete(id);
  const drop = ({ [gateway]: _gone, ...rest }: Parts) => rest;
  batch(() => {
    listed.update(drop);
    shelved.update(drop);
    pins.update(({ [gateway]: _gone, ...rest }) => rest);
    hits.update((list) => list?.filter((hit) => gatewayOf(hit.session.agent) !== gateway) ?? null);
    const undo = undoable();
    if (undo && gatewayOf(undo.agent) === gateway) undoable.set(null);
  });
  if (scopeGateway(filter()) === gateway) setListScope(null);
});
// No gateway left: nothing to list.
onDisconnected(() => {
  acrossUnsupported.clear();
  restartLists();
  leaving.clear();
  renaming.clear();
  pinning.clear();
  readMarks.clear();
  clearTimeout(undoTimer);
  batch(() => {
    listed.set({});
    query.set("");
    actionError.set(null);
    undoable.set(null);
    filter.set(null);
  });
  void Storage.removeItem(filterKey).catch(() => {});
});
// A filter on a profile the gateway no longer has shows them all again.
onProfilesLoaded((rows, gateway) => {
  const only = scopeAgent(filter());
  if (only && gatewayOf(only) === gateway && !rows.some((row) => row.agent === only)) setListScope(null);
});
onGatewayEvent((event, gateway) => {
  if (event.type === "session.title" || event.type === "message.complete") void refreshSessions(gateway);
});
