// The messages Hermes queued on a conversation, to run as their own turns once the running one ends: its `pending`
// admissions that are `queued` (`contracts/canonical_sessions.py`, `CanonicalPendingAdmission`), and what each one offers.
import { splitAttachments } from "./attachments";
import { integer, records, text } from "./decode";

export interface QueuedMessage {
  admission: string;
  /** Its text without the attachments' lines, and how many it attaches. */
  text: string;
  attachments: number;
  /** Handed to the running turn (`prompt.steer_queued`): it waits for that turn to take it. */
  steering: boolean;
  /** What Hermes serves on it besides Remove: into the running turn, ahead of the queue, or edited. */
  steer: boolean;
  sendNow: boolean;
  edit: boolean;
}

/** A queue, and whether a Stop holds it. */
export interface Queue {
  messages: QueuedMessage[];
  held: boolean;
}

export const emptyQueue: Queue = { messages: [], held: false };

/**
 * The queued messages of a `pending` list, oldest first; `undefined` when there is no list (an older gateway, or a
 * `session.info` that does not publish it). A message for the model alone (`hidden`) is left out.
 */
export function queuedOf(pending: unknown): QueuedMessage[] | undefined {
  if (!Array.isArray(pending)) return undefined;
  return records(pending)
    .filter((row) => !!text(row.admission_id) && row.display_kind !== "hidden" && (row.status === "queued" || (row.status === "started" && row.steering === true)))
    .sort((a, b) => (integer(a.sequence) ?? 0) - (integer(b.sequence) ?? 0))
    .map((row) => {
      const admission = text(row.admission_id);
      const said = splitAttachments(text(row.text), `queued:${admission}`);
      const steering = row.status === "started";
      // An owner that predates the controls lists none: it still takes Remove.
      const controls = Array.isArray(row.controls) ? row.controls : [];
      return {
        admission,
        text: said.text,
        attachments: said.attachments.length,
        steering,
        steer: !steering && controls.includes("steer"),
        sendNow: !steering && controls.includes("send_next"),
        edit: !steering,
      };
    });
}

/** The queue with a message just admitted to it, unless Hermes already lists it. */
export function withQueued(queue: Queue, message: QueuedMessage): Queue {
  return queue.messages.some((each) => each.admission === message.admission) ? queue : { ...queue, messages: [...queue.messages, message] };
}

/** A message as `prompt.submit` admitted it to the queue, before Hermes lists it. */
export function admittedMessage(admission: string, shown: string, attachments: number): QueuedMessage {
  return { admission, text: shown, attachments, steering: false, steer: true, sendNow: true, edit: true };
}

/** The line a queued message shows: its text, its attachments counted after it. */
export function queuedLine(message: QueuedMessage): string {
  const files = message.attachments ? `${message.attachments} ${message.attachments === 1 ? "attachment" : "attachments"}` : "";
  return [message.text.replace(/\s+/g, " ").trim(), files && (message.text.trim() ? `(${files})` : files)].filter(Boolean).join(" ");
}
