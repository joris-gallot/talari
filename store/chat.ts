// The open conversation: its items, its running turn, and the commands on it.
import { type Agent, gatewayOf, profileOf } from "../gateway/agent";
import { batch, computed, effect, signal, untracked } from "nsh";
import { type LostTurn, lostTurnOf } from "../gateway/admissions";
import { messageImageLimit, promptText } from "../gateway/attachments";
import type { ProfileRequests } from "../gateway/client";
import type { GatewayRest } from "../gateway/rest";
import { codeOf, GatewayError, messageOf, refusalClause, refusalOf, refusalText } from "../gateway/errors";
import { integer, record } from "../gateway/decode";
import { normalizeEffort } from "../gateway/models";
import { newConversationProfile } from "../gateway/profiles";
import { type ConversationRef, inScope, scopeAgent, scopeGateway } from "../gateway/sessions";
import { decodeEvent, type GatewayEvent, type GatewayEventType } from "../gateway/events";
import type { AdmissionStatus, ApprovalChoice, MutationReceipt, PromptAttachment, RpcParams, SessionInfo, SessionSnapshot, Usage } from "../gateway/protocol";
import { admittedMessage, emptyQueue, type Queue, queuedOf, withQueued } from "../gateway/queue";
import { pressReaction, reactionSent, reactionsOf } from "../gateway/reactions";
import { stageAttachments } from "../gateway/staging";
import { dismissSuggestion, noSuggestion, offeredSuggestion, trackSuggestion } from "../gateway/suggestion";
import { parseTaskPlan } from "../gateway/tasks";
import { sideAgentOf, sideAgentUsage, type SlashOutcome, slashCommandOf, slashOutcomeOf } from "../gateway/slash";
import { completionWord, type FolderChoice, foldersOf, type Workdir, workdirFailure } from "../gateway/workdir";
import { applyEvent, type ChatItem, fromRows, isWaitingSteer, lastTurn, lastUserRow, reactionTarget, resendText, sentPromptId, settlePrompt, takesReactions, turnShowsLife, withClarifyState, withFailedTurn, withInflight, waitsOnUser, withPendingPrompt, withPrompts, withReactions, withSteer } from "../gateway/transcript";
import { agentApi, agentOf, agentOn, agentRequests, clientAt, connectionStateOf, firstConnecting, offlineLine, onGatewayEvent, onGatewayForgotten, onGatewayReady } from "./connection";
import { type DraftAttachment, onAttachmentsAdded } from "./composer";
import { emitOpenEvent, follow, type FollowedState, onBackgroundEvent, onFollowLost, unfollow } from "./following";
import { endPlan, resetPlan, takePlan } from "./plan";
import { approvalKeeps } from "./thread";
import { agentName, defaultProfile, onProfilesLoaded, profileList, profileRow } from "./profiles";
import { addSession, dropAddedSession, onSessionLeaving, onSessionRenamed, onSessionRestored, listScope, refreshSessions } from "./sessions";
import { emitter } from "./emitter";
import { earlyUpload, uploadEarly } from "./uploads";
import { animateLayout } from "../ui/motion";

export type ChatLoad = "empty" | "loading" | "ready" | "failed";

/** The model a conversation runs on and how hard it thinks; `null` where the gateway's default applies. */
export interface ChatPolicy {
  model: string | null;
  provider: string | null;
  effort: string | null;
}

/** How a model or effort pick ended: applied (or kept for the next turn), to be confirmed, refused, or left behind as another conversation opened. */
export type PickOutcome =
  | { kind: "applied" }
  | { kind: "confirm"; token: string; message: string }
  | { kind: "failed" }
  | { kind: "left" };

const noPolicy: ChatPolicy = { model: null, provider: null, effort: null };

const items = signal<ChatItem[]>([]);
const storedId = signal<string | null>(null);
const liveId = signal<string | null>(null);
// This window's subscription to each live session, by live id, with its gateway: what `session.detach` names.
const subscriptions = new Map<string, { subscription: string; gateway: string }>();
const subscriptionOf = (live: string) => subscriptions.get(live)?.subscription;
const title = signal<string | null>(null);
const running = signal(false);
// The tool whose call the model is writing, until the call starts or anything else of the turn comes.
const drafting = signal<string | null>(null);
const load = signal<ChatLoad>("empty");
const chatFailure = signal<string | null>(null);
/** The attachments of messages being sent, by the message's item: how many are on the gateway, of how many. */
const uploads = signal<Record<string, { sent: number; total: number }>>({});
const policy = signal<ChatPolicy>(noPolicy);
// A pick the gateway keeps for the next turn, or made before the conversation exists: shown over `policy` until it
// says so itself.
const picked = signal<Partial<ChatPolicy>>({});
const usage = signal<Usage | null>(null);
const workdir = signal<Workdir | null>(null);
// A new conversation's folder the user picked, which its `session.create` carries, rather than its agent's default.
const workdirPicked = signal(false);
const suggestion = signal(noSuggestion);
// A turn being taken back: no other one, and no Retry or Edit, until it is.
const rewinding = signal(false);
const branching = signal(false);
// The open conversation's agent: its own once it exists, else the one picked for it, `null` while none is.
const chosenAgent = signal<Agent | null>(null);
// The agent of the conversation opened last, which a new one starts on when the sidebar is not filtered.
const lastAgent = signal<Agent | null>(null);
/** The message whose turn the gateway lost as it restarted, holding the later ones back. */
const lostTurn = signal<LostTurn | null>(null);
/** The messages Hermes queued on the conversation, to run after the running turn. */
const queue = signal<Queue>(emptyQueue);
/** Hermes compacts the open conversation's context, as its last status line said. */
const compacting = signal(false);
/** The wait on the model Hermes' live status line explains for the running turn. */
const waiting = signal<string | null>(null);
let generation = 0;
let opening = 0;
let pendingIds = 0;
// The open conversation when it began as a new one in this window, until another one opens.
let created: string | null = null;
// The conversation an archive closed, until another one opens: undoing the archive brings it back.
let closedByArchive: ConversationRef | null = null;
/** The message sent from here whose turn has not started yet: its admission, and its bubble. */
let awaited: { admission: string; item: string } | null = null;
/** A submit is on its way: the gateway can say it is idle before it admits the message. */
let submitting = false;
/**
 * The messages on their way with their attachments, by conversation: what opening one shows again before its message
 * goes (`view`, the epoch showing it). A new conversation is not stored until then: the gateway would show it empty.
 */
interface Outgoing {
  item: ChatItem;
  live: string;
  agent: Agent;
  fresh: boolean;
  view: number;
  policy: ChatPolicy;
  workdir: Workdir | null;
}
const outgoing = new Map<string, Outgoing>();
let settling: ReturnType<typeof setTimeout> | null = null;
/** The open conversation's live session once Hermes reclaimed it: resumed before anything else is sent to it. */
let reclaimed: string | null = null;
/** The last of the open conversation's events shown, by its number: a reconnection reads on from it, an older one is not shown twice. */
let cursor: { live: string; epoch: string; seq: number } | null = null;
/** The open conversation's events that came while what the socket missed is read back: shown after it. */
let heldEvents: GatewayEvent[] | null = null;
// session.info says the turn is over just before a follow-up's message.start: that start keeps it running.
const settleDelayMs = 300;
const slashTimeoutMs = 300_000;

/** What the conversation shows (tracked where it is read). */
export const chatItems = () => items();

/**
 * The agent the open conversation is on: its own once it exists; a new one's as picked, else the sidebar's filter, the
 * last conversation's or the default, else the one the socket serves (tracked where it is read).
 */
export const chatAgent = computed((): Agent => {
  const chosen = chosenAgent();
  if (storedId() || chosen) return chosen ?? agentOf(null);
  // A filter on a gateway starts it on one of that gateway's agents.
  const scope = listScope();
  const listed = profileList().flatMap((row) => (inScope(scope, row.agent) ? [row.agent] : []));
  const gateway = scopeGateway(scope);
  // A gateway not connected yet still keeps its conversation: its default agent, until its roster says.
  const last = lastAgent();
  return newConversationProfile(listed, scopeAgent(scope), last && inScope(scope, last) ? last : null, defaultProfile(gateway)) ?? (gateway ? agentOn(gateway, null) : agentOf(null));
});

/** Whether the open conversation can still move to another agent: it has no message yet (tracked where it is read). */
export const chatAgentOpen = () => !storedId() && !liveId() && !running();

/** Moves the new conversation to another agent before its first message; its model becomes that agent's default. */
export function setChatAgent(agent: Agent) {
  if (!chatAgentOpen() || !profileRow(agent) || agent === chatAgent()) return;
  batch(() => {
    chosenAgent.set(agent);
    picked.set({});
    policy.set(noPolicy);
    // The new agent's default folder is read again; a folder the user picked stays.
    if (!workdirPicked()) workdir.set(null);
  });
}

/** Whether the open conversation's gateway is connected (tracked where it is read). */
export const chatOnline = () => connectionStateOf(gatewayOf(chatAgent())).kind === "ready";

/** Whether the open conversation's gateway is still connecting, its agents not known yet (tracked where it is read). */
export const chatConnecting = () => firstConnecting(gatewayOf(chatAgent()));

/** The open conversation's requests over the socket, on its agent; `null` while offline. */
export const chatRequests = (): ProfileRequests | null => agentRequests(chatAgent());
/** The open conversation's agent's REST routes; `null` while offline. */
export const chatApi = (): GatewayRest | null => agentApi(chatAgent());

/** The stored id of the open conversation, `null` for a new one (tracked where it is read). */
export const currentSessionId = () => storedId();

/** The open conversation once stored, with its agent; `null` for a new one (tracked where it is read). */
export function currentConversation(): ConversationRef | null {
  const id = storedId();
  return id ? { id, agent: chatAgent() } : null;
}

