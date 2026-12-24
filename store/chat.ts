// The open conversation: its items, its running turn, and the commands on it.
import { batch, LayoutAnimation, reduceMotion, signal } from "nsh";
import type { AdmissionStatus, ApprovalChoice, GatewayEvent, SessionSnapshot } from "../gateway/protocol";
import { applyEvent, type ChatItem, fromRows, withPendingPrompt } from "../gateway/transcript";
import { gateway, onGatewayEvent, onGatewayReady } from "./connection";
import { duration } from "../ui/motion";
import { addSession, onSessionLeaving, onSessionRenamed } from "./sessions";

export type ChatLoad = "empty" | "loading" | "ready" | "failed";

const items = signal<ChatItem[]>([]);
const storedId = signal<string | null>(null);
const liveId = signal<string | null>(null);
const title = signal<string | null>(null);
const running = signal(false);
const load = signal<ChatLoad>("empty");
const sendError = signal<string | null>(null);
let generation = 0;
let opening = 0;
let pendingIds = 0;

/** What the conversation shows (tracked where it is read). */
export const chatItems = () => items();

/** The stored id of the open conversation, `null` for a new one (tracked where it is read). */
export const currentSessionId = () => storedId();

/** The open conversation's title (tracked where it is read). */
export const chatTitle = () => title();

/** Whether a turn is running (tracked where it is read). */
export const turnRunning = () => running();

/** Whether the conversation loaded (tracked where it is read). */
export const chatLoad = () => load();

/** Why the last send failed, until the next one (tracked where it is read). */
export const chatSendError = () => sendError();

/** Starts an empty conversation; the gateway creates it with the first message. */
export function newConversation() {
  opening++;
  batch(() => {
    items.set([]);
    storedId.set(null);
    liveId.set(null);
    title.set(null);
    running.set(false);
    load.set("empty");
    sendError.set(null);
  });
}

/** Opens a stored conversation; opening another one first drops this load. */
export async function openConversation(sessionId: string) {
  const client = gateway();
  if (!client) return;
  const mine = ++opening;
  batch(() => {
    storedId.set(sessionId);
    liveId.set(null);
    items.set([]);
    load.set("loading");
    sendError.set(null);
  });
  try {
    const snapshot = await client.request<SessionSnapshot>("session.resume", { session_id: sessionId });
    if (mine !== opening) return;
    adoptSnapshot(snapshot);
  } catch {
    if (mine === opening) load.set("failed");
  }
}

/** Sends a message, creating the conversation first when it is new. */
export async function sendMessage(text: string): Promise<boolean> {
  const prompt = text.trim();
  const client = gateway();
  if (!prompt || !client || running()) return false;
  batch(() => {
    items.update((list) => withPendingPrompt(list, `pending:${pendingIds++}`, prompt, Date.now() / 1000));
    running.set(true);
    sendError.set(null);
  });
  try {
    let live = liveId();
    if (!live) {
      const mine = ++opening;
      const snapshot = await client.request<SessionSnapshot>("session.create", { request_id: crypto.randomUUID(), source: "gui" });
      if (mine !== opening) return false;
      live = snapshot.session_id;
      batch(() => {
        liveId.set(snapshot.session_id);
        storedId.set(snapshot.stored_session_id ?? snapshot.session_id);
        generation = snapshot.execution_generation ?? generation;
        load.set("ready");
      });
      addSession({ id: storedId()!, title: null, preview: prompt, last_active: Date.now() / 1000 });
    }
    const admission = await client.request<AdmissionStatus>("prompt.submit", {
      session_id: live,
      text: prompt,
      submission_id: crypto.randomUUID(),
    });
    generation = Math.max(generation, admission.execution_generation ?? 0);
    return true;
  } catch (error) {
    batch(() => {
      running.set(false);
      items.update((list) => list.filter((item) => !(item.kind === "user" && item.pending && item.text === prompt)));
      sendError.set(error instanceof Error ? error.message : "The message was not sent.");
    });
    return false;
  }
}

/** Stops the running turn. */
export async function stopTurn() {
  const client = gateway();
  const live = liveId();
  if (!client || !live || !running()) return;
  await client.request("session.interrupt", { session_id: live, execution_generation: generation }).catch(() => {});
}

/** Answers an approval card. */
export async function answerApproval(promptId: string, choice: ApprovalChoice) {
  const client = gateway();
  const live = liveId();
  if (!client || !live) return;
  await client.request(
    "approval.respond",
    { session_id: live, execution_generation: generation, prompt_id: promptId, choice },
    300_000,
  );
}

function adoptSnapshot(snapshot: SessionSnapshot) {
  batch(() => {
    liveId.set(snapshot.session_id);
    items.set(fromRows(snapshot.messages ?? []));
    title.set(snapshot.info?.title ?? null);
    running.set(!!snapshot.running);
    generation = snapshot.execution_generation ?? 0;
    load.set("ready");
  });
}

function onEvent(event: GatewayEvent) {
  if (!event.session_id || event.session_id !== liveId()) return;
  if (typeof event.execution_generation === "number") generation = Math.max(generation, event.execution_generation);
  // The turn's steps fold under its "Worked for" line as it ends.
  if (event.type === "message.complete" && running() && !reduceMotion()) LayoutAnimation.configureNext({ duration: duration.base });
  batch(() => {
    items.update((list) => applyEvent(list, event, Date.now() / 1000));
    if (event.type === "message.start") running.set(true);
    if (event.type === "message.complete") running.set(false);
    if (event.type === "session.title" && typeof event.payload?.title === "string") title.set(event.payload.title);
  });
}

onGatewayEvent(onEvent);

// The open conversation is archived or deleted: start a new one, and before a delete end its live session on the
// gateway (it refuses to delete a session that is still live), stopping its turn first.
onSessionLeaving(async (id, reason) => {
  if (storedId() !== id) return;
  const client = gateway();
  const live = liveId();
  const wasRunning = running();
  const turn = generation;
  newConversation();
  if (reason !== "delete" || !client || !live) return;
  // Neither is fatal: a turn still running makes the delete itself fail (`session_busy`), and the row comes back.
  if (wasRunning) await client.request("session.interrupt", { session_id: live, execution_generation: turn }).catch(() => {});
  await client.request("session.close", { session_id: live }).catch(() => {});
});

onSessionRenamed((id, next) => {
  if (storedId() === id) title.set(next);
});

// After a reconnection the socket is subscribed to nothing: resume the open conversation.
onGatewayReady(() => {
  const id = storedId();
  if (id && liveId()) void openConversation(id);
});
