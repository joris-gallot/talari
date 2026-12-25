// System notifications while Talari is not in front: what the open conversation's agent waits on, and the end of its
// turns. One per conversation, the next replacing it, gone once the window is back on that conversation.
import { effect, lifecycle, Notifications } from "nsh";
import { currentSessionId, onChatAttention, openConversation } from "./chat";
import { gateway, onGatewayReady } from "./connection";

const prefix = "chat:";
// A pressed notification's conversation, until the gateway is ready to open it (a press can start the app).
let pressed: string | null = null;

const notificationId = (sessionId: string) => `${prefix}${sessionId}`;

/** Asks the system once whether Talari may notify: call it when the user does something that needs it. */
export async function allowNotifications(): Promise<void> {
  const permission = await Notifications.permission().catch(() => "unavailable");
  if (permission === "default") await Notifications.requestPermission().catch(() => {});
}

/** Notifies of the open conversation's turns while the window is not in front, and opens a pressed one. Call it once, from a component. */
export function watchAttention(): void {
  onChatAttention((attention) => {
    if (lifecycle() === "active") return;
    void Notifications.show({ id: notificationId(attention.sessionId), title: attention.title ?? "Hermes", body: attention.body }).catch(() => {});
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