/** The open conversation's live session on the gateway, once it is resumed or created (tracked where it is read). */
export const chatLiveId = () => liveId();

/** Whether `id`, the open conversation, began as a new one here: its first message created it. */
export const createdHere = (id: string | null) => id !== null && id === created;

/** The last turn's ends while it can be taken back: idle, loaded and live (tracked where it is read). */
export const chatLastTurn = computed(() => (running() || rewinding() || load() !== "ready" || !liveId() ? null : lastTurn(items())));

/** The open conversation's title (tracked where it is read). */
export const chatTitle = () => title();

// A running turn whose end has shown nothing moving for a moment (between a call and the next words, or reopened
// while its thoughts, which no snapshot keeps, go on): the conversation says it works.
const unseen = computed(() => running() && !drafting() && !turnShowsLife(items()));
// The items that stayed as they are for that moment.
const quietOn = signal<ChatItem[] | null>(null);
effect(() => {
  const list = items();
  if (!unseen()) return;
  const timer = setTimeout(() => quietOn.set(list), 600);
  return () => clearTimeout(timer);
});

/** Whether Hermes compacts the open conversation's context (tracked where it is read). */
export const chatCompacting = () => compacting();

/** What the running turn waits on, as Hermes explains a long wait on the model (tracked where it is read). */
export const chatWait = () => (running() ? waiting() : null);

/** Whether the running turn works with nothing of it showing (tracked where it is read). */
export const chatWorksUnseen = () => unseen() && quietOn() === items();

/** The tool whose call the model is writing in the running turn, `null` when none is (tracked where it is read). */
export const chatDrafting = () => (running() ? drafting() : null);

/** Whether a turn is running (tracked where it is read). */
export const turnRunning = () => running();

/** Whether the conversation loaded (tracked where it is read). */
export const chatLoad = () => load();

/** Whether the conversation shows messages rather than a spinner, a failure or the empty state (tracked where it is read). */
export const chatShowsMessages = () => load() !== "loading" && load() !== "failed" && items().length > 0;

/** Why the last action on the conversation failed (a send, a pick, a branch, a rewind), until the next one (tracked where it is read). */
export const chatError = () => chatFailure();

/** How far the attachments of the message `id` are on their way to the gateway; `null` once there (tracked). */
export const chatUpload = (id: string): { sent: number; total: number } | null => uploads()[id] ?? null;

/** Counts a message's attachments as they reach the gateway; the returned function ends the count. */
function countUpload(id: string, total: number): { staged: (sent: number) => void; done: () => void } {
  const set = (sent: number | null) =>
    uploads.update((now) => {
      const { [id]: _, ...rest } = now;
      return sent === null ? rest : { ...rest, [id]: { sent, total } };
    });
  if (!total) return { staged: () => {}, done: () => {} };
  set(0);
  return {
    staged: (sent) => {
      if (sent < total) set(sent);
    },
    done: () => set(null),
  };
}

/** The open conversation's message lost as the gateway restarted, `null` when none (tracked where it is read). */
export const chatLostTurn = () => lostTurn();

/** The open conversation's queued messages, oldest first, and whether a Stop holds them (tracked where it is read). */
export const chatQueue = () => queue();

/** The open conversation's model and effort, picks not yet applied included (tracked where it is read). */
export const chatPolicy = (): ChatPolicy => ({ ...policy(), ...picked() });

/** The open conversation's usage, once the gateway reported it (tracked where it is read). */
export const chatUsage = () => usage();

/** The folder the open conversation runs in on the gateway's machine, and its git branch, once the gateway reported them (tracked). */
export const chatWorkdir = () => workdir();

/** Whether the open conversation's folder can change now: not during a turn, nor while it opens (tracked where it is read). */
export const chatWorkdirChangeable = () => !running() && (!!liveId() || chatAgentOpen());

/** Reads the folder a new conversation will run in, its agent's default, for the line under the composer. Call it once, from a component. */
export function watchDraftWorkdir(): void {
  effect(() => {
    const client = chatRequests();
    if (!client || !chatAgentOpen() || workdirPicked() || workdir()) return;
    const on = chatAgent();
    const mine = untracked(() => opening);
    void client
      .request("config.get", { key: "project" })
      .then((project) => {
        if (mine !== opening || on !== chatAgent() || !chatAgentOpen() || workdirPicked() || !project.cwd) return;
        workdir.set({ cwd: project.cwd, branch: project.branch || null });
      })
      .catch(() => {});
  });
}

/** The folders under the folder `query` names (relative to the open conversation's), as the gateway lists them. */
export async function workdirFolders(query: string): Promise<FolderChoice[]> {
  const client = chatRequests();
  if (!client) return [];
  const base = workdir()?.cwd ?? null;
  const word = completionWord(query, base);
  const live = liveId();
  const result = await client.request("complete.path", { word, ...(base ? { cwd: base } : {}), ...(live ? { session_id: live } : { draft: true }) });
  return foldersOf(result, word);
}

/**
 * Moves the open conversation to the folder `cwd`: a live one at once, a new one when its first message creates it.
 * Resolves to why the gateway refused, `null` once moved.
 */
export async function changeWorkdir(cwd: string): Promise<string | null> {
  const client = chatRequests();
  if (!client) return offlineLine;
  if (!chatWorkdirChangeable()) return workdirFailure(new GatewayError("session busy", 4009, "session_busy"), agentName(chatAgent()));
  const mine = opening;
  const live = liveId();
  try {
    if (live) {
      // The token socket's session authority takes it as a fenced change; `session.info` then brings the folder and branch.
      await mutate("workspace", { cwd });
    } else {
      const project = await client.request("config.get", { key: "project", cwd });
      if (mine !== opening || !chatAgentOpen()) return null;
      batch(() => {
        workdirPicked.set(true);
        workdir.set({ cwd: project.cwd || cwd, branch: project.branch || null });
      });
    }
    return null;
  } catch (error) {
    return workdirFailure(error, agentName(chatAgent()));
  }
}

/** The message Hermes expects next, for a composer that holds a draft or not; `null` when there is none to offer (tracked). */
export const chatSuggestion = (hasDraft: boolean) => offeredSuggestion(suggestion(), { hasDraft, busy: running() });

/** Hides the suggestion until the next turn brings another. */
export const dismissChatSuggestion = () => suggestion.update(dismissSuggestion);

/**
 * Leaves the open conversation for the next (`next`: a stored one about to load, `null`: a new one), and returns the
 * next one's epoch: what an await started for the one left finds the epoch moved, and leaves this one alone.
 */
function switchConversation(next: ConversationRef | null): number {
  // Opened again (a replay gap), it is resumed in place.
  if (next?.id !== storedId()) detachLeft();
  const mine = ++opening;
  closedByArchive = created = reclaimed = null;
  awaited = null;
  generation = 0;
  batch(() => {
    chosenAgent.set(next?.agent ?? null);
    if (next) lastAgent.set(next.agent);
    storedId.set(next?.id ?? null);
    liveId.set(null);
    items.set([]);
    title.set(null);
    running.set(false);
    drafting.set(null);
    policy.set(noPolicy);
    picked.set({});
    usage.set(null);
    workdir.set(null);
    workdirPicked.set(false);
    load.set(next ? "loading" : "empty");
    chatFailure.set(null);
    lostTurn.set(null);
    queue.set(emptyQueue);
    handedOver.clear();
    compacting.set(false);
    waiting.set(null);
    suggestion.set(noSuggestion);
    resetPlan();
  });
  return mine;
}

/**
 * Lets go of the open conversation's live session as the window leaves it, when nothing of it goes on: idle, nothing
 * waiting on the user, no message on its way. The gateway can then retire it; opening it again resumes it.
 */
function detachLeft() {
  const live = liveId();
  const id = storedId();
  const subscription = live ? subscriptionOf(live) : undefined;
  const client = chatRequests();
  const waiting = items().some(waitsOnUser);
  if (!live || !id || !subscription || !client || running() || submitting || awaited || waiting || lostTurn() || queue().messages.length) return;
  subscriptions.delete(live);
  unfollow(id);
  void client.request("session.detach", { session_id: live, subscription_id: subscription }).catch(() => {});
}

/**
 * Whether the open conversation takes a message now: not while it loads, nor once it did not load, as the message would
 * start a new conversation in its place (tracked).
 */
export const takesMessages = () => load() !== "loading" && load() !== "failed";

/** Starts an empty conversation; the gateway creates it with the first message. */
export function newConversation() {
  switchConversation(null);
}

/** Opens a stored conversation on its agent; opening another one first drops this load. */
export async function openConversation(conversation: ConversationRef) {
  const { id: sessionId, agent } = conversation;
  const client = agentRequests(agent);
  if (!client) return;
  const sending = outgoing.get(sessionId);
  if (sending?.fresh) return showOutgoing(sessionId, sending);
  const mine = switchConversation({ id: sessionId, agent });
  try {
    const snapshot = await client.request("session.resume", { session_id: sessionId });
    if (mine !== opening) return;
    adoptSnapshot(snapshot);
    keepOutgoing(sessionId, mine);
  } catch {
    if (mine === opening) load.set("failed");
  }
}

/** A message of the conversation still on its way shows after the messages stored, as it did. */
function keepOutgoing(id: string, mine: number) {
  const still = outgoing.get(id);
  if (!still) return;
  still.view = mine;
  batch(() => {
    items.update((list) => (list.some((item) => item.id === still.item.id) ? list : [...list, still.item]));
    running.set(true);
  });
}

/**
 * Reads the open conversation again in place, once the socket came back or the gateway dropped its events: what it
 * shows stays until the answer replaces it. One still loading, or that did not load, is opened again.
 */
