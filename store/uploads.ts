// The drafts' images, uploaded as they are attached (`POST /api/chat/image-upload`), one after the other, while the
// message is still being written: the send names those already up and waits only for the rest.
import { signal } from "nsh";
import type { PromptAttachment } from "../gateway/protocol";
import { gatewayApi, onGatewayForgotten } from "./connection";
import { type DraftAttachment, onAttachmentRemoved } from "./composer";

/** Where an image attached early stands: waiting its turn, or on its way. Once up, or failed, it has none. */
export type EarlyState = "waiting" | "sending";

interface Early {
  profile: string | null;
  at: number;
  /** Where the gateway keeps it, `null` once it could not go. */
  upload: Promise<PromptAttachment | null>;
}

// Hermes prunes uploaded images after a day (its hourly media-cache prune): one older than half that goes again.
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

/** Starts uploading the images just attached for a conversation of `profile`, after those already on their way. */
export function uploadEarly(attachments: readonly DraftAttachment[], profile: string | null) {
  const api = gatewayApi(profile);
  if (!api) return;
  const mine = epoch;
  for (const attachment of attachments) {
    if (attachment.kind !== "image" || usable(early.get(attachment.id), profile)) continue;
    const entry: Early = { profile, at: Date.now(), upload: Promise.resolve(null) };
    entry.upload = queue.then(async () => {
      // Removed from its draft, sent, or the gateway forgotten meanwhile.
      if (mine !== epoch || early.get(attachment.id) !== entry) return null;
      setState(attachment.id, "sending");
      try {
        return await api.uploadImage(attachment.name, attachment.type, attachment.bytes);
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

/** Where an image attached early stands (tracked where it is read). */
export const earlyState = (id: string): EarlyState | null => states()[id] ?? null;

/**
 * The image's upload, for a message to `profile`'s conversation, when it went early for that agent not too long ago:
 * where the gateway keeps it, once there (`null` if it could not go). `null` when it has to go with the message.
 */
export function earlyUpload(id: string, profile: string | null): Promise<PromptAttachment | null> | null {
  const entry = early.get(id);
  return usable(entry, profile) ? entry.upload : null;
}

/** Lets go of the images of a message sent: they are the gateway's now. */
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
