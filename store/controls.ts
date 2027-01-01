// Hermes' session controls of the open conversation (its goal, loop and heartbeat): read as it runs live, followed
// through their updates, and acted on from the card above the composer.
import { effect, signal, untracked } from "nsh";
import { type ControlAction, controlActionLabels, controlResultOf, controlsOf, noControls, type SessionControls } from "../gateway/controls";
import { record } from "../gateway/decode";
import { codeOf, refusalText } from "../gateway/errors";
import { gatewayOf } from "../gateway/agent";
import { gatewaysLacking } from "./agent-scoped";
import { chatAgent, chatLiveId, chatRequests, sendMessage } from "./chat";
import { onDisconnected, onGatewayEvent, onGatewayForgotten } from "./connection";

// By gateway and live session (`sessionKey`): what a read, an action or an update last said.
const controls = signal<Record<string, SessionControls>>({});
const pending = signal<ControlAction | null>(null);
const failure = signal<string | null>(null);
// Updates by session: a read sent before one does not replace what it said.
const updates = new Map<string, number>();

// Live session ids are a gateway's own.
const sessionKey = (gateway: string, sessionId: string) => `${gateway}\n${sessionId}`;
// Gateways without the method: nothing to read there.
const unsupported = gatewaysLacking();

/** The open conversation's controls (tracked where it is read). */
export function openControls(): SessionControls {
  const live = chatLiveId();
  return (live && controls()[sessionKey(gatewayOf(chatAgent()), live)]) || noControls;
}

/** The action on its way, its button waiting (tracked where it is read). */
export const controlPending = () => pending();

/** Why the last action failed (tracked where it is read). */
export const controlFailure = () => failure();

function take(key: string, next: SessionControls) {
  controls.update((all) => ({ ...all, [key]: next }));
}

async function read(sessionId: string) {
  const rpc = chatRequests();
  const gateway = gatewayOf(untracked(chatAgent));
  if (!rpc || untracked(() => unsupported.has(gateway))) return;
  const key = sessionKey(gateway, sessionId);
  const seen = updates.get(key) ?? 0;
  try {
    const next = controlsOf(record(await rpc.request("session.control.read", { session_id: sessionId })).control);
    if (next && (updates.get(key) ?? 0) === seen) take(key, next);
  } catch (error) {
    if (codeOf(error) === -32601) unsupported.add(gateway);
  }
}

/** Reads the open conversation's controls each time it runs live, for as long as the caller's scope lives. */
export function watchControls(): void {
  effect(() => {
    const live = chatLiveId();
    untracked(() => failure.set(null));
    if (live) untracked(() => void read(live));
  });
}

/** Acts on the open conversation's goal, loop or heartbeat; a goal resumed may send its prompt. */
export async function runControl(action: ControlAction) {
  const live = untracked(chatLiveId);
  const rpc = untracked(chatRequests);
  const gateway = gatewayOf(untracked(chatAgent));
  if (!live || !rpc || untracked(pending)) return;
  pending.set(action);
  failure.set(null);
  try {
    const { controls: next, outcome } = controlResultOf(await rpc.request("session.control", { session_id: live, action }));
    if (next) take(sessionKey(gateway, live), next);
    if (outcome?.kind === "send" && untracked(chatLiveId) === live) await sendMessage(outcome.message, [], outcome.shown ?? undefined, outcome.goalResume ?? undefined);
  } catch (error) {
    if (untracked(chatLiveId) === live) failure.set(refusalText(error, `${controlActionLabels[action]} failed.`));
  } finally {
    pending.set(null);
  }
}

onGatewayEvent((event, gateway) => {
  if (event.type !== "session.control.update" || !event.sessionId) return;
  const key = sessionKey(gateway, event.sessionId);
  updates.set(key, (updates.get(key) ?? 0) + 1);
  take(key, event.controls);
});

// A gateway forgotten, its sessions' controls go.
onGatewayForgotten((gateway) => {
  const gone = (key: string) => key.startsWith(`${gateway}\n`);
  for (const key of updates.keys()) if (gone(key)) updates.delete(key);
  controls.update((all) => Object.fromEntries(Object.entries(all).filter(([key]) => !gone(key))));
});

onDisconnected(() => {
  controls.set({});
  updates.clear();
  pending.set(null);
  failure.set(null);
});