async function resync() {
  const id = storedId();
  if (!id) return;
  if (load() !== "ready" || outgoing.get(id)?.fresh) return openConversation({ id, agent: chatAgent() });
  const client = chatRequests();
  const mine = opening;
  if (!client) return;
  const meanwhile: GatewayEvent[] = [];
  heldEvents = meanwhile;
  try {
    if ((await replayed(id, client, mine)) || mine !== opening) return;
    const snapshot = await client.request("session.resume", { session_id: id });
    if (mine !== opening) return;
    if (heldEvents === meanwhile) heldEvents = null;
    // Those after the snapshot follow it; without its number, it holds them all.
    if (!snapshot.replay_epoch) meanwhile.length = 0;
    awaited = reclaimed = null;
    compacting.set(false);
    waiting.set(null);
    adoptSnapshot(snapshot);
    keepOutgoing(id, mine);
  } catch {
    if (mine === opening) load.set("failed");
  } finally {
    if (heldEvents === meanwhile) heldEvents = null;
    const gateway = gatewayOf(chatAgent());
    if (mine === opening) for (const event of meanwhile) onEvent(event, gateway);
  }
}

/**
 * Reads back what the socket missed of the turn running, from the last event shown, onto what the conversation shows:
 * the authority's snapshot holds nothing of a reply still being written, so reading it whole would lose its words.
 * Whether it could: the session's events still numbered as before, and all of them kept since.
 */
async function replayed(id: string, client: ProfileRequests, mine: number): Promise<boolean> {
  const from = cursor;
  if (!from || !running() || from.live !== liveId()) return false;
  try {
    const snapshot = await client.request("session.resume", { session_id: id, omit_messages: true });
    if (mine !== opening || !snapshot.running || snapshot.session_id !== from.live || snapshot.replay_epoch !== from.epoch) return false;
    subscribed(snapshot, chatAgent());
    deliverOpenRequests(snapshot, chatAgent());
    follow(snapshot.session_id, { id, agent: chatAgent() }, standing(snapshot));
    const replay = await client.request("session.events.since", { session_id: from.live, last_sequence: from.seq, replay_epoch: from.epoch });
    if (mine !== opening || replay.truncated || replay.snapshot_required || replay.more) return false;
    heldEvents = null;
    const gateway = gatewayOf(chatAgent());
    for (const raw of replay.events) onEvent(decodeEvent(raw), gateway);
    return true;
  } catch {
    return false;
  }
}

/** Whether the open conversation's event was shown already; else it is the last one shown. */
function shownBefore(event: GatewayEvent): boolean {
  const { seq, replayEpoch: epoch, sessionId: live } = event;
  if (seq === undefined || !epoch || !live) return false;
  if (cursor?.live === live && cursor.epoch === epoch) {
    if (seq <= cursor.seq) return true;
    cursor.seq = seq;
    return false;
  }
  cursor = { live, epoch, seq };
  return false;
}

/** Shows again a new conversation whose first message is on its way, as it was left: the gateway has nothing of it yet. */
function showOutgoing(id: string, sending: Outgoing) {
  sending.view = switchConversation({ id, agent: sending.agent });
  created = id;
  batch(() => {
    liveId.set(sending.live);
    items.set([sending.item]);
    running.set(true);
    policy.set(sending.policy);
    workdir.set(sending.workdir);
    load.set("ready");
  });
}

// The images of a message that went up as they were attached, for a conversation of `agent`.
const earlyOf = (attachments: readonly DraftAttachment[], agent: Agent) => attachments.map((a) => earlyUpload(a.id, agent));

/** Refuses, before they go, more images than a message carries: the gateway would refuse it only once all had gone. */
function tooManyImages(attachments: readonly DraftAttachment[]): boolean {
  if (attachments.filter((a) => a.kind === "image").length <= messageImageLimit) return false;
  chatFailure.set(`A message takes ${messageImageLimit} images at most: remove some to send it.`);
  return true;
}

const shownOf = (attachments: readonly DraftAttachment[]) =>
  attachments.map(({ id, kind, name, path, preview, size }) => ({ id, kind, name, path, preview, size }));

/**
 * Sends a message and its attachments, creating the conversation first when it is new. During a turn, Hermes reads it
 * in that turn, without stopping it; a turn that has just ended takes it as the next message. `shown` is what its
 * bubble reads, when not the message itself (a skill's invocation, not the skill); `goalResume`, `/goal`'s token.
 */
export async function sendMessage(text: string, attachments: readonly DraftAttachment[] = [], shown?: string, goalResume?: string): Promise<boolean> {
  const prompt = text.trim();
  const bubble = shown?.trim() || prompt;
  const client = chatRequests();
  if ((!prompt && !attachments.length) || !client || !takesMessages() || tooManyImages(attachments)) return false;
  const socket = sockets;
  let mine = opening;
  const live = liveId();
  if (running() && live) {
    const steered = await steer(client, live, prompt, attachments, bubble);
    if (steered !== "ended") return steered;
    // The turn ended as it was sent: once its end has arrived here, the message starts the next one. An end lost on the
    // way is read back from the gateway.
    if ((!(await settled()) && !(await caughtUp())) || mine !== opening) return false;
  }
  if (running()) return false;
  const on = chatAgent();
  const pendingId = sentPromptId(pendingIds++);
  const submission = crypto.randomUUID();
  batch(() => {
    items.update((list) => withPendingPrompt(list, pendingId, bubble, Date.now() / 1000, shownOf(attachments), submission));
    running.set(true);
    chatFailure.set(null);
  });
  // The new conversation this message starts: listed at once, taken back if the message does not go.
  let added: string | null = null;
  const unlist = () => {
    if (added) dropAddedSession(added);
  };
  let sending: Outgoing | null = null;
  // The message sent again, on the conversation's live session then, once it went.
  let resubmit: ((via: ProfileRequests, live: string) => Promise<unknown>) | null = null;
  // Whether the window shows this conversation: it may leave and come back while the attachments go.
  const inView = () => (sending ? sending.view : mine) === opening;
  try {
    let live = liveId();
    if (!live) {
      mine = ++opening;
      live = await createLive(client, mine, true);
      if (!live) return false;
      added = storedId();
      if (added) addSession({ id: added, profile: profileOf(on), agent: on, title: null, preview: bubble || attachments[0].name, last_active: Date.now() / 1000 });
    } else live = await revived(client, live);
    let target = live;
    const id = storedId();
    const pending = items().find((entry) => entry.id === pendingId);
    if (id && pending && attachments.length && mine === opening) {
      sending = { item: pending, live, agent: on, fresh: !!added, view: mine, policy: policy(), workdir: workdir() };
      outgoing.set(id, sending);
    }
    const upload = countUpload(pendingId, attachments.length);
    const { refs, images, queued } = await stageAttachments(client, agentApi(on), target, attachments, { onStaged: upload.staged, early: earlyOf(attachments, on) }).finally(upload.done);
    const submit = (named: readonly PromptAttachment[], via = client) =>
      via.request("prompt.submit", {
        session_id: target,
        text: promptText(prompt, refs, attachments.filter((a) => a.kind === "image").length),
        submission_id: submission,
        ...(named.length ? { attachments: named } : {}),
        ...(goalResume ? { goal_resume: goalResume } : {}),
      });
    resubmit = (via, now) => {
      target = now;
      return submit(images, via);
    };
    // An older gateway refuses the key (4000) and takes the images it queued instead.
    submitting = true;
    const admission = await submit(images)
      .catch(async (error: unknown) => {
        if (!images.length || codeOf(error) !== 4000 || !(error instanceof Error) || !error.message.includes("attachments")) throw error;
        // Uploaded over HTTP, the images are not queued on the session that gateway reads them from.
        if (!queued) await stageAttachments(client, null, target, attachments.filter((a) => a.kind === "image"));
        return submit([]);
      })
      .catch(async (error: unknown) => {
        // Reclaimed without its event reaching here (4001): resumed, a message without files goes once more.
        if (codeOf(error) !== 4001 || refusalOf(error) === "invalid_params" || attachments.length || !inView()) throw error;
        reclaimed = target;
        target = await revived(client, target);
        return submit([]);
      })
      .finally(() => (submitting = false));
    if (admission.status === "cancelled") {
      unlist();
      if (inView())
        batch(() => {
          running.set(false);
          items.update((list) => list.filter((item) => item.id !== pendingId));
          noteCommand(bubble, "The goal was cleared or changed meanwhile: nothing was sent.");
        });
      return false;
    }
    // The user went to another conversation meanwhile: this one's turn is followed in the background.
    if (!inView()) return true;
    generation = Math.max(generation, admission.execution_generation ?? 0);
    items.update((list) => settlePrompt(list, pendingId));
    if (admission.admission_id && running()) awaited = { admission: admission.admission_id, item: pendingId };
    return true;
  } catch (error) {
    if (!inView()) {
      unlist();
      return false;
    }
    // Hermes keeps a message by its submission id: one it took answers with its admission and runs once.
    const again = resubmit && (await sentAgain(error, socket, inView, resubmit).catch(() => null));
    if (again && (await caughtUp().then(inView))) return true;
    unlist();
    if (!inView()) return false;
    batch(() => {
      running.set(false);
      items.update((list) => list.filter((item) => item.id !== pendingId));
      chatFailure.set(lostOnTheWay(error) ? lostMessage : refusalText(error, "The message was not sent."));
    });
    return false;
  } finally {
    for (const [key, value] of outgoing) if (value === sending) outgoing.delete(key);
  }
}

/**
 * Creates the new conversation's session on the gateway, on its agent and folder, and returns its live id; `null` once
 * another conversation opened meanwhile (`mine` is the caller's turn of `opening`). Hermes stores it with its first
 * message: until then the sidebar does not list it.
 */
