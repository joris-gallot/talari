// The open conversation: its items, its running turn, and the commands on it.
import { batch, computed, LayoutAnimation, reduceMotion, signal } from "nsh";
import { promptText } from "../gateway/attachments";
import { type Attention, attentionFor } from "../gateway/attention";
import { type ProfileRequests, RpcError } from "../gateway/client";
import { normalizeEffort } from "../gateway/models";
import { newConversationProfile } from "../gateway/profiles";
import type { AdmissionStatus, ApprovalChoice, AttachedFile, AttachedImage, BranchReceipt, PromptAttachment, GatewayEvent, ModelConfirmation, RewindReceipt, SessionInfo, SessionSnapshot, Usage } from "../gateway/protocol";
import { dismissSuggestion, noSuggestion, offeredSuggestion, trackSuggestion } from "../gateway/suggestion";
import { parseTaskPlan, planActive, planStep, type Task, type TaskPlan } from "../gateway/tasks";
import { applyEvent, type ChatItem, fromRows, isWaitingSteer, lastTurn, lastUserRow, resendText, sentPromptId, settlePrompt, withClarifyState, withPendingPrompt, withPrompts, withSteer } from "../gateway/transcript";
import { gateway, gatewayApi, onGatewayEvent, onGatewayForgotten, onGatewayReady } from "./connection";
import { layoutFade, layoutMove } from "../ui/motion";
import type { DraftAttachment } from "./composer";
import { defaultProfile, onProfilesLoaded, profileList, profileRow } from "./profiles";
import { addSession, findSession, onSessionLeaving, onSessionRenamed, onSessionRestored, profileFilter, refreshSessions } from "./sessions";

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
const title = signal<string | null>(null);
const running = signal(false);
const load = signal<ChatLoad>("empty");
const sendError = signal<string | null>(null);
const policy = signal<ChatPolicy>(noPolicy);
// A pick the gateway keeps for the next turn, or made before the conversation exists: shown over `policy` until it
// says so itself.
const picked = signal<Partial<ChatPolicy>>({});
const usage = signal<Usage | null>(null);
const plan = signal<Task[]>([]);
const suggestion = signal(noSuggestion);
const planOpen = signal(true);
// A turn being taken back: no other one, and no Retry or Edit, until it is.
const rewinding = signal(false);
const branching = signal(false);
// The open conversation's profile: its own once it exists, else the one picked for it, `null` while none is.
const chosenProfile = signal<string | null>(null);
// The profile of the conversation opened last, which a new one starts on when the sidebar is not filtered.
const lastProfile = signal<string | null>(null);
let planRevision = -1;
let planTimer: ReturnType<typeof setTimeout> | null = null;
let generation = 0;
let opening = 0;
let pendingIds = 0;
// The conversation created for a first message the gateway has not admitted yet: not in the sidebar until it is.
let unlisted: string | null = null;
// The open conversation when it began as a new one in this window, until another one opens.
let created: string | null = null;
// The conversation an archive closed, until another one opens: undoing the archive brings it back.
let closedByArchive: string | null = null;
// The live sessions this window opened, to their stored ids: the gateway keeps sending a conversation's events here
// after another one opens, until the connection drops.
const followed = new Map<string, string>();
// What each conversation in the background streamed since its turn started, for its notification's text.
const backgroundItems = new Map<string, ChatItem[]>();
// The profile of each conversation the window has seen, for one opened again by id (a notification, a reconnection).
const profileOf = new Map<string, string | null>();

/** What the conversation shows (tracked where it is read). */
export const chatItems = () => items();

/**
 * The profile the open conversation is on: its own once it exists; a new one's as picked, else the sidebar's filter, the
 * last conversation's or the default (`null` on a gateway without profiles; tracked where it is read).
 */
export const chatProfile = computed(() =>
  storedId() || chosenProfile() ? chosenProfile() : newConversationProfile(profileList(), profileFilter(), lastProfile(), defaultProfile()),
);

/** Whether the open conversation can still move to another profile: it has no message yet (tracked where it is read). */
export const chatProfileOpen = () => !storedId() && !liveId() && !running();

