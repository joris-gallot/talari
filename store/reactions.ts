// Whether each agent sees the user's reactions and reacts itself, for Agent Settings: its config's
// `display.message_reactions`, read from the gateway and switched there.
import { refusalClause } from "../gateway/errors";
import { reactionsChange, reactionsOn } from "../gateway/reactions";
import { agentScoped } from "./agent-scoped";
import { gatewayApi, offlineLine } from "./connection";
import { keyed, load, type Loaded } from "./keyed";

export type ReactionsRead = Loaded<{ on: boolean }>;

const reads = keyed<ReactionsRead>();

/** Whether an agent has reactions on, `null` before it was asked for (tracked where it is read). */
export const agentReactions = (agent: string) => reads.get(agent);

/** Reads it from the agent's config, unless it is known or being read; a failed read is tried again. */
export function loadAgentReactions(agent: string) {
  const api = gatewayApi(agent);
  return load(reads, agent, api && (async () => ({ on: reactionsOn(await api.config()) })));
}

/** Turns an agent's reactions on or off: shown at once, back as it was with the refusal when the gateway keeps it. */
export async function setAgentReactions(agent: string, on: boolean): Promise<string | null> {
  const api = gatewayApi(agent);
  const known = reads.get(agent);
  if (!api || known?.state !== "ready") return offlineLine;
  reads.put(agent, { state: "ready", on });
  const latest = reads.read(agent);
  try {
    await api.changeConfig(reactionsChange(on));
    return null;
  } catch (error) {
    if (latest()) reads.put(agent, { state: "ready", on: !on });
    return `Reactions were not ${on ? "turned on" : "turned off"}: ${refusalClause(error, "the gateway did not answer")}.`;
  }
}

agentScoped([reads], [reads]);