async function createLive(client: ProfileRequests, mine: number, turn: boolean): Promise<string | null> {
  const on = chatAgent();
  // Its agent is fixed from here: the one it is created on.
  chosenAgent.set(on);
  const folder = workdirPicked() ? workdir() : null;
  const snapshot = await client.request("session.create", {
    request_id: crypto.randomUUID(),
    source: "gui",
    ...(folder ? { cwd: folder.cwd, cwd_explicit: true } : {}),
  });
  if (mine !== opening) return null;
  subscribed(snapshot, on);
  const stored = snapshot.stored_session_id ?? snapshot.session_id;
  created = stored;
  batch(() => {
    liveId.set(snapshot.session_id);
    lastAgent.set(on);
    storedId.set(stored);
    generation = snapshot.execution_generation ?? generation;
    load.set("ready");
  });
  follow(snapshot.session_id, { id: stored, agent: on }, { running: turn, waiting: false });
  adoptInfo(snapshot.info);
  await applyEarlyPicks();
  return snapshot.session_id;
}

/** Shows a command the composer ran and what it printed, in the conversation only. */
export function noteCommand(line: string, output: string, failed = false) {
  items.update((list) => [...list, { id: `command:${pendingIds++}`, kind: "command", command: line.trim(), output, state: failed ? "failed" : "done" }]);
}

/**
 * Runs a slash command on the gateway (`slash.exec` on the conversation, else `command.dispatch`), showing it and what
 * it printed in the conversation; a skill's message is sent, a draft goes back to the composer. A new conversation's
 * session is created first, as its first message would.
 */
export async function runCommand(line: string, depth = 0): Promise<boolean> {
  const command = slashCommandOf(line.trim());
  const client = chatRequests();
  if (!command || !client || !takesMessages()) return false;
  let mine = opening;
  const id = `command:${pendingIds++}`;
  const settle = (output: string, state: "done" | "failed") =>
    mine === opening && items.update((list) => list.map((item) => (item.id === id && item.kind === "command" ? { ...item, output, state } : item)));
  batch(() => {
    items.update((list) => [...list, { id, kind: "command", command: line.trim(), output: "", state: "running" }]);
    chatFailure.set(null);
  });
  let live = liveId();
  if (!live) {
    mine = ++opening;
    try {
      live = await createLive(client, mine, false);
    } catch (error) {
      return !!settle(refusalText(error, "The conversation could not start."), "failed");
    }
    if (!live) return true;
  } else {
    try {
      live = await revived(client, live);
    } catch (error) {
      return !!settle(refusalText(error, "The conversation could not be resumed."), "failed");
    }
  }
  const side = sideAgentOf[command.name];
  if (side) {
    if (!command.arg) return !!settle(sideAgentUsage[side], "failed");
    try {
      const { task_id: task } = await client.request(`prompt.${side}`, { session_id: live, text: command.arg });
      if (!task) settle("Started: its answer comes as a row of its own.", "done");
      else if (mine === opening) items.update((list) => list.map((item) => (item.id === id && item.kind === "command" ? { ...item, task } : item)));
      return true;
    } catch (error) {
      // An older gateway runs it as a slash command.
      if (codeOf(error) !== -32601) return !!settle(refusalText(error, `/${command.name} failed.`), "failed");
    }
  }
  let outcome: SlashOutcome | null = null;
  let execFailure: unknown = null;
  try {
    // A command can run an agent (`/review`, `/compress`) before it answers.
    outcome = slashOutcomeOf(await client.request("slash.exec", { session_id: live, command: line.trim().replace(/^\/+/, "") }, slashTimeoutMs), command.name);
  } catch (error) {
    execFailure = error;
  }
  // A command that timed out or lost the socket may still run: dispatching it again could run it twice.
  if (typeof codeOf(execFailure) === "string") return !!settle(refusalText(execFailure, `/${command.name} failed.`), "failed");
  if (!outcome) {
    try {
      const params = { name: command.name, ...(command.arg ? { arg: command.arg } : {}), session_id: live };
      outcome = slashOutcomeOf(await client.request("command.dispatch", params), command.name);
    } catch (error) {
      // "Not a quick/plugin/skill command" only says the fallback had nothing to add.
      const routing = /not a quick\/plugin\//i.test(messageOf(error, ""));
      return !!settle(refusalText(routing && execFailure ? execFailure : error, `/${command.name} failed.`), "failed");
    }
  }
  if (mine !== opening) return true;
  if (!outcome) return !!settle("The gateway gave no answer.", "failed");
  switch (outcome.kind) {
    case "output":
      settle(outcome.text, "done");
      return true;
    case "alias":
      items.update((list) => list.filter((item) => item.id !== id));
      return depth < 3 && runCommand(`/${outcome.target}${command.arg ? ` ${command.arg}` : ""}`, depth + 1);
    case "prefill":
      settle(outcome.notice ?? "Back in the composer, to edit.", "done");
      draftReturned.emit(outcome.message);
      return true;
    case "send":
      // The message's bubble stands for the command, unless the gateway had something to say first.
      if (outcome.notice) settle(outcome.notice, "done");
      else items.update((list) => list.filter((item) => item.id !== id));
      return sendMessage(outcome.message, [], outcome.shown ?? line, outcome.goalResume ?? undefined);
  }
}

/** The open conversation's live session `live`, or the one it is resumed on when Hermes reclaimed that one. */
async function revived(client: ProfileRequests, live: string): Promise<string> {
  const id = storedId();
  if (live !== reclaimed || !id) return live;
  const mine = opening;
  const snapshot = await client.request("session.resume", { session_id: id, omit_messages: true });
  if (mine !== opening) return snapshot.session_id;
  reclaimed = null;
  subscribed(snapshot, chatAgent());
  deliverOpenRequests(snapshot, chatAgent());
  follow(snapshot.session_id, { id, agent: chatAgent() }, standing(snapshot));
  generation = snapshot.execution_generation ?? generation;
  liveId.set(snapshot.session_id);
  return snapshot.session_id;
}

/** Whether the conversation's last message from the user is `prompt`. */
function lastSaid(prompt: string): boolean {
  const last = items().findLast((item) => item.kind === "user");
  return last?.kind === "user" && last.text.trim() === prompt;
}

/** Steer refusals given before any agent saw the text: the turn is gone, so it goes out as the next prompt. */
const undeliveredSteer = new Set(["execution_not_ready", "stale_generation", "unsupported_control"]);

/**
 * Hands a message to the running turn: Hermes reads it with its tools' next results, or starts the next turn from it.
 * One without attachments goes through the queue (`handOver`); one with them as `session.steer`, `"ended"` when the
 * gateway has no turn running any more.
 */
async function steer(client: ProfileRequests, live: string, prompt: string, attachments: readonly DraftAttachment[], bubble: string): Promise<boolean | "ended"> {
  if (!attachments.length) return handOver(client, live, prompt, bubble);
  const pendingId = sentPromptId(pendingIds++);
  const mine = opening;
  const socket = sockets;
  batch(() => {
    items.update((list) => withSteer(list, pendingId, bubble, Date.now() / 1000, shownOf(attachments)));
    chatFailure.set(null);
  });
  const drop = () => items.update((list) => list.filter((item) => item.id !== pendingId));
  try {
    const upload = countUpload(pendingId, attachments.length);
    const { refs, images } = await stageAttachments(client, chatApi(), live, attachments, { onStaged: upload.staged, early: earlyOf(attachments, chatAgent()) }).finally(upload.done);
    const result = await fenced(mine, (at) =>
      client.request("session.steer", {
        session_id: live,
        execution_generation: at,
        text: promptText(prompt, refs, attachments.filter((a) => a.kind === "image").length),
        ...(images.length ? { attachments: images } : {}),
      }),
    );
    if (result.status === "queued" || result.status === "redirected") return true;
    drop();
    if (result.status === "rejected" && result.delivered !== false) {
      // Sent again as the next prompt, the agent could read it twice: the user decides, with the text back to send.
      if (mine === opening) chatFailure.set(`${agentName(chatAgent())} may have read this message already: send it again once this turn ends if not.`);
      return false;
    }
    return "ended";
  } catch (error) {
    if (undeliveredSteer.has(refusalOf(error) ?? "")) {
      drop();
      return "ended";
    }
    if (mine !== opening) return false;
    if (lostOnTheWay(error)) {
      // The turn may have read it: what the conversation stores says so once the socket is back, else the user decides.
      drop();
      if ((await reconnected(socket)) && (await caughtUp().then(() => lastSaid(prompt)))) return true;
      if (mine === opening) chatFailure.set(`The connection dropped as this message went: ${agentName(chatAgent())} may have read it. Send it again once this turn ends if not.`);
      return false;
    }
    batch(() => {
      drop();
      chatFailure.set(refusalText(error, "The message was not sent."));
    });
    return false;
  }
}

/**
 * The messages handed to the running turn through the queue, by admission, with their bubble: the bubble stands for
 * one in the conversation, not the queue card, until it is read or comes back to the queue. `handed` once
 * `prompt.steer_queued` was answered.
 */
const handedOver = new Map<string, { item: string; handed: boolean }>();

// Refusals of `prompt.steer_queued` that leave the message queued, to run once the turn ends, with nothing to say.
const runsAfter = new Set(["session_idle", "steer_unavailable"]);

/**
 * Hands a message without attachments to the running turn through the queue: admitted under its submission id
 * (`prompt.submit`, `queued`), then handed to the turn (`prompt.steer_queued`). Hermes answers both again as it did the
 * first time, so a dropped socket sends them again without a doubt; a message the turn never reads runs after it.
 */
