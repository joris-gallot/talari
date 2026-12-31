// The drafts' attachments, uploaded over HTTP as they are attached (`/api/chat/image-upload`, `/api/chat/file-upload`),
// one after the other, while the message is still being written: the send uses those already up and waits for the rest.
import { signal } from "nsh";
import { type Uploaded, uploadOverHttp } from "../gateway/staging";
import { gatewayApi, onGatewayForgotten } from "./connection";
import { type DraftAttachment, onAttachmentRemoved } from "./composer";

/** Where an attachment uploaded early stands: waiting its turn, or on its way. Once up, or failed, it has none. */
export type EarlyState = "waiting" | "sending";

interface Early {
  profile: string | null;
  at: number;
  /** What the gateway gave back for it, `null` once it could not go. */
  upload: Promise<Uploaded | null>;
}

// Hermes prunes uploaded images after a day (its hourly media-cache prune), files after a week: one older than half a
// day goes again.
const freshFor = 12 * 3600_000;

const early = new Map<string, Early>();
const states = signal<Record<string, EarlyState>>({});
// One upload at a time, so the first attached are up first.
let queue: Promise<unknown> = Promise.resolve();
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

const usable = (entry: Early | undefined, profile: string | null): entry is Early =>
  !!entry && entry.profile === profile && Date.now() - entry.at < freshFor;

/** Starts uploading what was just attached for a conversation of `profile`, after those already on their way. */
export function uploadEarly(attachments: readonly DraftAttachment[], profile: string | null) {
  const api = gatewayApi(profile);
  if (!api) return;
  const mine = epoch;
  for (const attachment of attachments) {
    if (usable(early.get(attachment.id), profile)) continue;
    const entry: Early = { profile, at: Date.now(), upload: Promise.resolve(null) };
    entry.upload = queue.then(async () => {
      // Removed from its draft, sent, or the gateway forgotten meanwhile.
      if (mine !== epoch || early.get(attachment.id) !== entry) return null;
      setState(attachment.id, "sending");
      try {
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
    queue = entry.upload;
  }
}

/** Where an attachment uploaded early stands (tracked where it is read). */
export const earlyState = (id: string): EarlyState | null => states()[id] ?? null;

/**
 * The attachment's upload, for a message to `profile`'s conversation, when it went early for that agent not too long
 * ago: what the gateway gave back, once there (`null` if it could not go). `null` when it has to go with the message.
 */
export function earlyUpload(id: string, profile: string | null): Promise<Uploaded | null> | null {
  const entry = early.get(id);
  return usable(entry, profile) ? entry.upload : null;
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

onGatewayForgotten(() => {
  epoch++;
  early.clear();
  states.set({});
});