/** Moves the new conversation to another profile before its first message; its model becomes that profile's default. */
export function setChatProfile(name: string) {
  if (!chatProfileOpen() || !profileRow(name) || name === chatProfile()) return;
  batch(() => {
    chosenProfile.set(name);
    picked.set({});
    policy.set(noPolicy);
  });
}

/** The requests of the open conversation, on its profile; `null` while offline. */
const requests = (): ProfileRequests | null => gateway()?.forProfile(chatProfile()) ?? null;

/** The stored id of the open conversation, `null` for a new one (tracked where it is read). */
export const currentSessionId = () => storedId();

/** Whether `id`, the open conversation, began as a new one here: its first message created it. */
export const createdHere = (id: string | null) => id !== null && id === created;

/** The last turn's ends while it can be taken back: idle, loaded and live (tracked where it is read). */
export const chatLastTurn = computed(() => (running() || rewinding() || load() !== "ready" || !liveId() ? null : lastTurn(items())));

/** The open conversation's title (tracked where it is read). */
export const chatTitle = () => title();

/** Whether a turn is running (tracked where it is read). */
export const turnRunning = () => running();

/** Whether the conversation loaded (tracked where it is read). */
export const chatLoad = () => load();

/** Whether the conversation shows messages rather than a spinner, a failure or the empty state (tracked where it is read). */
export const chatShowsMessages = () => load() !== "loading" && load() !== "failed" && items().length > 0;

/** Why the last send failed, until the next one (tracked where it is read). */
export const chatSendError = () => sendError();

/** The open conversation's model and effort, picks not yet applied included (tracked where it is read). */
export const chatPolicy = (): ChatPolicy => ({ ...policy(), ...picked() });

/** The open conversation's usage, once the gateway reported it (tracked where it is read). */
export const chatUsage = () => usage();

/** The message Hermes expects next, for a composer that holds a draft or not; `null` when there is none to offer (tracked). */
export const chatSuggestion = (hasDraft: boolean) => offeredSuggestion(suggestion(), { hasDraft, busy: running() });

/** Hides the suggestion until the next turn brings another. */
export const dismissChatSuggestion = () => suggestion.update(dismissSuggestion);

/** Hermes' plan for the running turn, empty when there is none to show (tracked where it is read). */
export const chatPlan = () => plan();

/** Whether the plan shows its tasks or folds to one line (tracked where it is read). */
export const chatPlanOpen = () => planOpen();

/** Folds or opens the plan, for the rest of the conversation. */
export function setChatPlanOpen(open: boolean) {
  if (!reduceMotion()) LayoutAnimation.configureNext(layoutFade);
  planOpen.set(open);
}

// A finished plan stays this long for its last check.
const finishedPlanMs = 4_000;

function showPlan(tasks: Task[]) {
  if (planTimer) clearTimeout(planTimer);
  planTimer = null;
  const ids = (list: readonly Task[]) => list.map((task) => task.id).join("\n");
  if (ids(tasks) !== ids(plan()) && !reduceMotion()) LayoutAnimation.configureNext(layoutFade);
  plan.set(tasks);
}

function resetPlan() {
  showPlan([]);
  planRevision = -1;
  planOpen.set(true);
}

function takePlan(next: TaskPlan) {
  const step = planStep(plan(), planRevision, next);
  if (!step) return;
  planRevision = step.revision;
  if (!step.tasks.length && !plan().length) return;
  showPlan(step.tasks);
  if (step.linger) planTimer = setTimeout(() => showPlan([]), finishedPlanMs);
}

/**
 * Leaves the open conversation for the next (`next`: a stored one about to load, `null`: a new one), and returns the
 * next one's epoch: what an await started for the one left finds the epoch moved, and leaves this one alone.
 */
function switchConversation(next: { id: string; profile: string | null } | null): number {
  const mine = ++opening;
  closedByArchive = created = null;
  generation = 0;
  batch(() => {
    chosenProfile.set(next?.profile ?? null);
    if (next) lastProfile.set(next.profile);
    storedId.set(next?.id ?? null);
    liveId.set(null);
    items.set([]);
    title.set(null);
    running.set(false);
    policy.set(noPolicy);
    picked.set({});
    usage.set(null);
    load.set(next ? "loading" : "empty");
    sendError.set(null);
    suggestion.set(noSuggestion);
    resetPlan();
  });
  return mine;
}