async function handOver(client: ProfileRequests, live: string, prompt: string, bubble: string): Promise<boolean> {
  const pendingId = sentPromptId(pendingIds++);
  const mine = opening;
  const socket = sockets;
  const submission = crypto.randomUUID();
  batch(() => {
    items.update((list) => withSteer(list, pendingId, bubble, Date.now() / 1000));
    chatFailure.set(null);
  });
  const drop = () => items.update((list) => list.filter((item) => item.id !== pendingId));
  let admission: AdmissionStatus;
  try {
    admission = await retried(mine, socket, client, live, (via, session) =>
      via.request("prompt.submit", { session_id: session, text: prompt, submission_id: submission, queued: true }),
    );
  } catch (error) {
    if (mine === opening)
      batch(() => {
        drop();
        chatFailure.set(lostOnTheWay(error) ? lostMessage : refusalText(error, "The message was not sent."));
      });
    return false;
  }
  if (mine !== opening) return true;
  const id = admission.admission_id;
  if (admission.status === "cancelled") {
    batch(() => {
      drop();
      chatFailure.set("The message was not sent.");
    });
    return false;
  }
  // The turn ended as it went: it starts the next one, which its bubble stands for.
  if (admission.status !== "queued" || !id) return true;
  // A conversation read back drops its bubble: shown again while the turn that will read it runs.
  const shown = () => {
    if (items().some((item) => item.id === pendingId) || !running() || lastSaid(prompt)) return;
    items.update((list) => withSteer(list, pendingId, bubble, Date.now() / 1000));
  };
  const standsFor = (handed: boolean) => {
    handedOver.set(id, { item: pendingId, handed });
    shown();
    queue.update(without(id));
  };
  standsFor(false);
  try {
    await retried(mine, socket, client, live, (via, session) => via.request("prompt.steer_queued", { session_id: session, admission_id: id }));
    if (mine === opening) standsFor(true);
    return true;
  } catch (error) {
    if (mine !== opening) return true;
    handedOver.delete(id);
    const refusal = refusalOf(error) ?? "";
    const lost = lostOnTheWay(error);
    // Started on its own meanwhile, or gone, it is not queued; else it waits in the queue.
    const queued = !lost && refusal !== "admission_started" && refusal !== "not_found";
    animateLayout();
    batch(() => {
      drop();
      if (queued) queue.update((now) => withQueued(now, admittedMessage(id, prompt, 0)));
      if (lost) chatFailure.set(lostHandOver);
      else if (refusal === "not_found") chatFailure.set(`${queueFailure["prompt.steer_queued"]}: ${refusalClause(error, "the gateway did not take it")}.`);
      else if (queued && !runsAfter.has(refusal)) chatFailure.set(`${queueFailure["prompt.steer_queued"]}: ${refusalClause(error, "the gateway did not take it")}. It waits in the queue.`);
    });
    return true;
  }
}

const lostHandOver = "The connection dropped as the message went to this turn: it runs after the turn if the turn did not read it.";

/** Sends `send`, and once more when its answer was lost with the socket (`sentAgain`); the refusal is thrown. */
async function retried<T>(mine: number, socket: number, client: ProfileRequests, live: string, send: (via: ProfileRequests, session: string) => Promise<T>): Promise<T> {
  try {
    return await send(client, live);
  } catch (error) {
    const again = await sentAgain(error, socket, () => mine === opening, send);
    if (again) return again.answer;
    throw error;
  }
}

/** A request whose socket closed before its answer came: the gateway may have taken it. */
const lostOnTheWay = (error: unknown) => codeOf(error) === "lost" || codeOf(error) === "closed";

const lostMessage = "The connection dropped as the message went: once Talari is connected again, check that it arrived before sending it again.";

// How long a message lost with its socket waits for the next one: the reconnection's first tries.
const reconnectWaitMs = 20_000;

/** Resolves once a socket newer than `since` is up, `false` if none comes in time. */
function reconnected(since: number): Promise<boolean> {
  if (sockets !== since) return Promise.resolve(true);
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      off();
      resolve(false);
    }, reconnectWaitMs);
    const off = onGatewayReady((gateway) => {
      if (gateway !== gatewayOf(chatAgent())) return;
      clearTimeout(timer);
      off();
      resolve(true);
    });
  });
}

/**
 * Sends again, once the socket is back, a request whose answer it lost (or that timed out): Hermes answers an exact
 * retry as it did the first, without doing it twice. `null` when it is not sent again: the socket did not come back,
 * or the window moved on (`still`); the retry's refusal is thrown.
 */
async function sentAgain<T>(error: unknown, socket: number, still: () => boolean, send: (client: ProfileRequests, live: string) => Promise<T>): Promise<{ answer: T } | null> {
  const unanswered = codeOf(error) === "timeout" || (lostOnTheWay(error) && (await reconnected(socket)));
  if (!unanswered || !(await caughtUp().then(still))) return null;
  const client = chatRequests();
  const live = liveId();
  if (!client || !live) return null;
  return { answer: await send(client, live) };
}

/**
 * Sends a control of the running turn fenced on its generation; refused as stale, once more on the generation the
 * refusal names, the turn having moved on (a follow-up started) without that reaching here yet.
 */
async function fenced<T>(mine: number, send: (generation: number) => Promise<T>): Promise<T> {
  try {
    return await send(generation);
  } catch (error) {
    if (refusalOf(error) !== "stale_generation" || mine !== opening) throw error;
    const named = error instanceof GatewayError ? error.data?.execution_generation : undefined;
    // Hermes' interrupt and steer refuse without naming the turn: the conversation says which one runs now.
    const fresh = typeof named === "number" ? named : await runningGeneration(mine);
    if (fresh === null || mine !== opening) throw error;
    generation = Math.max(generation, fresh);
    return send(fresh);
  }
}

/** The generation of the open conversation's turn, read from the gateway; `null` when none runs or it did not say. */
async function runningGeneration(mine: number): Promise<number | null> {
  const id = storedId();
  const client = chatRequests();
  if (!id || !client) return null;
  try {
    const snapshot = await client.request("session.resume", { session_id: id, omit_messages: true });
    if (mine !== opening) return null;
    subscribed(snapshot, chatAgent());
    return snapshot.running && typeof snapshot.execution_generation === "number" ? snapshot.execution_generation : null;
  } catch {
    return null;
  }
}

/** Resolves once the turn's end has arrived, `false` after a few seconds without it. */
async function settled(): Promise<boolean> {
  for (let waited = 0; running() && waited < 3_000; waited += 50) await new Promise((resolve) => setTimeout(resolve, 50));
  return !running();
}

/** Reads the open conversation back from the gateway, whose turn ended without its end arriving here; whether it is idle now. */
async function caughtUp(): Promise<boolean> {
  const id = storedId();
  const client = chatRequests();
  const mine = opening;
  if (!id || !client) return false;
  try {
    const snapshot = await client.request("session.resume", { session_id: id });
    if (mine !== opening) return false;
    adoptSnapshot(snapshot);
  } catch {
    return false;
  }
  return !running();
}

// Why a Stop was refused, as the user can act on it.
const stopRefusal: Record<string, string> = {
  stale_generation: "the turn changed elsewhere. Open the conversation again, then stop it",
  runtime_draining: "it is handing its turn over, try again in a moment",
};

/** Stops the running turn; a refusal says so under the conversation. */
export async function stopTurn() {
  const client = chatRequests();
  const live = liveId();
  if (!client || !live || !running()) return;
  const mine = opening;
  try {
    await fenced(mine, (at) => client.request("session.interrupt", { session_id: live, execution_generation: at }));
  } catch (error) {
    if (mine !== opening) return;
    chatFailure.set(`${agentName(chatAgent())} did not stop: ${refusalClause(error, "the gateway did not answer", stopRefusal)}.`);
  }
}

/** Lets the lost message go, so the ones behind it go on; whether the gateway took it. A refusal says so. */
export async function discardLostTurn(): Promise<boolean> {
  const client = chatRequests();
  const live = liveId();
  const lost = lostTurn();
  if (!client || !live || !lost) return false;
  const mine = opening;
  try {
    await client.request("prompt.resolve_unknown", { session_id: live, admission_id: lost.admission, execution_generation: lost.generation });
  } catch (error) {
    if (mine === opening) chatFailure.set(`The lost message was not let go: ${refusalClause(error, "the gateway did not answer")}.`);
    return false;
  }
  if (mine === opening && lostTurn()?.admission === lost.admission) lostTurn.set(null);
  return mine === opening;
}

/** Lets the lost message go, then sends it again. */
export async function retryLostTurn() {
  const text = lostTurn()?.text;
  if (text && (await discardLostTurn())) await sendMessage(text);
}

/** Answers an approval card; an allow of a schedule card names the tasks kept. A refusal says why under the conversation. */
export async function answerApproval(promptId: string, choice: ApprovalChoice) {
  const client = chatRequests();
  const live = liveId();
  if (!client || !live) return;
  const item = items().find((i): i is Extract<ChatItem, { kind: "approval" }> => i.kind === "approval" && i.promptId === promptId);
  const include = choice !== "deny" && item?.jobs?.length ? approvalKeeps(item) : null;
  if (include && !include.length) return;
  const mine = opening;
  try {
    await client.request(
      "approval.respond",
      { session_id: live, execution_generation: promptGeneration(promptId), prompt_id: promptId, choice, ...(include ? { include } : {}) },
      300_000,
    );
    chatFailure.set(null);
  } catch (error) {
    if (mine === opening) chatFailure.set(`The answer was not sent: ${refusalClause(error, "the gateway did not take it")}.`);
  }
}

/** Answers a question card (`null` skips it). The card shows the answer at once and reopens if it was not sent. */
export async function answerClarify(promptId: string, reply: { answer: string; shown: string } | null) {
  const client = chatRequests();
  const live = liveId();
  if (!client || !live) return;
  const asked = promptGeneration(promptId);
  settleQuestion(promptId, reply ? "answered" : "skipped", reply?.shown);
  try {
    const result = await client.request(
      "clarify.respond",
      { session_id: live, execution_generation: asked, prompt_id: promptId, answer: reply?.answer ?? "" },
      300_000,
    );
    // Someone answered it first, or it timed out: this answer did not count.
    if (result?.status === "already_resolved" && live === liveId()) settleQuestion(promptId, "closed");
  } catch {
    if (live !== liveId()) return;
    settleQuestion(promptId, "open");
    chatFailure.set("The answer was not sent.");
  }
}

