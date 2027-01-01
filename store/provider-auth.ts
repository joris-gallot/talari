// The open conversation's agent's sign-ins to OAuth providers: read as its conversations open, followed through
// Hermes' news of them, checked again on request, and a stale one shown above the composer until it is back or dismissed.
import { effect, signal, untracked } from "nsh";
import { type SignIn, signInOf, signInsOf } from "../gateway/provider-auth";
import { record } from "../gateway/decode";
import { refusalText } from "../gateway/errors";
import { chatProfile, chatRequests } from "./chat";
import { agentOf, onGatewayEvent, onGatewayForgotten } from "./connection";

// By agent: the sign-ins Hermes checks for it, absent ones left out.
const signIns = signal<Record<string, SignIn[]>>({});
const dismissed = signal<ReadonlySet<string>>(new Set());
const checking = signal<string | null>(null);
const failure = signal<string | null>(null);
// Reads by agent: an older one does not replace a newer one's answer.
const reads = new Map<string, number>();
let reread: ReturnType<typeof setTimeout> | null = null;

// A dismissed card comes back when its sign-in changes.
const dismissKey = (agent: string, signIn: SignIn) => [agent, signIn.provider, signIn.status, signIn.reason ?? ""].join("\n");

/** The open conversation's agent's stale sign-ins, not dismissed (tracked where it is read). */
export function openSignIns(): SignIn[] {
  const agent = agentOf(chatProfile());
  return (signIns()[agent] ?? []).filter((signIn) => signIn.status === "stale" && !dismissed().has(dismissKey(agent, signIn)));
}

/** The provider being checked again (tracked where it is read). */
export const signInChecking = () => checking();

/** Why the last check failed (tracked where it is read). */
export const signInFailure = () => failure();

function take(agent: string, signIn: SignIn) {
  signIns.update((all) => {
    const others = (all[agent] ?? []).filter((kept) => kept.provider !== signIn.provider);
    return { ...all, [agent]: signIn.status === "absent" ? others : [...others, signIn] };
  });
}

async function read() {
  const rpc = chatRequests();
  const agent = agentOf(chatProfile());
  if (!rpc) return;
  const mine = (reads.get(agent) ?? 0) + 1;
  reads.set(agent, mine);
  try {
    const listed = signInsOf(await rpc.request("provider.auth.status", {}));
    if (reads.get(agent) === mine) signIns.update((all) => ({ ...all, [agent]: listed }));
  } catch {
    // An older gateway has no such method: nothing to show.
  }
}

/** Reads the open conversation's agent's sign-ins as it changes or reconnects, for as long as the caller's scope lives. */
export function watchSignIns(): void {
  effect(() => {
    if (!chatRequests()) return;
    void agentOf(chatProfile());
    untracked(() => void read());
  });
}

/** The user closed a sign-in's card: it stays closed until the sign-in changes. */
export function dismissSignIn(signIn: SignIn) {
  const key = dismissKey(agentOf(untracked(chatProfile)), signIn);
  dismissed.update((keys) => new Set([...keys, key]));
}

/** Asks Hermes to check a sign-in again, once the user signed in on the gateway's machine. */
export async function checkSignIn(provider: string) {
  const rpc = untracked(chatRequests);
  const agent = agentOf(untracked(chatProfile));
  if (!rpc || untracked(checking)) return;
  checking.set(provider);
  failure.set(null);
  try {
    const signIn = signInOf(record(await rpc.request("provider.auth.refresh", { provider })).health);
    if (signIn) take(agent, signIn);
  } catch (error) {
    failure.set(refusalText(error, "The sign-in could not be checked."));
  } finally {
    checking.set(null);
  }
}

onGatewayEvent((event) => {
  if (event.type !== "provider.auth.changed") return;
  take(agentOf(event.signIn.owner), event.signIn);
  if (event.signIn.status !== "stale") untracked(() => failure.set(null));
  // Another agent may sign in through this one's login: the open one is read again.
  if (reread) clearTimeout(reread);
  reread = setTimeout(() => void read(), 300);
});

onGatewayForgotten(() => {
  if (reread) clearTimeout(reread);
  reread = null;
  reads.clear();
  signIns.set({});
  dismissed.set(new Set());
  checking.set(null);
  failure.set(null);
});