/** Starts an empty conversation; the gateway creates it with the first message. */
export function newConversation() {
  switchConversation(null);
}

/** Opens a stored conversation, on its profile when known; opening another one first drops this load. */
export async function openConversation(sessionId: string, profile?: string | null) {
  const on = profile !== undefined ? profile : (findSession(sessionId)?.profile ?? profileOf.get(sessionId) ?? null);
  const client = gateway()?.forProfile(on);
  if (!client) return;
  profileOf.set(sessionId, on);
  const mine = switchConversation({ id: sessionId, profile: on });
  try {
    const snapshot = await client.request<SessionSnapshot>("session.resume", { session_id: sessionId });
    if (mine !== opening) return;
    adoptSnapshot(snapshot);
  } catch {
    if (mine === opening) load.set("failed");
  }
}

const shownOf = (attachments: readonly DraftAttachment[]) =>
  attachments.map(({ id, kind, name, path, preview, size }) => ({ id, kind, name, path, preview, size }));

/**
 * Sends a message and its attachments, creating the conversation first when it is new. During a turn, Hermes reads it
 * in that turn, without stopping it; a turn that has just ended takes it as the next message.
 */
export async function sendMessage(text: string, attachments: readonly DraftAttachment[] = []): Promise<boolean> {
  const prompt = text.trim();
  const client = requests();
  if ((!prompt && !attachments.length) || !client) return false;
  let mine = opening;
  const live = liveId();
  if (running() && live) {
    const steered = await steer(client, live, prompt, attachments);
    if (steered !== "ended") return steered;
    // The turn ended as it was sent: once its end has arrived here, the message starts the next one.
    if (!(await settled()) || mine !== opening) return false;
  }
  if (running()) return false;
  let id = storedId();
  const on = chatProfile();
  const pendingId = sentPromptId(pendingIds++);
  const shown = shownOf(attachments);
  batch(() => {
    items.update((list) => withPendingPrompt(list, pendingId, prompt, Date.now() / 1000, shown));
    running.set(true);
    sendError.set(null);
  });
  try {
    let live = liveId();
    if (!live) {
      mine = ++opening;
      // Its profile is fixed from here: the one it is created on.
      chosenProfile.set(on);
      const snapshot = await client.request<SessionSnapshot>("session.create", { request_id: crypto.randomUUID(), source: "gui" });
      if (mine !== opening) return false;
      live = snapshot.session_id;
      batch(() => {
        liveId.set(snapshot.session_id);
        unlisted = created = id = snapshot.stored_session_id ?? snapshot.session_id;
        profileOf.set(created, on);
        lastProfile.set(on);
        storedId.set(created);
        generation = snapshot.execution_generation ?? generation;
        load.set("ready");
      });
      follow(snapshot.session_id, storedId()!, { running: true, waiting: false });
      adoptInfo(snapshot.info);
      await applyEarlyPicks();
    }
    const { refs, images } = await stage(client, live, attachments);
    const submit = (named: readonly PromptAttachment[]) =>
      client.request<AdmissionStatus>("prompt.submit", {
        session_id: live,
        text: promptText(prompt, refs, attachments.filter((a) => a.kind === "image").length),
        submission_id: crypto.randomUUID(),
        ...(named.length ? { attachments: named } : {}),
      });
    // An older gateway refuses the key (4000) and takes the images it queued instead.
    const admission = await submit(images).catch((error: unknown) => {
      if (images.length && error instanceof RpcError && error.code === 4000 && error.message.includes("attachments")) return submit([]);
      throw error;
    });
    // Listed once its first message is in: the gateway does not list one whose first send failed.
    if (unlisted && unlisted === id) {
      addSession({ id: unlisted, profile: on, title: null, preview: prompt || attachments[0].name, last_active: Date.now() / 1000 });
      unlisted = null;
    }
    // The user went to another conversation meanwhile: this one's turn is followed in the background.
    if (mine !== opening) return true;
    generation = Math.max(generation, admission.execution_generation ?? 0);
    items.update((list) => settlePrompt(list, pendingId));
    return true;
  } catch (error) {
    if (mine !== opening) return false;
    batch(() => {
      running.set(false);
      items.update((list) => list.filter((item) => item.id !== pendingId));
      sendError.set(error instanceof Error ? error.message : "The message was not sent.");
    });
    return false;
  }
}