/** Whether `item` offers React now: a stored message at once, another only while it is the newest of its kind (tracked where it is read). */
export function reactionOffered(item: ChatItem): boolean {
  if (!liveId() || !takesReactions(item)) return false;
  if (item.row !== undefined) return true;
  // As `reactionTarget` finds it: the newest of its kind, a reply only once its turn is stored.
  return item.kind === "assistant" ? !running() && newestReply() === item.id : newestMessage() === item.id;
}

// The newest message and reply that can take a reaction, read once for every row rather than by each as a reply streams.
const newestOf = (kind: "user" | "assistant") => computed(() => items().findLast((each) => each.kind === kind && takesReactions(each))?.id ?? null);
const newestMessage = newestOf("user");
const newestReply = newestOf("assistant");

/** Leaves the user's reaction `emoji` on the message `id`, or takes it off when it is theirs: shown at once, settled by the gateway, put back on a refusal. */
export async function reactToMessage(id: string, emoji: string) {
  const client = chatRequests();
  const live = liveId();
  const item = items().find((each) => each.id === id);
  const target = reactionTarget(items(), id, running());
  if (!client || !live || !target || (item?.kind !== "user" && item?.kind !== "assistant")) return;
  const before = item.reactions ?? [];
  animateLayout();
  items.update((list) => withReactions(list, id, pressReaction(before, emoji)));
  try {
    const result = await client.request("message.react", { session_id: live, emoji: reactionSent(before, emoji), ...target });
    if (live !== liveId() || !Array.isArray(result?.reactions)) return;
    items.update((list) => withReactions(list, id, reactionsOf(result.reactions), integer(result.row_id) ?? undefined));
  } catch (error) {
    if (live !== liveId()) return;
    animateLayout();
    items.update((list) => withReactions(list, id, before));
    chatFailure.set(`The reaction was not left: ${refusalClause(error, "the gateway did not take it")}.`);
  }
}

/**
 * Queues a message while a turn runs (Option-Return): Hermes runs it as its own turn once the running one ends. A turn
 * that ended meanwhile takes it as an ordinary message.
 */
export async function queueMessage(text: string, attachments: readonly DraftAttachment[] = []): Promise<boolean> {
  const prompt = text.trim();
  const client = chatRequests();
  const live = liveId();
  if ((!prompt && !attachments.length) || !client || tooManyImages(attachments)) return false;
  if (!running() || !live) return sendMessage(text, attachments);
  const mine = opening;
  const socket = sockets;
  const submission = crypto.randomUUID();
  let submit: ((via: ProfileRequests, session: string) => Promise<AdmissionStatus>) | null = null;
  chatFailure.set(null);
  try {
    const { refs, images } = await stageAttachments(client, chatApi(), live, attachments, { early: earlyOf(attachments, chatAgent()) });
    submit = (via, session) =>
      via.request("prompt.submit", {
        session_id: session,
        text: promptText(prompt, refs, attachments.filter((a) => a.kind === "image").length),
        submission_id: submission,
        queued: true,
        ...(images.length ? { attachments: images } : {}),
      });
    const admission = await submit(client, live);
    if (mine !== opening) return true;
    if (admission.status === "queued" && admission.admission_id) {
      animateLayout();
      queue.update((now) => withQueued(now, admittedMessage(admission.admission_id!, prompt, attachments.length)));
    }
    return true;
  } catch (error) {
    let failure = error;
    try {
      // Sent again under its submission id, it is queued once: the conversation read back shows it in the queue.
      if (submit && (await sentAgain(error, socket, () => mine === opening, submit)) && (await caughtUp().then(() => mine === opening))) return true;
    } catch (refused) {
      failure = refused;
    }
    if (mine === opening) chatFailure.set(lostOnTheWay(failure) ? lostQueued : refusalText(failure, "The message was not queued."));
    return false;
  }
}

const lostQueued = "The connection dropped as the message was queued: once Talari is connected again, check the queue before queuing it again.";

type QueueAction = "prompt.cancel" | "prompt.steer_queued" | "prompt.send_queued_next";

const queueFailure: Record<QueueAction, string> = {
  "prompt.cancel": "The message was not removed",
  "prompt.steer_queued": "The message was not sent in this turn",
  "prompt.send_queued_next": "The message was not sent now",
};

/** Runs an action on a queued message: its line moves at once, and comes back with the refusal if the gateway keeps it. */
async function onQueued(admission: string, method: QueueAction, shown: (now: Queue) => Queue): Promise<boolean> {
  const client = chatRequests();
  const live = liveId();
  if (!client || !live) return false;
  const mine = opening;
  const socket = sockets;
  const before = queue();
  animateLayout();
  queue.set(shown(before));
  chatFailure.set(null);
  const send = (via: ProfileRequests, session: string) => via.request(method, { session_id: session, admission_id: admission });
  try {
    await send(client, live);
    return true;
  } catch (error) {
    let failure = error;
    let readBack = false;
    try {
      // Hermes answers an exact retry of a queue control as it did the first: the queue read back shows where it is.
      readBack = !!(await sentAgain(error, socket, () => mine === opening, send));
      if (readBack && (await caughtUp().then(() => mine === opening))) return true;
    } catch (refused) {
      failure = refused;
      readBack = true;
    }
    if (mine !== opening) return false;
    animateLayout();
    // Read back once the socket came back, the queue already shows where the message is.
    if (!readBack) queue.set(before);
    chatFailure.set(`${queueFailure[method]}: ${refusalClause(failure, "the gateway did not take it")}.`);
    return false;
  }
}

const without = (admission: string) => (now: Queue): Queue => ({ ...now, messages: now.messages.filter((m) => m.admission !== admission) });

/** Takes a queued message out of the queue. */
export const removeQueued = (admission: string) => onQueued(admission, "prompt.cancel", without(admission));

/** Hands a queued message to the running turn, which reads it after its current step. */
export const steerQueued = (admission: string) =>
  onQueued(admission, "prompt.steer_queued", (now) => ({
    ...now,
    messages: now.messages.map((m) => (m.admission === admission ? { ...m, steering: true, steer: false, sendNow: false, edit: false } : m)),
  }));

/** Stops the running turn and runs a queued message next, ahead of the others. */
export const sendQueuedNow = (admission: string) => onQueued(admission, "prompt.send_queued_next", without(admission));

const queuedEdited = emitter<[text: string]>();

/** Hears the text of a queued message taken out to be edited, for the composer. */
export const onQueuedEdit = (listener: (text: string) => void) => queuedEdited.on(listener);

/** Takes a queued message out of the queue and hands its text to the composer. */
export async function editQueued(admission: string) {
  const message = queue().messages.find((m) => m.admission === admission);
  if (message && (await removeQueued(admission))) queuedEdited.emit(message.text);
}

/** Lets the queue a Stop held run. */
export async function resumeQueue() {
  const client = chatRequests();
  const live = liveId();
  if (!client || !live) return;
  try {
    await client.request("prompt.resume_queue", { session_id: live });
  } catch (error) {
    if (live === liveId()) chatFailure.set(`The queue did not resume: ${refusalClause(error, "the gateway did not take it")}.`);
  }
}

function settleQuestion(promptId: string, state: "open" | "answered" | "skipped" | "closed", shown = "") {
  animateLayout();
  items.update((list) => withClarifyState(list, promptId, state, shown));
}

/** The turn a prompt belongs to, for its answer's fence. */
function promptGeneration(promptId: string): number {
  const item = items().find((i) => (i.kind === "approval" || i.kind === "clarify") && i.promptId === promptId);
  return (item?.kind === "approval" || item?.kind === "clarify") && item.generation !== undefined ? item.generation : generation;
}

/** Switches the conversation's model from its next turn; a new conversation takes it with its first message. */
export async function setChatModel(model: string, provider: string, confirm?: string): Promise<PickOutcome> {
  return pick({ model, provider }, "model", { model, provider, ...(confirm ? { confirm } : {}) });
}

/** Sets how hard the conversation thinks from its next turn (`none`: not at all). */
export async function setChatEffort(effort: string): Promise<PickOutcome> {
  return pick({ effort }, "reasoning", { effort });
}

async function pick(change: Partial<ChatPolicy>, operation: "model" | "reasoning", payload: Record<string, unknown>): Promise<PickOutcome> {
  const before = picked();
  picked.update((now) => ({ ...now, ...change }));
  chatFailure.set(null);
  // Not created yet: the first message applies it.
  if (!liveId()) return { kind: "applied" };
  const mine = opening;
  try {
    const result = await mutate(operation, payload);
    // Another conversation opened meanwhile: its picks are its own, and a confirmation would land on it.
    if (mine !== opening) return { kind: "left" };
    if (result?.status === "confirmation_required") {
      picked.set(before);
      return { kind: "confirm", token: result.confirm ?? "", message: result.confirm_message ?? "" };
    }
    // Applied now: the conversation's policy is the pick. Deferred: it stays shown as picked until the next turn takes it.
    if (result?.status !== "deferred") {
      batch(() => {
        policy.update((now) => ({ ...now, ...change }));
        picked.set(before);
      });
    }
    return { kind: "applied" };
  } catch (error) {
    if (mine !== opening) return { kind: "left" };
    picked.set(before);
    const what = operation === "model" ? "model" : "reasoning effort";
    chatFailure.set(`The ${what} was not changed${error instanceof Error && error.message ? `: ${error.message}` : "."}`);
    return { kind: "failed" };
  }
}

const pickToConfirm = emitter<[model: string, provider: string, ask: { token: string; message: string }]>();

/**
 * Runs `listener` when a model picked out of sight of the gateway's answer turns out to need a confirmation: before the
 * conversation existed, or during a turn, asked as it ended.
 */
export const onPickToConfirm = pickToConfirm.on;

