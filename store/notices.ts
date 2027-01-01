// Hermes' notices, by the gateway and live session that sent them: shown above the composer of their conversation,
// replaced by key, gone after their time when they have one, withdrawn by Hermes (from one session, or from all of its
// gateway's) or dismissed by the user.
import { signal, untracked } from "nsh";
import { gatewayOf } from "../gateway/agent";
import type { Notice } from "../gateway/notices";
import { chatAgent, chatLiveId } from "./chat";
import { onDisconnected, onGatewayEvent, onGatewayForgotten } from "./connection";

// By `sessionKey`: live session ids are a gateway's own.
const notices = signal<Record<string, Notice[]>>({});
const timers = new Map<string, ReturnType<typeof setTimeout>>();

const sessionKey = (gateway: string, sessionId: string) => `${gateway}\n${sessionId}`;
const ofGateway = (gateway: string) => (key: string) => key.startsWith(`${gateway}\n`);

// The open conversation's, once it runs live.
const openKey = () => {
  const live = chatLiveId();
  const agent = chatAgent();
  return live && agent ? sessionKey(gatewayOf(agent), live) : null;
};

/** The open conversation's notices, oldest first (tracked where it is read). */
export function openNotices(): Notice[] {
  const key = openKey();
  return key ? (notices()[key] ?? []) : [];
}

/** The user closed a notice of the open conversation. */
export function dismissNotice(key: string) {
  const open = untracked(openKey);
  if (open) withdraw(key, (id) => id === open);
}

function show(session: string, notice: Notice) {
  notices.update((all) => ({ ...all, [session]: [...(all[session] ?? []).filter((n) => n.key !== notice.key), notice] }));
  const timer = `${session}\n${notice.key}`;
  clearTimeout(timers.get(timer));
  timers.delete(timer);
  if (notice.ttlMs !== null) timers.set(timer, setTimeout(() => withdraw(notice.key, (id) => id === session), notice.ttlMs));
}

/** Withdraws the notice of `key` from the sessions `from` matches. */
function withdraw(key: string, from: (session: string) => boolean) {
  notices.update((all) => Object.fromEntries(Object.entries(all).map(([id, list]) => [id, from(id) ? list.filter((n) => n.key !== key) : list])));
}

onGatewayEvent((event, gateway) => {
  if (event.type === "notification.show" && event.sessionId) show(sessionKey(gateway, event.sessionId), event.notice);
  if (event.type !== "notification.clear") return;
  // Account-wide, or without a session: every session of this gateway, not another's.
  const one = event.scope === "session" && event.sessionId ? sessionKey(gateway, event.sessionId) : null;
  withdraw(event.key, one ? (id) => id === one : ofGateway(gateway));
});

// A gateway forgotten, its notices and their timers go.
onGatewayForgotten((gateway) => {
  const gone = ofGateway(gateway);
  for (const [timer, handle] of timers)
    if (gone(timer)) {
      clearTimeout(handle);
      timers.delete(timer);
    }
  notices.update((all) => Object.fromEntries(Object.entries(all).filter(([id]) => !gone(id))));
});

onDisconnected(() => {
  for (const timer of timers.values()) clearTimeout(timer);
  timers.clear();
  notices.set({});
});