/** Steer refusals given before any agent saw the text: the turn is gone, so it goes out as the next prompt. */
const undeliveredSteer = new Set(["execution_not_ready", "stale_generation", "unsupported_control"]);

/**
 * Hands a message to the running turn (`session.steer`): Hermes reads it with its tools' next results, or starts the
 * next turn from it. `"ended"` when the gateway has no turn running any more.
 */
async function steer(client: ProfileRequests, live: string, prompt: string, attachments: readonly DraftAttachment[]): Promise<boolean | "ended"> {
  const pendingId = sentPromptId(pendingIds++);
  const mine = opening;
  batch(() => {
    items.update((list) => withSteer(list, pendingId, prompt, Date.now() / 1000, shownOf(attachments)));
    sendError.set(null);
  });
  const drop = () => items.update((list) => list.filter((item) => item.id !== pendingId));
  try {
    const { refs, images } = await stage(client, live, attachments);
    const result = await client.request<{ status: string }>("session.steer", {
      session_id: live,
      execution_generation: generation,
      text: promptText(prompt, refs, attachments.filter((a) => a.kind === "image").length),
      ...(images.length ? { attachments: images } : {}),
    });
    if (result.status === "queued") return true;
    drop();
    return "ended";
  } catch (error) {
    if (error instanceof RpcError && error.reason && undeliveredSteer.has(error.reason)) {
      drop();
      return "ended";
    }
    if (mine !== opening) return false;
    batch(() => {
      drop();
      sendError.set(error instanceof Error ? error.message : "The message was not sent.");
    });
    return false;
  }
}

/** Resolves once the turn's end has arrived, `false` after a few seconds without it. */
async function settled(): Promise<boolean> {
  for (let waited = 0; running() && waited < 3_000; waited += 50) await new Promise((resolve) => setTimeout(resolve, 50));
  return !running();
}

/**
 * Hands the attachments to the session for its next turn: images staged as images, other files staged in its
 * workspace (their `@file:` refs come back for the prompt). A canonical gateway joins only the images the prompt
 * names (a client that announces itself manages them), an older one the images it queued: the prompt names them
 * either way. One refused takes the queued images back out.
 */
async function stage(
  client: ProfileRequests,
  session: string,
  attachments: readonly DraftAttachment[],
): Promise<{ refs: string[]; images: PromptAttachment[] }> {
  const refs: string[] = [];
  const images: PromptAttachment[] = [];
  const queued: string[] = [];
  for (const attachment of attachments) {
    const data = Buffer.from(attachment.bytes).toString("base64");
    try {
      if (attachment.kind === "image") {
        const result = await client.request<AttachedImage>("image.attach_bytes", { session_id: session, content_base64: data, filename: attachment.name }, 120_000);
        if (!result.attached) throw new Error(result.message ?? "");
        if (result.path) {
          queued.push(result.path);
          images.push({ path: result.path, mime: result.mime || attachment.type || "image/png" });
        }
      } else {
        const type = attachment.type || "application/octet-stream";
        const result = await client.request<AttachedFile>("file.attach", { session_id: session, name: attachment.name, data_url: `data:${type};base64,${data}` }, 120_000);
        if (!result.attached || !result.ref_text) throw new Error(result.message ?? "");
        refs.push(result.ref_text);
      }
    } catch (error) {
      await Promise.all(queued.map((path) => client.request("image.detach", { session_id: session, path }).catch(() => {})));
      const reason = error instanceof Error && error.message ? `: ${error.message}` : ".";
      throw new Error(`${attachment.name} was not attached${reason}`);
    }
  }
  return { refs, images };
}

/** Stops the running turn. */
export async function stopTurn() {
  const client = requests();
  const live = liveId();
  if (!client || !live || !running()) return;
  await client.request("session.interrupt", { session_id: live, execution_generation: generation }).catch(() => {});
}

/** Answers an approval card. */
export async function answerApproval(promptId: string, choice: ApprovalChoice) {
  const client = requests();
  const live = liveId();
  if (!client || !live) return;
  await client.request(
    "approval.respond",
    { session_id: live, execution_generation: promptGeneration(promptId), prompt_id: promptId, choice },
    300_000,
  );
}

