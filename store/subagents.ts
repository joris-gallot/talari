// The open conversation's subagents, as the reader acts on them from a delegate_task card: stopped, handed a message,
// and the end of their live transcripts read while their card is open. Kept by subagent id, as List cells are reused.
import { computed, effect, untracked } from "nsh";
import { codeOf, refusalClause } from "../gateway/errors";
import { steerTaken, transcriptLines } from "../gateway/subagents";
import { gatewayOf } from "../gateway/agent";
import { gatewaysLacking } from "./agent-scoped";
import { chatAgent, chatItems, chatLiveId, chatRequests, currentSessionId } from "./chat";
import { onDisconnected } from "./connection";
import { keyed, type Note } from "./keyed";
import { isOpen } from "./thread";

/** The end of a subagent's live transcript: `null` lines before Hermes has one to read. */
export type Transcript = { lines: string[] | null };

const transcripts = keyed<Transcript>();
const stopping = keyed<boolean>();
const stopFailures = keyed<string>();
const drafts = keyed<string>();
const sending = keyed<boolean>();
const notes = keyed<Note>();

/** The end of the subagent's live transcript, once read (tracked where it is read). */
export const subagentTranscript = (id: string) => transcripts.get(id);
/** Whether a stop of the subagent is on its way, until it ends (tracked where it is read). */
export const subagentStopping = (id: string) => !!stopping.get(id);
/** Why the subagent did not stop, when it did not (tracked where it is read). */
export const subagentStopFailure = (id: string) => stopFailures.get(id) ?? "";
/** The message being written to the subagent (tracked where it is read). */
export const subagentDraft = (id: string) => drafts.get(id) ?? "";
export const changeSubagentDraft = (id: string, text: string) => drafts.put(id, text);
/** Whether the message is on its way (tracked where it is read). */
export const subagentSending = (id: string) => !!sending.get(id);
/** What became of the last message sent to the subagent (tracked where it is read). */
export const subagentNote = (id: string) => notes.get(id);

/** The requests of the open conversation's live session, `null` before it has one or while offline. */
function live() {
  const client = chatRequests();
  const sessionId = chatLiveId();
  return client && sessionId ? { client, sessionId } : null;
}

/** Stops the subagent; it ends with its own event, its row's spinner held until then. A refusal says why. */
export async function stopSubagent(id: string) {
  const at = live();
  if (!at || stopping.get(id)) return;
  stopFailures.remove(id);
  stopping.put(id, true);
  const latest = stopping.read(id);
  let failure: string;
  try {
    const result = await at.client.request("subagent.interrupt", { session_id: at.sessionId, subagent_id: id });
    if (result?.found !== false) return;
    failure = "it had already ended";
  } catch (error) {
    failure = codeOf(error) === missing ? "this gateway cannot stop subagents" : refusalClause(error, "the gateway did not answer");
  }
  if (!latest()) return;
  stopping.remove(id);
  stopFailures.put(id, `Did not stop: ${failure}.`);
}

// A gateway older than these controls answers them as a method it does not know.
const missing = -32601;

/** Hands the subagent the message written to it: read at its next step, or kept in the field when it takes no more. */
export async function steerSubagent(id: string) {
  const at = live();
  const text = (drafts.get(id) ?? "").trim();
  if (!at || !text || sending.get(id)) return;
  sending.put(id, true);
  notes.remove(id);
  const latest = sending.read(id);
  let note: Note;
  try {
    const result = await at.client.request("subagent.steer", { session_id: at.sessionId, subagent_id: id, text });
    note = steerTaken(result) ? { text: "It reads it after its current step.", tone: "muted" } : { text: "It no longer takes messages.", tone: "destructive" };
    if (note.tone === "muted" && latest()) drafts.remove(id);
  } catch (error) {
    const why = codeOf(error) === missing ? "this gateway cannot message subagents" : refusalClause(error, "the gateway did not answer");
    note = { text: `Not sent: ${why}.`, tone: "destructive" };
  }
  if (!latest()) return;
  sending.remove(id);
  notes.put(id, note);
}

// The gateways that answered they have no transcripts to read.
const noTranscripts = gatewaysLacking();

/** Whether the open conversation's gateway reads subagents' transcripts: an older one does not (tracked where it is read). */
export const transcriptsOffered = () => !noTranscripts.has(gatewayOf(chatAgent()));

async function readTranscript(id: string) {
  const at = live();
  const gateway = gatewayOf(untracked(chatAgent));
  if (!at || untracked(() => noTranscripts.has(gateway))) return;
  const latest = transcripts.read(id);
  try {
    const tail = await at.client.request("subagent.tail", { session_id: at.sessionId, subagent_id: id });
    if (latest()) transcripts.put(id, { lines: tail?.available ? transcriptLines(tail.text ?? "", !!tail.truncated) : null });
  } catch (error) {
    // Else read again at the next beat; what was shown stays.
    if (codeOf(error) === missing) noTranscripts.add(gateway);
  }
}

/** The subagents at work whose card is open: their transcripts are read. */
const watched = computed(() =>
  chatItems()
    .flatMap((item) => (item.kind === "tool" && isOpen(item.id) ? (item.subagents ?? []) : []))
    .filter((subagent) => subagent.status === "running" && subagent.id)
    .map((subagent) => subagent.id)
    .join("\n"),
);

const beatMs = 2_000;

/** Reads the transcripts of the open cards' running subagents every 2 s, and lets a stop go as its subagent ends. Call it once. */
export function watchSubagents(): void {
  effect(() => {
    const ids = watched().split("\n").filter(Boolean);
    if (!ids.length) return;
    const read = () => ids.forEach((id) => void readTranscript(id));
    read();
    const timer = setInterval(read, beatMs);
    return () => clearInterval(timer);
  });
  // A subagent no longer running is no longer stopping.
  effect(() => {
    const running = new Set(
      chatItems().flatMap((item) => (item.kind === "tool" ? (item.subagents ?? []) : [])).filter((s) => s.status === "running").map((s) => s.id),
    );
    untracked(() => stopping.keep((_, id) => running.has(id)));
  });
  // Another conversation, another set of subagents.
  effect(() => {
    currentSessionId();
    untracked(forget);
  });
}

function forget() {
  for (const store of [transcripts, stopping, stopFailures, drafts, sending, notes]) store.clear();
}

onDisconnected(forget);
