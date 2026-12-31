// Hermes' checkpoints: whether each agent keeps them (a switch in Agent Settings), and what the open conversation's
// agent changed since the oldest checkpoint of its folder, for the panel's Changes.
import { signal } from "nsh";
import { checkpointsChange, checkpointsOn, type SessionChanges, sessionChanges } from "../gateway/checkpoints";
import { refusalText } from "../gateway/errors";
import { agentScoped } from "./agent-scoped";
import { chatLiveId, chatProfile } from "./chat";
import { configSwitch } from "./config-switch";
import { gateway } from "./connection";
import { agentKey, keyed, load, type Loaded } from "./keyed";

/** Whether each agent keeps checkpoints, its config's `checkpoints.enabled`: new conversations follow it. */
export const agentCheckpoints = configSwitch(checkpointsOn, checkpointsChange, "Checkpoints");

const reads = keyed<Loaded<{ changes: SessionChanges }>>();
// Why the last read failed, by its key.
const failures = signal<Record<string, string>>({});

agentScoped([reads], [reads]);

// The open conversation's key once it runs live: checkpoints are read through its live session.
const key = () => {
  const id = chatLiveId();
  return id ? agentKey(chatProfile() ?? "", id) : null;
};

/** What the open conversation's agent changed, once read (tracked where it is read); `null` before it runs live. */
export function conversationChanges(): Loaded<{ changes: SessionChanges }> | null {
  const at = key();
  return at ? reads.get(at) : null;
}

/** Why the open conversation's changes could not be read (tracked where it is read). */
export const conversationChangesFailure = (): string | null => failures()[key() ?? ""] ?? null;

/** Reads what the open conversation's agent changed; `again` reads it over what shows. */
export async function readConversationChanges(again = false) {
  const at = key();
  const id = chatLiveId();
  const rpc = gateway()?.forProfile(chatProfile());
  if (!at || !id) return;
  await load(
    reads,
    at,
    rpc
      ? () =>
          rpc.request("rollback.session_diff", { session_id: id }).then(
            (result) => ({ changes: sessionChanges(result) }),
            (error: unknown) => {
              failures.update((all) => ({ ...all, [at]: refusalText(error, "The gateway did not answer.") }));
              throw error;
            },
          )
      : null,
    again,
  );
  if (reads.get(at)?.state === "ready" && failures()[at] !== undefined) failures.update(({ [at]: _gone, ...rest }) => rest);
}
