// What each conversation the window follows is doing, for the sidebar: a turn running, the agent waiting on the user,
// or a turn ended that the user has not seen (done or failed). The Dock counts the conversations waiting.
import { batch, effect, Notifications, signal, untracked } from "nsh";
import { currentSessionId } from "./chat";
import { onConversationEvent, onConversationResumed, onFollowLost } from "./following";
import { onGatewayForgotten } from "./connection";
import { onSessionLeaving } from "./sessions";
import { inFront } from "./workspace";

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
const watching = (sessionId: string) => untracked(() => inFront() && currentSessionId() === sessionId);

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
      case "approval.cancelled":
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

  // Followed again after its events stopped: a turn that ended meanwhile shows as done, or failed, unseen.
  const resuming = new Set<string>();
  onConversationResumed((sessionId, { running, waiting, failed }) => {
    const ended = resuming.delete(sessionId) && !running && !waiting && !watching(sessionId);
    set(sessionId, waiting ? "waiting" : running ? "running" : ended ? (failed ? "failed" : "done") : null);
  });

  // Seen once the window is in front on it.
  effect(() => {
    const id = currentSessionId();
    if (!id || !inFront()) return;
    const now = untracked(() => states()[id]);
    if (now === "done" || now === "failed") set(id, null);
  });

  effect(() => {
    const waiting = Object.values(states()).filter((activity) => activity === "waiting").length;
    void Notifications.setBadge(waiting).catch(() => {});
  });

  onSessionLeaving((id) => set(id, null));

  // Their turns are not heard until they are resumed, which says where each stands; one that cannot be stays clear.
  onFollowLost((conversations) => {
    batch(() => {
      for (const { id } of conversations) {
        const activity = untracked(states)[id];
        if ((activity === "running" || activity === "waiting") && id !== untracked(currentSessionId)) {
          resuming.add(id);
          set(id, null);
        }
      }
    });
  });
  onGatewayForgotten(() => states.set({}));
}
