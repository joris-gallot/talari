// The conversations the window follows: the open one and those opened earlier, whose events the gateway keeps sending
// here until the connection drops, and what each asks of the user.
import { type Attention, attentionFor } from "../gateway/attention";
import type { GatewayEvent } from "../gateway/protocol";
import { applyEvent, type ChatItem } from "../gateway/transcript";
import { onGatewayForgotten, onGatewayReady } from "./connection";

/** An event of a conversation the window follows, the open one or one opened earlier, and what it asks of the user. */
export interface ConversationEvent {
  sessionId: string;
  event: GatewayEvent;
  /** The agent waits on the user (an approval, a question), or a turn ended: `null` otherwise. */
  attention: Attention | null;
}

/** Where a conversation stands as the window starts following it. */
export interface FollowedState {
  running: boolean;
  waiting: boolean;
}

// The live sessions this window opened, to their stored ids.
const followed = new Map<string, string>();
// What each conversation in the background streamed since its turn started, for its notification's text.
const backgroundItems = new Map<string, ChatItem[]>();
const eventListeners = new Set<(event: ConversationEvent) => void>();
const resumedListeners = new Set<(sessionId: string, state: FollowedState) => void>();

/** Runs `listener` for each event of the conversations the window follows. */
export function onConversationEvent(listener: (event: ConversationEvent) => void): () => void {
  eventListeners.add(listener);
  return () => eventListeners.delete(listener);
}

/** Runs `listener` when the window starts following a conversation: opened, resumed or created, as it stands then. */
export function onConversationResumed(listener: (sessionId: string, state: FollowedState) => void): () => void {
  resumedListeners.add(listener);
  return () => resumedListeners.delete(listener);
}

/** Follows a conversation's live session from now on, in place of any earlier one of the same conversation. */
export function follow(live: string, id: string, state: FollowedState) {
  unfollow(id, live);
  followed.set(live, id);
  for (const listener of resumedListeners) listener(id, state);
}

/** Stops following a conversation (archived or deleted), but for its live session `keep`. */
export function unfollow(id: string, keep?: string) {
  for (const [live, of] of followed) if (of === id && live !== keep) {
    followed.delete(live);
    backgroundItems.delete(live);
  }
}

/** Tells the listeners about an event of the open conversation, `items` as they stand after it. */
export function emitOpenEvent(id: string, event: GatewayEvent, items: readonly ChatItem[]) {
  emit({ sessionId: id, event, attention: attentionFor(event, items) });
}

/** An event of a conversation the window opened earlier: no items to show, only what it asks for. */
export function onBackgroundEvent(event: GatewayEvent, live: string) {
  const id = followed.get(live);
  if (!id) return;
  const seen = event.type === "message.start" ? [] : backgroundItems.get(live) ?? [];
  const next = applyEvent(seen, event);
  backgroundItems.set(live, event.type === "message.complete" ? [] : next);
  emit({ sessionId: id, event, attention: attentionFor(event, next) });
}

function emit(event: ConversationEvent) {
  for (const listener of eventListeners) listener(event);
}

function forgetAll() {
  followed.clear();
  backgroundItems.clear();
}

// A new socket is subscribed to nothing: the open conversation is followed again once it is resumed.
onGatewayReady(forgetAll);
onGatewayForgotten(forgetAll);
