// A `/` line in the composer: the completions offered as it is typed, and running it, by Talari itself (the commands a
// window runs: new, model, stop, retry, branch, title) or on the gateway, shown in the conversation either way.
import { isLocalCommand, type LocalCommand, type SlashChoice, slashChoicesOf, slashCommandOf, unavailableCommands } from "../gateway/slash";
import { branchConversation, chatLiveId, chatAgent, chatRequests, currentSessionId, newConversation, noteCommand, retryLastTurn, runCommand, stopTurn, turnRunning } from "./chat";
import { onGatewayEvent, onGatewayReady } from "./connection";
import { keyOfGateway } from "./keyed";
import { askModelPicker } from "./models";
import { agentName } from "./profiles";
import { findSession, renameSession } from "./sessions";

// The commands a window cannot run, by agent, from `commands.catalog`: read once per connection, and again as skills move.
const unavailableByProfile = new Map<string, Promise<Set<string>>>();

/** The completions of the `/` line `line`, for the open conversation's agent: the ones a window cannot run left out. */
export async function slashChoices(line: string): Promise<SlashChoice[]> {
  const client = chatRequests();
  if (!client) return [];
  const key = chatAgent();
  let unavailable = unavailableByProfile.get(key);
  if (!unavailable) {
    unavailable = client.request("commands.catalog", {}).then(unavailableCommands, () => new Set<string>());
    unavailableByProfile.set(key, unavailable);
  }
  const live = chatLiveId();
  const [result, hidden] = await Promise.all([client.request("complete.slash", { text: line, ...(live ? { session_id: live } : {}) }), unavailable]);
  return slashChoicesOf(result, line, hidden);
}

// The commands Talari runs itself; one that cannot run now says why under it.
const localRuns: Record<LocalCommand, (arg: string, line: string) => unknown> = {
  new: () => newConversation(),
  model: () => askModelPicker(),
  stop: (_, line) => (turnRunning() ? stopTurn() : noteCommand(line, `${agentName(chatAgent())} is not working.`, true)),
  retry: async (_, line) => (await retryLastTurn()) || noteCommand(line, "There is no reply to ask again for.", true),
  branch: async (_, line) => (await branchConversation(null)) || noteCommand(line, "Only a conversation with messages can be copied.", true),
  title: (arg, line) => {
    const session = findSession(currentSessionId() ?? "");
    if (!session) return noteCommand(line, "Only a conversation with messages can be renamed.", true);
    if (!arg) return noteCommand(line, "Write the title after /title.", true);
    return renameSession(session, arg);
  },
};

/** Runs a `/` line from the composer: Talari's own commands here, the others on the gateway. */
export async function runSlashLine(line: string) {
  const command = slashCommandOf(line);
  if (!command) return;
  if (isLocalCommand(command.name)) await localRuns[command.name](command.arg, line);
  else await runCommand(line);
}

// Read again after a reconnection, and as skills change: the event names no agent, so each of its gateway's.
const forget = (gateway: string) => {
  const of = keyOfGateway(gateway);
  for (const key of [...unavailableByProfile.keys()]) if (of(key)) unavailableByProfile.delete(key);
};
onGatewayReady(forget);
onGatewayEvent((event, gateway) => {
  if (event.type === "skills.changed") forget(gateway);
});
