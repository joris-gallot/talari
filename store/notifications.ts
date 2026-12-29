// Tells the user when a conversation they are not looking at needs them or ends a turn: a chime, and a system
// notification too while Talari is not in front. One notification per conversation, the next replacing it, gone once
// the window is back on that conversation. A scheduled task's run that ends tells the same way. The preferences choose
// which of them chime and notify, and whether chimes play at all.
import { effect, type NotificationPermission, Notifications, platform, Sound, untracked } from "nsh";
import type { Attention } from "../gateway/attention";
import attentionSound from "../sounds/attention.wav";
import doneSound from "../sounds/done.wav";
import requestSound from "../sounds/request.wav";
import { chatProfile, chatTitle, currentSessionId, openConversation } from "./chat";
import { onConversationEvent } from "./following";
import { gateway, onGatewayForgotten, onGatewayReady } from "./connection";
import { conversationActivity } from "./activity";
import { inboxRun, onInboxRunEnded } from "./inbox";
import { sessionTitle } from "../gateway/sessions";
import { findSession } from "./sessions";
import { agentName } from "./profiles";
import { currentPreferences, type Preferences } from "./settings";
import { inFront, showMainWindow } from "./workspace";

const prefix = "chat:";
// In a browser they would ask for the page's permission: the web demo only chimes.
const systemNotifies = platform.os !== "web";
const volume = 0.6;
// A pressed notification's conversation, until the gateway is ready to open it (a press can start the app).
let pressed: string | null = null;
// The conversations notified, withdrawn with their gateway: another gateway's would not open from the next one.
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

const notificationId = (sessionId: string) => `${prefix}${sessionId}`;

function titleOf(sessionId: string): string {
  if (sessionId === currentSessionId() && chatTitle()) return chatTitle()!;
  const listed = findSession(sessionId);
  if (listed) return sessionTitle(listed);
  // Not titled yet: whom it talks to.
  return agentName(sessionId === currentSessionId() ? chatProfile() : (profileOfRun(sessionId) ?? null));
}

/** The agent of a scheduled task's run, which the sidebar's list does not hold; `undefined` for a conversation. */
function profileOfRun(sessionId: string): string | null | undefined {
  const run = untracked(() => inboxRun(sessionId));
  return run ? run.profile : undefined;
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
  onConversationEvent(({ sessionId, attention }) => {
    if (!attention) return;
    untracked(() => {
      const front = inFront();
      if (front && sessionId === currentSessionId()) return;
      const preferences = currentPreferences();
      if (!preferences[wantedBy[attention.kind]]) return;
      if (preferences.sounds) chime(chimes[attention.kind]);
      if (front || !systemNotifies) return;
      // Silent: macOS plays its default sound in place of the app's own (a bundled one passed by name), so the chime
      // above is the notification's sound, the same in front and behind.
      shown.add(sessionId);
      void Notifications.show({ id: notificationId(sessionId), title: titleOf(sessionId), body: attention.body, silent: true }).catch(() => {});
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
      shown.add(run.sessionId);
      void Notifications.show({ id: notificationId(run.sessionId), title: run.jobName, body: run.preview || "Finished.", silent: true }).catch(() => {});
    });
  });

  // Read once the window is in front on its conversation.
  effect(() => {
    const id = currentSessionId();
    if (id && inFront()) void Notifications.close(notificationId(id)).catch(() => {});
  });

  Notifications.on("press", ({ id }) => {
    if (!id.startsWith(prefix)) return;
    showMainWindow();
    const sessionId = id.slice(prefix.length);
    if (sessionId === currentSessionId()) return;
    if (gateway()) void openConversation(sessionId, profileOfRun(sessionId));
    else pressed = sessionId;
  });

  onGatewayReady(() => {
    const sessionId = pressed;
    pressed = null;
    if (sessionId && sessionId !== currentSessionId()) void openConversation(sessionId, profileOfRun(sessionId));
  });

  onGatewayForgotten(() => {
    for (const sessionId of shown) void Notifications.close(notificationId(sessionId)).catch(() => {});
    shown.clear();
    pressed = null;
  });
}
