// The runs of Hermes' scheduled tasks, every agent's, for the sidebar's Inbox: read again as the gateway's
// conversations move and as the window comes back to the front, and marked read as the user opens them.
import { computed, effect, signal, Storage, untracked } from "nsh";
import { codeOf } from "../gateway/errors";
import { endedRuns, inboxLimit, type InboxRun, inboxRunsOf, mergeInbox, withRead } from "../gateway/inbox";
import { currentSessionId } from "./chat";
import { gateway, onGatewayEvent, onGatewayForgotten } from "./connection";
import { emitter } from "./emitter";
import { keyed } from "./keyed";
import { onProfilesLoaded, profileList } from "./profiles";
import { animateLayout } from "../ui/motion";
import { inFront } from "./workspace";

// Each agent's runs, by profile ("" on a gateway without profiles).
const runsOf = keyed<InboxRun[]>();
const open = signal(true);
const showingAll = signal(false);
const ended = emitter<[run: InboxRun]>();
// Read states sent and not answered yet, laid over every list that comes meanwhile.
const pendingReads = new Map<string, boolean>();
// The gateway keeps no inbox (`inbox.list` is not a method): nothing to ask until another gateway.
let unsupported = false;
let refreshTimer: number | undefined;
let lastRefresh = 0;
const waitingProfiles = new Set<string | null>();
let waitingAll = false;

// A burst of moves (a turn writing its rows) is read once, after it settles.
const settleMs = 1_500;
// Back in front, the runs are read again unless they just were.
const frontGapMs = 5_000;
const openKey = "talari.inbox-open";
const keyOf = (profile: string | null) => profile ?? "";

/** Every agent's runs, newest first (tracked where it is read). */
export const inboxRuns = computed(() => mergeInbox(runsOf.all()));

/** The run whose conversation is `sessionId`, `null` for another conversation (tracked where it is read). */
export const inboxRun = (sessionId: string | null): InboxRun | null => (sessionId ? (inboxRuns().find((run) => run.sessionId === sessionId) ?? null) : null);

/** Whether the conversation is a run still going, which takes no message until it ends (tracked where it is read). */
export const inboxRunGoing = (sessionId: string | null) => !!inboxRun(sessionId)?.running;

/** Whether the Inbox section is open (tracked where it is read). */
export const inboxOpen = () => open();

/** Whether the Inbox lists all its runs, past the newest few (tracked where it is read). */
export const inboxShowingAll = () => showingAll();

/** Hears of each run that ends once the Inbox was first read: new ones already done, and those that were running. */
export const onInboxRunEnded = ended.on;

/** Opens or closes the Inbox section, kept for the next launch. */
export function toggleInbox() {
  animateLayout();
  const next = !open();
  open.set(next);
  void Storage.setItem(openKey, next ? "open" : "closed").catch(() => {});
}

/** How many runs the user has not opened (tracked where it is read). */
export const inboxUnread = () => inboxRuns().filter((run) => run.unread).length;

/** Opens the Inbox section, when it is closed. */
export function showInbox() {
  if (!open()) toggleInbox();
}

/** Lists every run, past the newest few. */
export function showAllInbox() {
  animateLayout();
  showingAll.set(true);
}

async function load(profile: string | null) {
  const client = gateway()?.forProfile(profile);
  if (!client || unsupported) return;
  const key = keyOf(profile);
  const latest = runsOf.read(key);
  try {
    const raw = await client.request("inbox.list", { limit: inboxLimit });
    if (!latest()) return;
    let runs = inboxRunsOf(raw, profile);
    for (const [id, read] of pendingReads) runs = withRead(runs, id, read);
    const before = runsOf.get(key);
    if (before && runs.length !== before.length) animateLayout();
    runsOf.put(key, runs);
    // The first list is where the Inbox starts: what ended before it is not news.
    if (before) for (const run of endedRuns(before, runs)) ended.emit(run);
  } catch (error) {
    if (codeOf(error) === -32601) unsupported = true;
  }
}

/** Reads every agent's runs again, or only `profiles`'. */
export function refreshInbox(profiles?: readonly (string | null)[]) {
  lastRefresh = Date.now();
  const rows = untracked(profileList);
  const all = rows.length ? rows.map((row) => row.name) : [null];
  const asked = profiles ? all.filter((name) => profiles.includes(name)) : all;
  for (const profile of asked) void load(profile);
}

/** Reads the runs of `profiles` (`null`: every agent) once the gateway's moves settle. */
function refreshSoon(profiles: readonly string[] | null) {
  if (profiles) for (const name of profiles) waitingProfiles.add(name);
  else waitingAll = true;
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => {
    const names = waitingAll ? undefined : [...waitingProfiles];
    waitingProfiles.clear();
    waitingAll = false;
    refreshInbox(names);
  }, settleMs);
}

/** Marks a run read or unread: at once here, then on the gateway, which every client reads from. */
export async function setInboxRead(run: InboxRun, read: boolean) {
  const client = gateway()?.forProfile(run.profile);
  if (!client) return;
  const key = keyOf(run.profile);
  pendingReads.set(run.sessionId, read);
  runsOf.update(key, (runs) => withRead(runs, run.sessionId, read));
  try {
    await client.request("inbox.read", { session_id: run.sessionId, read });
  } catch {
    if (pendingReads.get(run.sessionId) === read) runsOf.update(key, (runs) => withRead(runs, run.sessionId, !read));
  } finally {
    if (pendingReads.get(run.sessionId) === read) pendingReads.delete(run.sessionId);
  }
}

/** Reads the runs again as the window comes to the front, and marks read the run it shows. Call it once, from a component. */
export function watchInbox(): void {
  effect(() => {
    if (inFront() && Date.now() - lastRefresh > frontGapMs) untracked(() => refreshInbox());
  });
  // A run shown in front is read: once when it opens, and again when it ends there. A run marked unread while shown stays so.
  const shown = computed(() => {
    const id = currentSessionId();
    const run = id && inFront() ? inboxRun(id) : null;
    return run ? `${run.sessionId}\n${run.running}` : null;
  });
  // Follows only the run shown and whether it runs: the read it writes does not bring it back here.
  effect(() => {
    if (!shown()) return;
    const run = untracked(() => inboxRun(currentSessionId()));
    if (run?.unread) void setInboxRead(run, true);
  });
}

onProfilesLoaded((rows) => {
  runsOf.keep((_, key) => key === "" ? !rows.length : rows.some((row) => row.name === key));
  refreshInbox();
});

onGatewayEvent((event) => {
  if (event.type === "sessions.changed") refreshSoon(event.profiles);
});

onGatewayForgotten(() => {
  clearTimeout(refreshTimer);
  runsOf.clear();
  pendingReads.clear();
  waitingProfiles.clear();
  waitingAll = false;
  unsupported = false;
  showingAll.set(false);
});

// The section opens as the user left it.
void Storage.getItem(openKey)
  .then((saved) => {
    if (saved === "closed") open.set(false);
  })
  .catch(() => {});
