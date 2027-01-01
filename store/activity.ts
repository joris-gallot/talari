// What each conversation the window follows is doing, for the sidebar: a turn running, the agent waiting on the user,
// or a turn ended that the user has not seen (done or failed). The Dock counts the conversations waiting. What the
// user sees is marked read on the gateway, for every device; one read elsewhere after its turn ended is seen here too.
// Hermes' read mark moves the conversation's revision, which a model switch waiting to be confirmed is bound to: it is
// written as a conversation opens and as the user leaves it, never as a turn ends, nor while a switch waits.
import { batch, effect, Notifications, signal, untracked } from "nsh";
import { type Agent, gatewayOf } from "../gateway/agent";
import { currentSessionId } from "./chat";
import { onConversationEvent, onConversationResumed, onFollowLost } from "./following";
import { onGatewayForgotten } from "./connection";
import { allSessions, findSession, onSessionLeaving, refreshSessions, setSessionRead } from "./sessions";
import { inFront } from "./workspace";
import { modelSwitchToConfirm } from "./models";

export type Activity = "running" | "waiting" | "done" | "failed";

const states = signal<Record<string, Activity>>({});
// When each turn ended unseen here (epoch ms): read on the gateway after that, it was seen elsewhere.
const endedAt = new Map<string, number>();
// The conversations shown whose replies the user saw end, to mark read as they leave them.
const owedReads = new Set<string>();
// The gateway of each conversation heard of, for what goes with a gateway.
const gateways = new Map<string, string>();
const heard = (sessionId: string, agent: Agent) => gateways.set(sessionId, gatewayOf(agent));
// How long after the list was last read as the window came back it is read again.
const frontGapMs = 5_000;

/** What the conversation is doing, `null` for nothing to show (tracked where it is read). */
export const conversationActivity = (sessionId: string): Activity | null => states()[sessionId] ?? null;

/** The conversations waiting on the user, in the order they started to (tracked where it is read). */
export const waitingConversations = (): string[] =>
  Object.entries(states())
    .filter(([, activity]) => activity === "waiting")
    .map(([id]) => id);

function set(sessionId: string, activity: Activity | null) {
  if (activity === "done" || activity === "failed") endedAt.set(sessionId, Date.now());
  else endedAt.delete(sessionId);
  states.update((now) => {
    if ((now[sessionId] ?? null) === activity) return now;
    const next = { ...now };
    if (activity) next[sessionId] = activity;
    else delete next[sessionId];
    return next;
  });
}

/** Marks a conversation read on the gateway when `due`, unless a model switch of it waits to be confirmed: owed till then. */
function markRead(id: string, due: boolean) {
  if (!due) return;
  if (modelSwitchToConfirm()?.sessionId === id) {
    owedReads.add(id);
    return;
  }
  owedReads.delete(id);
  queueMicrotask(() => void setSessionRead(id, true));
}

/** Whether the user sees the conversation now: the window in front, on it. */
const watching = (sessionId: string) => untracked(() => inFront() && currentSessionId() === sessionId);

/** Follows the conversations' events, and clears what the user has seen. Call it once, from a component. */
export function watchActivity(): void {
  onConversationEvent(({ sessionId, agent, event }) => {
    heard(sessionId, agent);
    const now = untracked(() => states()[sessionId]);
    switch (event.type) {
      case "message.start":
        set(sessionId, "running");
        break;
      case "approval.request":
      case "clarify.request":
      case "connection.request":
        set(sessionId, "waiting");
        break;
      case "connection.update":
        if (event.operation.settled && now === "waiting") set(sessionId, "running");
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
        if (watching(sessionId)) owedReads.add(sessionId);
        break;
      }
    }
  });

  // Followed again after its events stopped: a turn that ended meanwhile shows as done, or failed, unseen.
  const resuming = new Set<string>();
  onConversationResumed((sessionId, { running, waiting, failed }, agent) => {
    heard(sessionId, agent);
    const ended = resuming.delete(sessionId) && !running && !waiting && !watching(sessionId);
    set(sessionId, waiting ? "waiting" : running ? "running" : ended ? (failed ? "failed" : "done") : null);
  });

  // Seen once the window is in front on it, here and, marked read, on the gateway: as it opens when the gateway holds it
  // unread (or never tracked it, so it is from then on), and as the user leaves it after seeing a reply end. One marked
  // unread while shown stays so until it is left.
  let shown: string | null = null;
  effect(() => {
    const id = currentSessionId();
    const now = id && inFront() ? id : null;
    const left = shown;
    shown = now;
    if (left && left !== now) untracked(() => markRead(left, owedReads.has(left)));
    if (!now || now === left) return;
    const activity = untracked(() => states()[now]);
    const row = untracked(() => findSession(now));
    const ended = activity === "done" || activity === "failed";
    if (ended) set(now, null);
    untracked(() => markRead(now, ended || !!row?.unread || (!!row && row.last_read_at == null)));
  });
  // A switch confirmed or let go: the read it held back goes.
  effect(() => {
    if (modelSwitchToConfirm()) return;
    for (const id of untracked(() => [...owedReads]).filter((id) => id !== shown)) untracked(() => markRead(id, true));
  });

  // A turn that ended unseen here, read on another device after it ended, no longer shows.
  effect(() => {
    const rows = allSessions();
    const seen = [...endedAt].filter(([id, at]) => {
      const read = rows.find((row) => row.id === id)?.last_read_at;
      return !!read && read * 1000 >= at;
    });
    if (seen.length) queueMicrotask(() => batch(() => seen.forEach(([id]) => set(id, null))));
  });

  // What another device did meanwhile (a conversation read, or a new one) shows as the window comes back.
  let front = 0;
  effect(() => {
    if (!inFront()) return;
    if (front && Date.now() - front > frontGapMs) void untracked(refreshSessions);
    front = Date.now();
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
  onGatewayForgotten((gateway) => {
    batch(() => {
      for (const [id, of] of gateways) if (of === gateway) {
        gateways.delete(id);
        set(id, null);
      }
    });
  });
}
