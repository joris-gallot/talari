// The messages sent before, brought back in the composer with Up and Down: the open conversation's, then the rest of
// its agent's prompt history on the gateway, which every message sent here joins.
import { signal, untracked } from "nsh";
import type { Agent } from "../gateway/agent";
import { canRecallNewer, canRecallOlder, historyEntries, notRecalling, type Recall, recallNewer, recallOlder, recallRing, sentTexts } from "../gateway/history";
import { chatItems, chatAgent } from "./chat";
import { agentScoped } from "./agent-scoped";
import { agentRequests, onDisconnected } from "./connection";
import { keyed } from "./keyed";

// Each agent's prompt history, newest first, and when it was read.
const histories = keyed<{ entries: string[]; readAt: number }>();
const freshMs = 60_000;
const recall = signal<Recall>(notRecalling);

/** Reads the agent's prompt history, unless it was read in the last minute. A gateway that does not serve it leaves it empty. */
export async function readHistory(agent: Agent) {
  const key = agent;
  const known = untracked(() => histories.get(key));
  const client = agentRequests(agent);
  if (!client || (known && Date.now() - known.readAt < freshMs)) return;
  const latest = histories.read(key);
  try {
    const entries = historyEntries(await client.request("prompt.history.list", {}));
    if (latest()) histories.put(key, { entries, readAt: Date.now() });
  } catch {
    // Not the machine's owner, or a gateway before it: the conversation's own messages still come back.
    if (latest()) histories.put(key, { entries: known?.entries ?? [], readAt: Date.now() });
  }
}

/** Adds a message sent to the agent's history, here at once and on the gateway, unless Hermes leaves it out. */
export async function rememberSent(agent: Agent, text: string) {
  const sent = text.trim();
  recall.set(notRecalling);
  if (!sent) return;
  const key = agent;
  const add = (entries: string[]) => [sent, ...entries.filter((entry) => entry !== sent)];
  const known = untracked(() => histories.get(key));
  // Read again at the next opening when it was never read: what the gateway holds besides comes then.
  histories.put(key, { entries: add(known?.entries ?? []), readAt: known?.readAt ?? 0 });
  const client = agentRequests(agent);
  if (!client) return;
  try {
    const answer = await client.request("prompt.history.add", { text: sent });
    // A message with a credential's shape is not kept: it is not offered again either.
    if (answer?.remembered === false) histories.update(key, (known) => ({ ...known, entries: known.entries.filter((entry) => entry !== sent) }));
  } catch {
    // Kept here for this run only.
  }
}

const ring = () => recallRing(sentTexts(chatItems()), histories.get(chatAgent())?.entries ?? []);

/** Whether Up brings back a message for `draft` rather than moving the caret (tracked where it is read). */
export const canBringBackOlder = (draft: string) => canRecallOlder(recall(), draft, ring);
/** Whether Down walks back toward what was written (tracked where it is read). */
export const canBringBackNewer = (draft: string) => canRecallNewer(recall(), draft);

/** Up: the older message for the field, `null` when there is none. */
export function bringBackOlder(draft: string): string | null {
  const step = untracked(() => recallOlder(recall(), draft, ring));
  if (step) recall.set(step.recall);
  return step?.text ?? null;
}

/** Down: the newer message for the field, or what was written before the first Up; `null` when not walking. */
export function bringBackNewer(draft: string): string | null {
  const step = untracked(() => recallNewer(recall(), draft));
  if (step) recall.set(step.recall);
  return step?.text ?? null;
}

/** Another conversation opened: its walk starts over. */
export const forgetRecall = () => recall.set(notRecalling);

// An agent deleted, or its gateway removed, takes its prompt history: an agent made later under its name starts without it.
agentScoped([histories]);
onDisconnected(() => recall.set(notRecalling));
