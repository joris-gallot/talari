// Tells the user when a conversation they are not looking at needs them or ends a turn: a chime while Talari is in
// front, a system notification (with the same chime) while it is not. One notification per conversation, the next
// replacing it, gone once the window is back on that conversation.
import { effect, lifecycle, Notifications, Sound, untracked } from "nsh";
import type { Attention } from "../gateway/attention";
import attentionSound from "../sounds/attention.wav";
import doneSound from "../sounds/done.wav";
import requestSound from "../sounds/request.wav";
import { chatTitle, currentSessionId, onConversationEvent, openConversation } from "./chat";
import { gateway, onGatewayReady } from "./connection";
import { findSession, sessionTitle } from "./sessions";

const prefix = "chat:";
const volume = 0.6;
// A pressed notification's conversation, until the gateway is ready to open it (a press can start the app).
let pressed: string | null = null;

const chimes: Record<Attention["kind"], string> = {
  reply: doneSound,
  approval: requestSound,
  question: requestSound,
  failed: attentionSound,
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
  return listed ? sessionTitle(listed) : "Hermes";
}

/** Asks the system once whether Talari may notify: call it when the user does something that needs it. */
export async function allowNotifications(): Promise<void> {
  const permission = await Notifications.permission().catch(() => "unavailable");
  if (permission === "default") await Notifications.requestPermission().catch(() => {});
}

/** Chimes and notifies for the conversations the window follows, and opens a pressed notification's. Call it once, from a component. */
export function watchAttention(): void {
  onConversationEvent(({ sessionId, attention }) => {
    if (!attention) return;
    untracked(() => {
      const inFront = lifecycle() === "active";
      if (inFront && sessionId === currentSessionId()) return;
      const sound = chimes[attention.kind];
      if (inFront) return chime(sound);
      void Notifications.show({ id: notificationId(sessionId), title: titleOf(sessionId), body: attention.body, sound })
        .catch(() => false)
        // Not allowed to notify, or nowhere to: the chime alone.
        .then((shown) => !shown && chime(sound));
    });
  });

  // Read once the window is in front on its conversation.
  effect(() => {
    const id = currentSessionId();
    if (id && lifecycle() === "active") void Notifications.close(notificationId(id)).catch(() => {});
  });

  Notifications.on("press", ({ id }) => {
    if (!id.startsWith(prefix)) return;
    const sessionId = id.slice(prefix.length);
    if (sessionId === currentSessionId()) return;
    if (gateway()) void openConversation(sessionId);
    else pressed = sessionId;
  });

  onGatewayReady(() => {
    const sessionId = pressed;
    pressed = null;
    if (sessionId && sessionId !== currentSessionId()) void openConversation(sessionId);
  });
}