// Why Hermes did not apply a pick deferred to the turn's end (`gateway/session_deferred_pick.py`).
const deferredRefusals: Record<string, string> = {
  provider_reauth_required: "its provider asks you to sign in again",
  model_resolution_failed: "Hermes could not set that model up",
  reasoning_resolution_failed: "Hermes could not set that level",
};

/**
 * A model or level picked during a turn that Hermes did not apply as it ended: the pick no longer shows, the model kept
 * does, and the user reads why, or is asked to confirm a guarded model.
 */
function settleDeferredPick(event: Extract<GatewayEvent, { type: "session.updated" }>) {
  const model = event.operation === "model";
  if ((!model && event.operation !== "reasoning") || (event.status !== "refused" && event.status !== "confirmation_required")) return;
  batch(() => {
    picked.update((now) => {
      const left = { ...now };
      // A newer pick made since is not this one.
      if (model && (!event.targetModel || left.model === event.targetModel)) {
        delete left.model;
        delete left.provider;
      }
      if (!model) delete left.effort;
      return left;
    });
    if (model && event.model) policy.update((now) => ({ ...now, model: event.model, provider: event.provider || now.provider }));
  });
  if (event.status === "confirmation_required") {
    if (model && event.confirm && event.targetModel) pickToConfirm.emit(event.targetModel, event.targetProvider, { token: event.confirm, message: event.confirmMessage });
    return;
  }
  // Hermes' own words when it gives them (the provider's error), else what its reason means.
  const refusal = new GatewayError(event.detail || event.reason, "refused", event.reason || null);
  const why = refusalClause(refusal, "Hermes did not take it", event.detail ? {} : deferredRefusals);
  chatFailure.set(`The ${model ? "model" : "reasoning effort"} was not changed: ${why}.`);
}

/** The conversation's picks made before it existed, now that it does. */
async function applyEarlyPicks() {
  const { model, provider, effort } = picked();
  if (model && provider) {
    const outcome = await pick({ model, provider }, "model", { model, provider });
    if (outcome.kind === "confirm") pickToConfirm.emit(model, provider, outcome);
  }
  if (effort) await pick({ effort }, "reasoning", { effort });
}

/** Takes the last turn back and sends its message again, as it was. */
export async function retryLastTurn(): Promise<boolean> {
  const turn = chatLastTurn();
  const message = turn?.resendable ? userText(turn.message) : null;
  if (!message) return false;
  const rewound = await rewindLastTurn();
  return rewound ? sendMessage(resendText(rewound.content) ?? message) : false;
}

/** Takes the last turn back; its message's text goes back to the composer (`onDraftReturned`), to send again. */
export async function undoLastTurn(): Promise<boolean> {
  const turn = chatLastTurn();
  const message = turn ? userText(turn.message) : null;
  if (message === null) return false;
  const rewound = await rewindLastTurn();
  if (!rewound) return false;
  if (message) draftReturned.emit(message);
  return true;
}

/** Whether a branch is being made from the open conversation (tracked where it is read). */
export const chatBranching = () => branching();

/** Where a branch from `item` ends: its stored row, all of the conversation from the last answer when no row is known, or `undefined` where it cannot. */
export function branchPoint(item: Extract<ChatItem, { kind: "assistant" }>): number | null | undefined {
  if (item.row !== undefined) return item.row;
  return chatLastTurn()?.answer === item.id ? null : undefined;
}

const branchRefusal: Record<string, (agent: string) => string> = {
  session_busy: (agent) => `${agent} is still on this turn: branch from it once it ends.`,
};

/**
 * Copies the open conversation through `row` (all of it when null) into a new one (`session.mutate` branch), lists it
 * and opens it; the gateway titles it after this one.
 */
export async function branchConversation(row: number | null): Promise<boolean> {
  if (branching() || !chatRequests() || !storedId()) return false;
  const parent = title();
  batch(() => {
    branching.set(true);
    chatFailure.set(null);
  });
  try {
    const receipt = await mutate("branch", row === null ? {} : { through_message_id: row });
    const child = receipt?.branched_session_id;
    if (!child) return false;
    const on = chatAgent();
    addSession({ id: child, profile: profileOf(on), agent: on, title: null, preview: parent ?? "", last_active: Date.now() / 1000 });
    await openConversation({ id: child, agent: on });
    void refreshSessions();
    return true;
  } catch (error) {
    const reason = branchRefusal[refusalOf(error) ?? ""]?.(agentName(chatAgent()));
    chatFailure.set(reason ?? refusalText(error, "The conversation was not branched."));
    return false;
  } finally {
    branching.set(false);
  }
}

const userText = (id: string) => {
  const item = items().find((one) => one.id === id);
  return item?.kind === "user" ? item.text : null;
};

/**
 * Takes the open conversation's last turn back (`session.mutate` rewind, `hermes_cli/gateway_chat_commands.py`): the
 * gateway drops the user's last message and all after it, named by its stored row from a fresh snapshot, then the
 * conversation is read again. The message it dropped, or null when nothing was taken back.
 */
async function rewindLastTurn(): Promise<{ content: unknown } | null> {
  const client = chatRequests();
  const stored = storedId();
  if (!client || !stored || running() || rewinding()) return null;
  batch(() => {
    rewinding.set(true);
    chatFailure.set(null);
  });
  try {
    const before = await client.request("session.resume", { session_id: stored });
    if (storedId() !== stored) return null;
    adoptSnapshot(before);
    const target = lastUserRow(before.messages ?? []);
    if (target === null) return null;
    const receipt = await mutate("rewind", { target_message_id: target });
    if (!receipt?.rewound_count) return null;
    const after = await client.request("session.resume", { session_id: stored });
    if (storedId() !== stored) return null;
    animateLayout();
    adoptSnapshot(after);
    return { content: receipt.target_message?.content };
  } catch (error) {
    chatFailure.set(refusalText(error, "The last turn was not taken back."));
    return null;
  } finally {
    rewinding.set(false);
  }
}

/** A fenced change of the open conversation: it names the revision it read, and retries once on the fresh one if it moved. */
async function mutate(operation: RpcParams<"session.mutate">["operation"], payload: Record<string, unknown>): Promise<MutationReceipt | null> {
  const client = chatRequests();
  const api = chatApi();
  const live = liveId();
  const stored = storedId();
  if (!client || !api || !live || !stored) return null;
  const identity = await api.identity(stored);
  const send = (revision: number, turn: number) =>
    client.request("session.mutate", {
      session_id: live,
      request_id: identity.request_id,
      expected_revision: revision,
      expected_generation: turn,
      operation,
      payload,
    });
  try {
    return await send(identity.expected_revision, identity.expected_generation ?? generation);
  } catch (error) {
    const fresh = error instanceof GatewayError && (error.reason === "revision_conflict" || error.reason === "stale_generation") ? error.data : null;
    if (typeof fresh?.revision !== "number") throw error;
    return send(fresh.revision, typeof fresh.execution_generation === "number" ? fresh.execution_generation : generation);
  }
}

function adoptInfo(info: SessionInfo | null | undefined) {
  if (!info) return;
  batch(() => {
    const next = {
      model: info.model ?? policy().model,
      provider: info.provider ?? policy().provider,
      effort: info.reasoning_effort !== undefined ? normalizeEffort(info.reasoning_effort) : policy().effort,
    };
    policy.set(next);
    // A pick the gateway now reports is no longer pending.
    picked.update((now) => {
      const left = { ...now };
      if (left.model && left.model === next.model) {
        delete left.model;
        delete left.provider;
      }
      if (left.effort && left.effort === next.effort) delete left.effort;
      return left;
    });
    if (info.usage) usage.set(info.usage);
    const lost = lostTurnOf(info.pending);
    if (lost !== undefined) lostTurn.set(lost);
    adoptQueue(info.pending, info.queue_held);
    if (info.cwd) workdir.set({ cwd: info.cwd, branch: info.branch || null });
  });
}

/** The queue as Hermes lists it now, when the list is there; its moves close up the card. */
function adoptQueue(pending: unknown, held: boolean | null | undefined) {
  const listed = queuedOf(pending);
  if (!listed) return;
  const back: string[] = [];
  const messages = listed.filter((message) => {
    const mine = handedOver.get(message.admission);
    if (!mine) return true;
    if (!mine.handed || message.steering) return false;
    // Back in the queue, the turn never read it: it runs after it, from the card.
    handedOver.delete(message.admission);
    back.push(mine.item);
    return true;
  });
  for (const [admission, mine] of handedOver) if (mine.handed && !listed.some((message) => message.admission === admission)) handedOver.delete(admission);
  if (back.length) items.update((list) => list.filter((item) => !back.includes(item.id)));
  const now = queue();
  const same = messages.length === now.messages.length && messages.every((message, i) => message.admission === now.messages[i]?.admission && message.steering === now.messages[i]?.steering);
  if (same && !!held === now.held) return;
  animateLayout();
  queue.set({ messages, held: !!held });
}

/** Keeps the window's subscription to a session of `agent` it resumed or created. */
function subscribed(snapshot: SessionSnapshot, agent: Agent) {
  if (snapshot.subscription_id) subscriptions.set(snapshot.session_id, { subscription: snapshot.subscription_id, gateway: gatewayOf(agent) });
}

/** Lets go of the subscriptions to `gateway`'s sessions: its socket is gone. */
function unsubscribeAll(gateway: string) {
  for (const [live, of] of subscriptions) if (of.gateway === gateway) subscriptions.delete(live);
}

/** Asks again what `agent`'s gateway still waits on from its windows (a sudo password, a secret), lost with a socket. */
function deliverOpenRequests(snapshot: SessionSnapshot, agent: Agent) {
  const client = clientAt(gatewayOf(agent));
  for (const open of snapshot.open_requests ?? []) {
    if (typeof open.id === "string" && typeof open.method === "string") client?.deliverRequest({ id: open.id, method: open.method, params: record(open.params) });
  }
}

