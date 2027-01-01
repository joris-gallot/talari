// The conversations the window follows: the open one and those opened earlier, whose events the gateway keeps sending
// here until the connection drops, and what each asks of the user.
import { type Agent, gatewayOf } from "../gateway/agent";
import { type Attention, attentionFor } from "../gateway/attention";
import type { GatewayEvent } from "../gateway/events";
import type { ConversationRef } from "../gateway/sessions";
import { applyEvent, type ChatItem } from "../gateway/transcript";
import { onGatewayForgotten, onGatewayReady } from "./connection";
import { emitter } from "./emitter";

/** An event of a conversation the window follows, the open one or one opened earlier, and what it asks of the user. */
export interface ConversationEvent {
  sessionId: string;
  /** The conversation's agent. */
  agent: Agent;
  event: GatewayEvent;
  /** The agent waits on the user (an approval, a question), or a turn ended: `null` otherwise. */
  attention: Attention | null;
}

/** Where a conversation stands as the window starts following it. */
export interface FollowedState {
  running: boolean;
  waiting: boolean;
  /** Its last turn failed, the gateway keeping why until the next one starts. */
  failed?: boolean;
}

// The live sessions this window opened, to their stored conversations.
const followed = new Map<string, ConversationRef>();
// What each conversation in the background streamed since its turn started, for its notification's text.
const backgroundItems = new Map<string, ChatItem[]>();
const conversationEvents = emitter<[event: ConversationEvent]>();
const conversationResumed = emitter<[sessionId: string, state: FollowedState, agent: Agent]>();
const followLost = emitter<[conversations: ConversationRef[]]>();

/** Runs `listener` for each event of the conversations the window follows. */
export const onConversationEvent = conversationEvents.on;

/** Runs `listener` when the window starts following a conversation: opened, resumed or created, as it stands then. */
export const onConversationResumed = conversationResumed.on;

/** Runs `listener` with the conversations whose events stopped coming (a new socket, or the gateway dropped them). */
export const onFollowLost = followLost.on;

/** A conversation the window follows, with its profile; `undefined` when it follows none of that id. */
export function followedConversation(id: string): ConversationRef | undefined {
  for (const conversation of followed.values()) if (conversation.id === id) return conversation;
  return undefined;
}

/** Follows a conversation's live session from now on, in place of any earlier one of the same conversation. */
export function follow(live: string, conversation: ConversationRef, state: FollowedState) {
  unfollow(conversation.id, live);
  followed.set(live, conversation);
  conversationResumed.emit(conversation.id, state, conversation.agent);
}

/** Stops following a conversation (archived or deleted), but for its live session `keep`. */
export function unfollow(id: string, keep?: string) {
  for (const [live, of] of followed) if (of.id === id && live !== keep) {
    followed.delete(live);
    backgroundItems.delete(live);
  }
}

/** Tells the listeners about an event of the open conversation, `items` as they stand after it. */
export function emitOpenEvent(conversation: ConversationRef, event: GatewayEvent, items: readonly ChatItem[]) {
  emit({ sessionId: conversation.id, agent: conversation.agent, event, attention: attentionFor(event, items) });
}

/** An event of `gateway`'s conversation the window opened earlier: no items to show, only what it asks for. */
export function onBackgroundEvent(event: GatewayEvent, live: string, gateway: string) {
  const conversation = followed.get(live);
  if (!conversation || gatewayOf(conversation.agent) !== gateway) return;
  if (event.type === "session.replay_gap" || event.type === "session.reclaimed") {
    followed.delete(live);
    backgroundItems.delete(live);
    // Reclaimed, it was idle: opening it resumes it.
    if (event.type === "session.replay_gap") followLost.emit([conversation]);
    return;
  }
  const seen = event.type === "message.start" ? [] : backgroundItems.get(live) ?? [];
  const next = applyEvent(seen, event);
  backgroundItems.set(live, event.type === "message.complete" ? [] : next);
  emit({ sessionId: conversation.id, agent: conversation.agent, event, attention: attentionFor(event, next) });
}

function emit(event: ConversationEvent) {
  conversationEvents.emit(event);
}

/** Stops following `gateway`'s conversations, and returns them. */
function forgetOf(gateway: string): ConversationRef[] {
  const gone: ConversationRef[] = [];
  for (const [live, conversation] of followed) if (gatewayOf(conversation.agent) === gateway) {
    gone.push(conversation);
    followed.delete(live);
    backgroundItems.delete(live);
  }
  return gone;
}

// A new socket is subscribed to nothing: each of its gateway's conversations is followed again once it is resumed.
onGatewayReady((gateway) => {
  // One live session each: `follow` drops the earlier ones.
  const conversations = forgetOf(gateway);
  if (conversations.length) followLost.emit(conversations);
});
onGatewayForgotten((gateway) => void forgetOf(gateway));
