// Tells the user when a conversation they are not looking at needs them or ends a turn: a chime, and a system
// notification too while Talari is not in front. One notification per conversation, the next replacing it, gone once
// the window is back on that conversation. A scheduled task's run that ends tells the same way. The preferences choose
// which of them chime and notify, and whether chimes play at all.
import { type Agent, gatewayOf, profileOf } from "../gateway/agent";
import { effect, type NotificationPermission, Notifications, platform, Sound, untracked } from "nsh";
import { type Attention, signedBody } from "../gateway/attention";
import attentionSound from "../sounds/attention.wav";
import doneSound from "../sounds/done.wav";
import requestSound from "../sounds/request.wav";
import { chatTitle, currentConversation, currentSessionId, openConversation } from "./chat";
import { onConversationEvent } from "./following";
import { agentOf, agentOn, agentRequests, onGatewayForgotten, onGatewayReady } from "./connection";
import { conversationActivity } from "./activity";
import { onInboxRunEnded } from "./inbox";
import { type ConversationRef, sessionTitle } from "../gateway/sessions";
import { findSession } from "./sessions";
import { agentName, profilesShown } from "./profiles";
import { currentPreferences, type Preferences } from "./settings";
import { inFront, showMainWindow } from "./workspace";

const prefix = "chat:";
// In a browser they would ask for the page's permission: the web demo only chimes.
const systemNotifies = platform.os !== "web";
const volume = 0.6;
// A pressed notification's conversation, until the gateway is ready to open it (a press can start the app).
let pressed: ConversationRef | null = null;
// The notifications shown, withdrawn with their gateway: another gateway's would not open from the next one.
const shown = new Set<string>();

const chimes: Record<Attention["kind"], string> = {
  reply: doneSound,
  approval: requestSound,
  question: requestSound,
  failed: attentionSound,
};

// Which preference lets each kind through.
const wantedBy: Record<Attention["kind"], keyof Preferences> = {
  reply: "replies",
  failed: "replies",
  approval: "needsYou",
  question: "needsYou",
};

const loaded = new Map<string, Promise<Sound | null>>();

function chime(src: string) {
  if (!loaded.has(src)) loaded.set(src, Sound.load(src).catch(() => null));
  void loaded.get(src)!.then((sound) => sound?.play({ volume }));
}

/** A conversation's notification id, which names its agent too: pressed at launch, nothing else knows it yet. */
export const notificationId = ({ id, agent }: ConversationRef) => `${prefix}${agent}/${id}`;

/** The conversation a pressed notification's id names, `null` for another of the app's notifications. */
export function notifiedConversation(notification: string): ConversationRef | null {
  if (!notification.startsWith(prefix)) return null;
  const named = notification.slice(prefix.length);
  // An agent's gateway can be an origin, with slashes of its own; a conversation's id has none.
  const slash = named.lastIndexOf("/");
  // Shown by a version that named no profile: the sidebar's row, when listed, knows it.
  if (slash < 0) return { id: named, agent: untracked(() => findSession(named)?.agent) ?? agentOf(null) };
  const id = named.slice(slash + 1);
  const agent = named.slice(0, slash);
  // A version before several gateways named a bare profile, of the gateway connected.
  return { id, agent: agent.includes("@") ? (agent as Agent) : agentOf(agent || null) };
}

function titleOf({ id, agent }: ConversationRef): string {
  if (id === currentSessionId() && chatTitle()) return chatTitle()!;
  const listed = findSession(id);
  if (listed) return sessionTitle(listed);
  // Not titled yet: whom it talks to.
  return agentName(agent);
}

function show(conversation: ConversationRef, title: string, body: string) {
  const id = notificationId(conversation);
  shown.add(id);
  const said = signedBody(body, agentName(conversation.agent), title, profilesShown());
  // Silent: macOS plays its default sound in place of the app's own (a bundled one passed by name), so the chime
  // before it is the notification's sound, the same in front and behind.
  void Notifications.show({ id, title, body: said, silent: true }).catch(() => {});
}

/** Whether the system lets Talari notify, as it stands now. */
export async function notifyPermission(): Promise<NotificationPermission> {
  if (!systemNotifies) return "unavailable";
  return Notifications.permission().catch(() => "unavailable" as const);
}

/** Asks the system once whether Talari may notify: call it when the user does something that needs it. */
export async function allowNotifications(): Promise<NotificationPermission> {
  const permission = await notifyPermission();
  if (permission !== "default") return permission;
  return Notifications.requestPermission().catch(() => "unavailable" as const);
}

/** Chimes and notifies for the conversations the window follows, and opens a pressed notification's. Call it once, from a component. */
export function watchAttention(): void {
  onConversationEvent(({ sessionId, agent, attention }) => {
    if (!attention) return;
    untracked(() => {
      const front = inFront();
      if (front && sessionId === currentSessionId()) return;
      const preferences = currentPreferences();
      if (!preferences[wantedBy[attention.kind]]) return;
      if (preferences.sounds) chime(chimes[attention.kind]);
      if (front || !systemNotifies) return;
      const conversation = { id: sessionId, agent };
      show(conversation, titleOf(conversation), attention.body);
    });
  });

  onInboxRunEnded((run) => {
    untracked(() => {
      const front = inFront();
      // Followed here, its own turn's end already told.
      if ((front && run.sessionId === currentSessionId()) || conversationActivity(run.sessionId)) return;
      const preferences = currentPreferences();
      if (!preferences.replies) return;
      if (preferences.sounds) chime(doneSound);
      if (front || !systemNotifies) return;
      show({ id: run.sessionId, agent: run.agent }, run.jobName, run.preview || "Finished.");
    });
  });

  // Read once the window is in front on its conversation.
  effect(() => {
    const open = currentConversation();
    if (open && inFront()) void Notifications.close(notificationId(open)).catch(() => {});
  });

  Notifications.on("press", ({ id }) => {
    const conversation = notifiedConversation(id);
    if (!conversation) return;
    showMainWindow();
    if (conversation.id === currentSessionId()) return;
    if (agentRequests(conversation.agent)) void openConversation(conversation);
    else pressed = conversation;
  });

  onGatewayReady((gateway) => {
    const conversation = pressed;
    // An earlier version's notification, pressed before any gateway was shown, names no gateway: the first one takes it.
    const on = conversation && (gatewayOf(conversation.agent) ? conversation.agent : agentOn(gateway, profileOf(conversation.agent)));
    if (!conversation || !on || gatewayOf(on) !== gateway) return;
    pressed = null;
    if (conversation.id !== currentSessionId()) void openConversation({ id: conversation.id, agent: on });
  });

  onGatewayForgotten((gateway) => {
    for (const id of shown) {
      const of = notifiedConversation(id);
      if (of && gatewayOf(of.agent) !== gateway) continue;
      void Notifications.close(id).catch(() => {});
      shown.delete(id);
    }
    if (pressed && gatewayOf(pressed.agent) === gateway) pressed = null;
  });
}
