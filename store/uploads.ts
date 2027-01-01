// The drafts' attachments, uploaded over HTTP as they are attached (`/api/chat/image-upload`, `/api/chat/file-upload`),
// one after the other on each gateway, while the message is still being written: the send uses those already up and
// waits for the rest.
import { type Agent, gatewayOf } from "../gateway/agent";
import { signal } from "nsh";
import { type Uploaded, uploadOverHttp } from "../gateway/staging";
import { agentApi, onDisconnected, onGatewayForgotten } from "./connection";
import { type DraftAttachment, onAttachmentRemoved } from "./composer";

/** Where an attachment uploaded early stands: waiting its turn, or on its way. Once up, or failed, it has none. */
export type EarlyState = "waiting" | "sending";

interface Early {
  agent: Agent;
  at: number;
  /** What the gateway gave back for it, `null` once it could not go. */
  upload: Promise<Uploaded | null>;
}

// Hermes prunes uploaded images after a day (its hourly media-cache prune), files after a week: one older than half a
// day goes again.
const freshFor = 12 * 3600_000;

const early = new Map<string, Early>();
const states = signal<Record<string, EarlyState>>({});
// One upload at a time on each gateway, so the first attached are up first; a slow one holds up no other.
const queues = new Map<string, Promise<unknown>>();
// Moved when the gateway is forgotten: what was queued for it does not go.
let epoch = 0;

function setState(id: string, state: EarlyState | null) {
  states.update((now) => {
    const next = { ...now };
    if (state) next[id] = state;
    else delete next[id];
    return next;
  });
}

const usable = (entry: Early | undefined, agent: Agent): entry is Early =>
  !!entry && entry.agent === agent && Date.now() - entry.at < freshFor;

/** Starts uploading what was just attached for a conversation of `agent`, after those already on their way. */
export function uploadEarly(attachments: readonly DraftAttachment[], agent: Agent) {
  if (!agentApi(agent)) return;
  const gateway = gatewayOf(agent);
  const mine = epoch;
  for (const attachment of attachments) {
    if (usable(early.get(attachment.id), agent)) continue;
    const entry: Early = { agent, at: Date.now(), upload: Promise.resolve(null) };
    entry.upload = (queues.get(gateway) ?? Promise.resolve()).then(async () => {
      // Removed from its draft, sent, or the gateway forgotten meanwhile.
      if (mine !== epoch || early.get(attachment.id) !== entry) return null;
      setState(attachment.id, "sending");
      try {
        // Read as its turn comes: a tunnel opened again since may answer on another port.
        const api = agentApi(agent);
        if (!api) throw new Error("Not connected");
        return await uploadOverHttp(api, attachment);
      } catch {
        if (early.get(attachment.id) === entry) early.delete(attachment.id);
        return null;
      } finally {
        // Unless another upload of it took its place (for another agent).
        if (mine === epoch && (early.get(attachment.id) ?? entry) === entry) setState(attachment.id, null);
      }
    });
    early.set(attachment.id, entry);
    setState(attachment.id, "waiting");
    queues.set(gateway, entry.upload);
  }
}

/** Where an attachment uploaded early stands (tracked where it is read). */
export const earlyState = (id: string): EarlyState | null => states()[id] ?? null;

/**
 * The attachment's upload, for a message to `agent`'s conversation, when it went early for that agent not too long
 * ago: what the gateway gave back, once there (`null` if it could not go). `null` when it has to go with the message.
 */
export function earlyUpload(id: string, agent: Agent): Promise<Uploaded | null> | null {
  const entry = early.get(id);
  return usable(entry, agent) ? entry.upload : null;
}

/** Lets go of the attachments of a message sent: they are the gateway's now. */
export function forgetEarly(ids: readonly string[]) {
  for (const id of ids) {
    early.delete(id);
    setState(id, null);
  }
}

// Taken out of its draft before it went: it does not go (one on its way ends, and the gateway prunes it).
onAttachmentRemoved((id) => forgetEarly([id]));

// A gateway forgotten, what was waiting for it does not go.
onGatewayForgotten((gateway) => {
  queues.delete(gateway);
  for (const [id, entry] of early)
    if (gatewayOf(entry.agent) === gateway) {
      early.delete(id);
      setState(id, null);
    }
});

onDisconnected(() => {
  epoch++;
  queues.clear();
  early.clear();
  states.set({});
});
