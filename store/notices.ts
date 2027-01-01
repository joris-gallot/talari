// Hermes' notices, by the live session that sent them: shown above the composer of their conversation, replaced by
// key, gone after their time when they have one, withdrawn by Hermes or dismissed by the user.
import { signal, untracked } from "nsh";
import type { Notice } from "../gateway/notices";
import { chatLiveId } from "./chat";
import { onGatewayEvent, onGatewayForgotten } from "./connection";

const notices = signal<Record<string, Notice[]>>({});
const timers = new Map<string, ReturnType<typeof setTimeout>>();

/** The open conversation's notices, oldest first (tracked where it is read). */
export function openNotices(): Notice[] {
  const live = chatLiveId();
  return live ? (notices()[live] ?? []) : [];
}

/** The user closed a notice of the open conversation. */
export function dismissNotice(key: string) {
  const live = untracked(chatLiveId);
  if (live) withdraw(key, live);
}

function show(sessionId: string, notice: Notice) {
  notices.update((all) => ({ ...all, [sessionId]: [...(all[sessionId] ?? []).filter((n) => n.key !== notice.key), notice] }));
  const timer = `${sessionId}\n${notice.key}`;
  clearTimeout(timers.get(timer));
  timers.delete(timer);
  if (notice.ttlMs !== null) timers.set(timer, setTimeout(() => withdraw(notice.key, sessionId), notice.ttlMs));
}

/** Withdraws the notice of `key` from one session, or from every one. */
function withdraw(key: string, sessionId: string | null) {
  notices.update((all) =>
    Object.fromEntries(Object.entries(all).map(([id, list]) => [id, sessionId === null || id === sessionId ? list.filter((n) => n.key !== key) : list])),
  );
}

onGatewayEvent((event) => {
  if (event.type === "notification.show" && event.sessionId) show(event.sessionId, event.notice);
  if (event.type === "notification.clear") withdraw(event.key, event.scope === "session" ? (event.sessionId ?? null) : null);
});

onGatewayForgotten(() => {
  for (const timer of timers.values()) clearTimeout(timer);
  timers.clear();
  notices.set({});
});