/** Answers a question card (`null` skips it). The card shows the answer at once and reopens if it was not sent. */
export async function answerClarify(promptId: string, reply: { answer: string; shown: string } | null) {
  const client = requests();
  const live = liveId();
  if (!client || !live) return;
  const asked = promptGeneration(promptId);
  settleQuestion(promptId, reply ? "answered" : "skipped", reply?.shown);
  try {
    const result = await client.request<{ status?: string }>(
      "clarify.respond",
      { session_id: live, execution_generation: asked, prompt_id: promptId, answer: reply?.answer ?? "" },
      300_000,
    );
    // Someone answered it first, or it timed out: this answer did not count.
    if (result?.status === "already_resolved" && live === liveId()) settleQuestion(promptId, "closed");
  } catch {
    if (live !== liveId()) return;
    settleQuestion(promptId, "open");
    sendError.set("The answer was not sent.");
  }
}

function settleQuestion(promptId: string, state: "open" | "answered" | "skipped" | "closed", shown = "") {
  if (!reduceMotion()) LayoutAnimation.configureNext(layoutMove);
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
  sendError.set(null);
  // Not created yet: the first message applies it.
  if (!liveId()) return { kind: "applied" };
  const mine = opening;
  try {
    const result = await mutate(operation, payload);
    // Another conversation opened meanwhile: its picks are its own, and a confirmation would land on it.
    if (mine !== opening) return { kind: "left" };
    if (result?.status === "confirmation_required") {
      picked.set(before);
      const ask = result as unknown as ModelConfirmation;
      return { kind: "confirm", token: ask.confirm, message: ask.confirm_message ?? "" };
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
    sendError.set(`The ${what} was not changed${error instanceof Error && error.message ? `: ${error.message}` : "."}`);
    return { kind: "failed" };
  }
}

const confirmListeners = new Set<(model: string, provider: string, ask: { token: string; message: string }) => void>();

/** Runs `listener` when a model picked before the conversation existed turns out to need a confirmation. */
export function onEarlyPickToConfirm(listener: (model: string, provider: string, ask: { token: string; message: string }) => void) {
  confirmListeners.add(listener);
  return () => confirmListeners.delete(listener);
}

/** The conversation's picks made before it existed, now that it does. */
async function applyEarlyPicks() {
  const { model, provider, effort } = picked();
  if (model && provider) {
    const outcome = await pick({ model, provider }, "model", { model, provider });
    if (outcome.kind === "confirm") for (const listener of confirmListeners) listener(model, provider, outcome);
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
  if (message) for (const listener of returnedListeners) listener(message);
  return true;
}

/** Whether a branch is being made from the open conversation (tracked where it is read). */
export const chatBranching = () => branching();

/** Where a branch from `item` ends: its stored row, all of the conversation from the last answer when no row is known, or `undefined` where it cannot. */
export function branchPoint(item: Extract<ChatItem, { kind: "assistant" }>): number | null | undefined {
  if (item.row !== undefined) return item.row;
  return chatLastTurn()?.answer === item.id ? null : undefined;
}

const branchRefusal: Record<string, string> = {
  session_busy: "Hermes is still on this turn: branch from it once it ends.",
};

/**
 * Copies the open conversation through `row` (all of it when null) into a new one (`session.mutate` branch), lists it
 * and opens it; the gateway titles it after this one.
 */
export async function branchConversation(row: number | null): Promise<boolean> {
  if (branching() || !gateway() || !storedId()) return false;
  const parent = title();
  batch(() => {
    branching.set(true);
    sendError.set(null);
  });
  try {
    const receipt = await mutate<BranchReceipt>("branch", row === null ? {} : { through_message_id: row });
    const child = receipt?.branched_session_id;
    if (!child) return false;
    const on = chatProfile();
    addSession({ id: child, profile: on, title: null, preview: parent ?? "", last_active: Date.now() / 1000 });
    await openConversation(child, on);
    void refreshSessions();
    return true;
  } catch (error) {
    const reason = error instanceof RpcError && error.reason ? branchRefusal[error.reason] : undefined;
    sendError.set(reason ?? (error instanceof Error ? error.message : "The conversation was not branched."));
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
  const client = requests();
  const stored = storedId();
  if (!client || !stored || running() || rewinding()) return null;
  batch(() => {
    rewinding.set(true);
    sendError.set(null);
  });
  try {
    const before = await client.request<SessionSnapshot>("session.resume", { session_id: stored });
    if (storedId() !== stored) return null;
    adoptSnapshot(before);
    const target = lastUserRow(before.messages ?? []);
    if (target === null) return null;
    const receipt = await mutate<RewindReceipt>("rewind", { target_message_id: target });
    if (!receipt?.rewound_count) return null;
    const after = await client.request<SessionSnapshot>("session.resume", { session_id: stored });
    if (storedId() !== stored) return null;
    if (!reduceMotion()) LayoutAnimation.configureNext(layoutMove);
    adoptSnapshot(after);
    return { content: receipt.target_message?.content };
  } catch (error) {
    sendError.set(error instanceof Error ? error.message : "The last turn was not taken back.");
    return null;
  } finally {
    rewinding.set(false);
  }
}

/** A fenced change of the open conversation: it names the revision it read, and retries once on the fresh one if it moved. */
async function mutate<T extends { status?: string } = { status?: string }>(operation: string, payload: Record<string, unknown>): Promise<T | null> {
  const client = requests();
  const api = gatewayApi(chatProfile());
  const live = liveId();
  const stored = storedId();
  if (!client || !api || !live || !stored) return null;
  const identity = await api.identity(stored);
  const send = (revision: number, turn: number) =>
    client.request<T>("session.mutate", {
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
    const fresh = error instanceof RpcError && (error.reason === "revision_conflict" || error.reason === "stale_generation") ? error.data : null;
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
  });
}

function adoptSnapshot(snapshot: SessionSnapshot) {
  const id = storedId();
  if (id) follow(snapshot.session_id, id, { running: !!snapshot.running, waiting: !!snapshot.prompts?.length });
  adoptInfo(snapshot.info);
  batch(() => {
    liveId.set(snapshot.session_id);
    items.set(withPrompts(fromRows(snapshot.messages ?? []), snapshot.prompts ?? [], snapshot.execution_generation));
    title.set(snapshot.info?.title ?? null);
    running.set(!!snapshot.running);
    generation = snapshot.execution_generation ?? 0;
    load.set("ready");
    suggestion.set(noSuggestion);
    resetPlan();
    // An idle conversation's last plan is history: its turn ended before it was done, or it was done.
    const resumed = snapshot.running ? parseTaskPlan(snapshot.todo_state) : null;
    if (resumed) takePlan(resumed);
  });
}

/** Follows a conversation's live session from now on, in place of any earlier one of the same conversation. */
function follow(live: string, id: string, state: { running: boolean; waiting: boolean }) {
  for (const [other, of] of followed) if (of === id && other !== live) {
    followed.delete(other);
    backgroundItems.delete(other);
  }
  followed.set(live, id);
  for (const listener of resumedListeners) listener(id, state);
}

/** An event of a conversation the window opened earlier: no items to show, only what it asks for. */
function onBackgroundEvent(event: GatewayEvent, live: string) {
  const id = followed.get(live);
  if (!id) return;
  const seen = event.type === "message.start" ? [] : backgroundItems.get(live) ?? [];
  const next = applyEvent(seen, event);
  backgroundItems.set(live, event.type === "message.complete" ? [] : next);
  emitEvent({ sessionId: id, event, attention: attentionFor(event, next) });
}

function onEvent(event: GatewayEvent) {
  if (!event.session_id) return;
  if (event.session_id !== liveId()) return onBackgroundEvent(event, event.session_id);
  if (typeof event.execution_generation === "number") generation = Math.max(generation, event.execution_generation);
  // The turn's steps fold under its "Worked for" line as it ends.
  if (event.type === "message.complete" && running() && !reduceMotion()) LayoutAnimation.configureNext(layoutMove);
  // A question answered elsewhere or timed out: its choices leave as they do on an answer.
  if (event.type === "clarify.settled" && !reduceMotion()) LayoutAnimation.configureNext(layoutMove);
  // Stopped, the turn drops the messages it had not read: their text goes back to the composer.
  const dropped =
    event.type === "message.complete" && event.payload?.status === "interrupted"
      ? items().filter(isWaitingSteer).map((item) => (item.kind === "user" ? item.text : ""))
      : [];
  batch(() => {
    items.update((list) => applyEvent(list, event, Date.now() / 1000));
    suggestion.update((track) => trackSuggestion(track, event));
    if (event.type === "message.start") running.set(true);
    if (event.type === "message.complete") running.set(false);
    if (event.type === "session.title" && typeof event.payload?.title === "string") title.set(event.payload.title);
  });
  if (dropped.length) for (const listener of returnedListeners) listener(dropped.join("\n"));
  if (event.type === "session.info") adoptInfo(event.payload as SessionInfo);
  if (event.type === "session.usage" && event.payload?.usage) usage.set(event.payload.usage as Usage);
  if (event.type === "todo.updated") {
    const next = parseTaskPlan(event.payload);
    if (next) takePlan(next);
  }
  // A turn that ends before its plan is done takes it along; a finished one keeps its moment.
  if (event.type === "message.complete" && planActive(plan())) showPlan([]);
  const id = storedId();
  if (id) emitEvent({ sessionId: id, event, attention: attentionFor(event, items()) });
}

const returnedListeners = new Set<(text: string) => void>();

/** Hears the text of messages a stopped turn dropped before reading them, for the composer to take back. */
export function onDraftReturned(listener: (text: string) => void): () => void {
  returnedListeners.add(listener);
  return () => returnedListeners.delete(listener);
}

/** An event of a conversation the window follows, the open one or one opened earlier, and what it asks of the user. */
export interface ConversationEvent {
  sessionId: string;
  event: GatewayEvent;
  /** The agent waits on the user (an approval, a question), or a turn ended: `null` otherwise. */
  attention: Attention | null;
}

const eventListeners = new Set<(event: ConversationEvent) => void>();
const resumedListeners = new Set<(sessionId: string, state: { running: boolean; waiting: boolean }) => void>();

function emitEvent(event: ConversationEvent) {
  for (const listener of eventListeners) listener(event);
}

/** Runs `listener` for each event of the conversations the window follows. */
export function onConversationEvent(listener: (event: ConversationEvent) => void): () => void {
  eventListeners.add(listener);
  return () => eventListeners.delete(listener);
}

/** Runs `listener` when the window starts following a conversation: opened, resumed or created, as it stands then. */
export function onConversationResumed(listener: (sessionId: string, state: { running: boolean; waiting: boolean }) => void): () => void {
  resumedListeners.add(listener);
  return () => resumedListeners.delete(listener);
}

onGatewayEvent(onEvent);

// The open conversation is archived or deleted: start a new one, and before a delete end its live session on the
// gateway (it refuses to delete a session that is still live), stopping its turn first.
// A conversation on a profile the gateway no longer has (deleted in Agent Settings) gives way to a new one.
onProfilesLoaded((rows) => {
  const on = chosenProfile();
  if (on && rows.length > 0 && !rows.some((row) => row.name === on)) newConversation();
});

onSessionLeaving(async (id, reason) => {
  for (const [live, of] of followed) if (of === id) {
    followed.delete(live);
    backgroundItems.delete(live);
  }
  if (storedId() !== id) return;
  const client = requests();
  const live = liveId();
  const wasRunning = running();
  const turn = generation;
  newConversation();
  if (reason === "archive") closedByArchive = id;
  if (reason !== "delete" || !client || !live) return;
  // Neither is fatal: a turn still running makes the delete itself fail (`session_busy`), and the row comes back.
  if (wasRunning) await client.request("session.interrupt", { session_id: live, execution_generation: turn }).catch(() => {});
  await client.request("session.close", { session_id: live }).catch(() => {});
});

// Unarchived while the window still shows the empty conversation its archive left: open it again.
onSessionRestored((id) => {
  if (id === closedByArchive && !storedId() && !items().length) void openConversation(id);
});

onSessionRenamed((id, next) => {
  if (storedId() === id) title.set(next);
});

// After a reconnection the socket is subscribed to nothing: resume the open conversation.
onGatewayReady(() => {
  followed.clear();
  backgroundItems.clear();
  const id = storedId();
  if (id && liveId()) void openConversation(id);
});
onGatewayForgotten(() => {
  newConversation();
  unlisted = null;
  followed.clear();
  backgroundItems.clear();
  profileOf.clear();
  lastProfile.set(null);
});