/** Where a resumed conversation stands: its turn running, waiting on the user, or failed out of sight. */
const standing = (snapshot: SessionSnapshot): FollowedState => ({
  running: !!snapshot.running,
  waiting: !!snapshot.prompts?.length || !!snapshot.pending_connection,
  failed: !snapshot.running && !!snapshot.inflight?.error,
});

function adoptSnapshot(snapshot: SessionSnapshot) {
  cursor = snapshot.replay_epoch && snapshot.last_sequence !== undefined ? { live: snapshot.session_id, epoch: snapshot.replay_epoch, seq: snapshot.last_sequence } : null;
  subscribed(snapshot, chatAgent());
  deliverOpenRequests(snapshot, chatAgent());
  const id = storedId();
  if (id) follow(snapshot.session_id, { id, agent: chatAgent() }, standing(snapshot));
  adoptInfo(snapshot.info);
  batch(() => {
    liveId.set(snapshot.session_id);
    lostTurn.set(lostTurnOf(snapshot.pending) ?? null);
    queue.set(emptyQueue);
    // The bubbles go with the items read again: a message still handed to the turn shows in the queue card.
    handedOver.clear();
    adoptQueue(snapshot.pending, snapshot.queue_held);
    const stored = fromRows(snapshot.messages ?? []);
    const turn = snapshot.running ? withInflight(stored, snapshot.inflight) : withFailedTurn(stored, snapshot.inflight);
    items.set(withPrompts(turn, snapshot.prompts ?? [], snapshot.execution_generation, snapshot.pending_connection));
    title.set(snapshot.info?.title ?? null);
    running.set(!!snapshot.running);
    drafting.set(null);
    generation = snapshot.execution_generation ?? 0;
    load.set("ready");
    suggestion.set(noSuggestion);
    resetPlan();
    // An idle conversation's last plan is history: its turn ended before it was done, or it was done.
    const resumed = snapshot.running ? parseTaskPlan(snapshot.todo_state) : null;
    if (resumed) takePlan(resumed);
  });
}

function onEvent(event: GatewayEvent, gateway: string) {
  if (!event.sessionId) return;
  const shown = event.sessionId === liveId() && gateway === gatewayOf(chatAgent());
  if (event.type === "session.reclaimed") {
    subscriptions.delete(event.sessionId);
    if (shown) reclaimed = event.sessionId;
    else onBackgroundEvent(event, event.sessionId, gateway);
    return;
  }
  if (!shown) return onBackgroundEvent(event, event.sessionId, gateway);
  if (heldEvents) return void heldEvents.push(event);
  if (shownBefore(event)) return;
  // The gateway dropped this socket's subscription: nothing more comes until the conversation is resumed.
  if (event.type === "session.replay_gap") return void resync();
  if (event.generation !== undefined) generation = Math.max(generation, event.generation);
  if (event.type === "message.cancelled") return dropAwaited(event.admissionId);
  watchSettle(event);
  // The turn's steps fold under its "Worked for" line as it ends.
  if (event.type === "message.complete" && running()) animateLayout();
  // A question answered elsewhere or timed out: its choices leave as they do on an answer.
  if (event.type === "clarify.settled") animateLayout();
  // Stopped, the turn drops the messages it had not read: their text goes back to the composer.
  const dropped =
    event.type === "message.complete" && event.status === "interrupted"
      ? items().filter(isWaitingSteer).map((item) => (item.kind === "user" ? item.text : ""))
      : [];
  batch(() => {
    items.update((list) => applyEvent(list, event, Date.now() / 1000));
    suggestion.update((track) => trackSuggestion(track, event));
    if (event.type === "tool.generating") drafting.set(event.name || null);
    else if (draftEnds.has(event.type)) drafting.set(null);
    if (event.type === "message.start") running.set(true);
    if (event.type === "message.complete") running.set(false);
    if (event.type === "message.start" || event.type === "message.complete") awaited = null;
    if (event.type === "status.update") compacting.set(event.kind === "compacting");
    else if (compactionEnds.has(event.type)) compacting.set(false);
    if (event.type === "thinking.delta") waiting.set(event.wait);
    else if (waitEnds.has(event.type)) waiting.set(null);
    if (event.type === "session.title" && event.title !== null) title.set(event.title);
  });
  if (dropped.length) draftReturned.emit(dropped.join("\n"));
  if (event.type === "session.info") adoptInfo(event.info);
  if (event.type === "session.updated") settleDeferredPick(event);
  if (event.type === "session.usage" && event.usage) usage.set(event.usage);
  if (event.type === "todo.updated" && event.plan) takePlan(event.plan);
  // A turn that ends before its plan is done takes it along; a finished one keeps its moment.
  if (event.type === "message.complete") endPlan();
  const open = currentConversation();
  if (open) emitOpenEvent(open, event, items());
}

/** The message sent from here never ran, its admission settled first: its turn ends and its text goes back to the composer. */
function dropAwaited(admission: string) {
  if (awaited?.admission !== admission) return;
  const { item } = awaited;
  awaited = null;
  const bubble = items().find((each) => each.id === item);
  const text = bubble?.kind === "user" ? bubble.text : "";
  batch(() => {
    running.set(false);
    items.update((list) => list.filter((each) => each.id !== item));
  });
  endPlan();
  if (text) draftReturned.emit(text);
}

/** A turn whose end never came here: once session.info says the conversation is idle, and nothing started after, it ends. */
function watchSettle(event: GatewayEvent) {
  const starts = event.type === "message.start" || (event.type === "session.info" && event.info.running === true);
  if (starts || event.type === "message.complete") {
    if (settling) clearTimeout(settling);
    settling = null;
    return;
  }
  if (event.type !== "session.info" || event.info.running !== false || settling || !running()) return;
  const mine = opening;
  settling = setTimeout(() => {
    settling = null;
    if (mine !== opening || !running() || submitting || awaited) return;
    running.set(false);
    endPlan();
  }, settleDelayMs);
}

// What shows the model moved on from writing a call: a draft can be dropped without its call ever starting.
const draftEnds = new Set<GatewayEventType>(["message.start", "message.delta", "reasoning.delta", "reasoning.available", "message.interim", "message.complete", "tool.start", "tool.complete", "error"]);

// What shows the turn moved on from compacting, when no status line said so.
const compactionEnds = new Set<GatewayEventType>(["message.start", "message.delta", "reasoning.delta", "reasoning.available", "message.complete", "tool.start"]);

// What shows the model answers again, when no status line cleared the wait.
const waitEnds = new Set<GatewayEventType>(["message.start", "message.delta", "reasoning.delta", "message.complete", "tool.generating", "tool.start"]);

const draftReturned = emitter<[text: string]>();

/** Hears the text of messages a stopped turn dropped before reading them, for the composer to take back. */
export const onDraftReturned = draftReturned.on;

onGatewayEvent(onEvent);

// Images attached to the open conversation's draft go up at once, for its agent.
onAttachmentsAdded((attachments) => uploadEarly(attachments, chatAgent()));

// The open conversation is archived or deleted: start a new one, and before a delete end its live session on the
// gateway (it refuses to delete a session that is still live), stopping its turn first.
// A conversation on an agent the gateway no longer has (deleted in Agent Settings) gives way to a new one.
onProfilesLoaded((rows, gateway) => {
  const on = chosenAgent();
  if (on && gatewayOf(on) === gateway && rows.length > 0 && !rows.some((row) => row.agent === on)) newConversation();
});

onSessionLeaving(async (id, reason) => {
  unfollow(id);
  if (storedId() !== id) return;
  const client = chatRequests();
  const live = liveId();
  const wasRunning = running();
  const turn = generation;
  const on = chatAgent();
  newConversation();
  if (reason === "archive") closedByArchive = { id, agent: on };
  if (reason !== "delete" || !client || !live) return;
  // Neither is fatal: a turn still running makes the delete itself fail (`session_busy`), and the row comes back.
  if (wasRunning) await client.request("session.interrupt", { session_id: live, execution_generation: turn }).catch(() => {});
  // The window lets go of it before the delete: a plain detach, as an end reason would have the owner end its row.
  const subscription = subscriptionOf(live);
  subscriptions.delete(live);
  if (subscription) await client.request("session.detach", { session_id: live, subscription_id: subscription }).catch(() => {});
});

// Unarchived while the window still shows the empty conversation its archive left: open it again.
onSessionRestored((id) => {
  if (id === closedByArchive?.id && !storedId() && !items().length) void openConversation(closedByArchive);
});

onSessionRenamed((id, next) => {
  if (storedId() === id) title.set(next);
});

// The conversations followed in the background, resumed without their messages: their turns are heard again.
onFollowLost((conversations) => {
  for (const conversation of conversations) if (conversation.id !== storedId()) void refollow(conversation);
});

async function refollow(conversation: ConversationRef) {
  const client = agentRequests(conversation.agent);
  const { id } = conversation;
  if (!client) return;
  try {
    const snapshot = await client.request("session.resume", { session_id: id, omit_messages: true });
    if (storedId() === id) return;
    subscribed(snapshot, conversation.agent);
    deliverOpenRequests(snapshot, conversation.agent);
    follow(snapshot.session_id, conversation, standing(snapshot));
  } catch {
    // Gone meanwhile (deleted elsewhere): it is no longer followed, as before it was opened.
  }
}

// How many sockets of the open conversation's gateway came up: a request lost with its own tells whether a newer one
// is there to ask.
let sockets = 0;

// After a reconnection the socket is subscribed to nothing: resume the open conversation when it is that gateway's.
onGatewayReady((gateway) => {
  unsubscribeAll(gateway);
  if (gateway !== gatewayOf(chatAgent())) return;
  sockets++;
  void resync();
});
onGatewayForgotten((gateway) => {
  unsubscribeAll(gateway);
  if (gatewayOf(chatAgent()) === gateway) newConversation();
  const last = lastAgent();
  if (last && gatewayOf(last) === gateway) lastAgent.set(null);
});
