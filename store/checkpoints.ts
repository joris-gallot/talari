// Hermes' checkpoints: whether each agent keeps them (a switch in Agent Settings), and what the open conversation's
// agent changed since the oldest checkpoint of its folder, for the panel's Changes.
import { checkpointsChange, checkpointsOn, type SessionChanges, sessionChanges } from "../gateway/checkpoints";
import { agentScoped } from "./agent-scoped";
import { chatLiveId, chatProfile, chatRequests } from "./chat";
import { configSwitch } from "./config-switch";
import { agentKey, failureOf, keyed, load, type Loaded } from "./keyed";
import { agentOf } from "./connection";

/** Whether each agent keeps checkpoints, its config's `checkpoints.enabled`: new conversations follow it. */
export const agentCheckpoints = configSwitch(checkpointsOn, checkpointsChange, "Checkpoints");

const reads = keyed<Loaded<{ changes: SessionChanges }>>();

agentScoped([reads], [reads]);

// The open conversation's key once it runs live: checkpoints are read through its live session.
const key = () => {
  const id = chatLiveId();
  return id ? agentKey(agentOf(chatProfile()), id) : null;
};

/** What the open conversation's agent changed, once read (tracked where it is read); `null` before it runs live. */
export function conversationChanges(): Loaded<{ changes: SessionChanges }> | null {
  const at = key();
  return at ? reads.get(at) : null;
}

/** Why the open conversation's changes could not be read (tracked where it is read). */
export const conversationChangesFailure = (): string | null => failureOf(conversationChanges());

/** Reads what the open conversation's agent changed; `again` reads it over what shows. */
export async function readConversationChanges(again = false) {
  const at = key();
  const id = chatLiveId();
  const rpc = chatRequests();
  if (!at || !id) return;
  await load(reads, at, rpc ? () => rpc.request("rollback.session_diff", { session_id: id }).then((result) => ({ changes: sessionChanges(result) })) : null, again);
}
