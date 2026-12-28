// What each conversation the window follows is doing, for the sidebar: a turn running, the agent waiting on the user,
// or a turn ended that the user has not seen (done or failed). The Dock counts the conversations waiting.
import { batch, effect, lifecycle, Notifications, signal, untracked } from "nsh";
import { currentSessionId } from "./chat";
import { onConversationEvent, onConversationResumed } from "./following";
import { onGatewayForgotten, onGatewayReady } from "./connection";
import { onSessionLeaving } from "./sessions";

export type Activity = "running" | "waiting" | "done" | "failed";

const states = signal<Record<string, Activity>>({});

/** What the conversation is doing, `null` for nothing to show (tracked where it is read). */
export const conversationActivity = (sessionId: string): Activity | null => states()[sessionId] ?? null;

/** The conversations waiting on the user, in the order they started to (tracked where it is read). */
export const waitingConversations = (): string[] =>
  Object.entries(states())
    .filter(([, activity]) => activity === "waiting")
    .map(([id]) => id);

function set(sessionId: string, activity: Activity | null) {
  states.update((now) => {
    if ((now[sessionId] ?? null) === activity) return now;
    const next = { ...now };
    if (activity) next[sessionId] = activity;
    else delete next[sessionId];
    return next;
  });
}

/** Whether the user sees the conversation now: the window in front, on it. */
const watching = (sessionId: string) => untracked(() => lifecycle() === "active" && currentSessionId() === sessionId);

/** Follows the conversations' events, and clears what the user has seen. Call it once, from a component. */
export function watchActivity(): void {
  onConversationEvent(({ sessionId, event }) => {
    const now = untracked(() => states()[sessionId]);
    switch (event.type) {
      case "message.start":
        set(sessionId, "running");
        break;
      case "approval.request":
      case "clarify.request":
        set(sessionId, "waiting");
        break;
      // Answered, here or elsewhere, or the turn moved on without it.
      case "approval.settled":
      case "clarify.settled":
      case "message.delta":
      case "tool.start":
        if (now === "waiting") set(sessionId, "running");
        break;
      case "message.complete": {
        const { status } = event;
        if (status === "interrupted" || watching(sessionId)) set(sessionId, null);
        else set(sessionId, status === "error" ? "failed" : "done");
        break;
      }
    }
  });

  onConversationResumed((sessionId, { running, waiting }) => set(sessionId, waiting ? "waiting" : running ? "running" : null));

  // Seen once the window is in front on it.
  effect(() => {
    const id = currentSessionId();
    if (!id || lifecycle() !== "active") return;
    const now = untracked(() => states()[id]);
    if (now === "done" || now === "failed") set(id, null);
  });

  effect(() => {
    const waiting = Object.values(states()).filter((activity) => activity === "waiting").length;
    void Notifications.setBadge(waiting).catch(() => {});
  });

  onSessionLeaving((id) => set(id, null));

  // A new connection follows only the open conversation: the others' turns are no longer heard.
  onGatewayReady(() => {
    batch(() => {
      for (const [id, activity] of Object.entries(untracked(states))) {
        if ((activity === "running" || activity === "waiting") && id !== untracked(currentSessionId)) set(id, null);
      }
    });
  });
  onGatewayForgotten(() => states.set({}));
}
