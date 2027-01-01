// A yes or no of each agent's config, for a switch in Agent Settings: read from the gateway, shown changed at once,
// and back as it was with the refusal when the gateway keeps it.
import type { Agent } from "../gateway/agent";
import { refusalClause } from "../gateway/errors";
import { agentScoped } from "./agent-scoped";
import { agentApi, offlineLine } from "./connection";
import { keyed, load, type Loaded } from "./keyed";

export type SwitchRead = Loaded<{ on: boolean }>;

export interface ConfigSwitch {
  /** Whether an agent has it on, `null` before it was asked for (tracked where it is read). */
  of(agent: Agent): SwitchRead | null;
  /** Reads it from the agent's config, unless it is known or being read; a failed read is tried again. */
  load(agent: Agent): Promise<void>;
  /** Turns it on or off for an agent: `null` once the gateway keeps it, else the line that says why it did not. */
  set(agent: Agent, on: boolean): Promise<string | null>;
}

/** A switch over `on`, what an agent's config says, changed by the `PUT /api/config` body `change` gives; `name` says it in a refusal. */
export function configSwitch(on: (config: unknown) => boolean, change: (on: boolean) => { config: Record<string, unknown> }, name: string): ConfigSwitch {
  const reads = keyed<SwitchRead>();
  agentScoped([reads], [reads]);
  return {
    of: (agent) => reads.get(agent),
    load: (agent) => {
      const api = agentApi(agent);
      return load(reads, agent, api && (async () => ({ on: on(await api.config()) })));
    },
    async set(agent, next) {
      const api = agentApi(agent);
      const known = reads.get(agent);
      if (!api || known?.state !== "ready") return offlineLine;
      reads.put(agent, { state: "ready", on: next });
      const latest = reads.read(agent);
      try {
        await api.changeConfig(change(next));
        return null;
      } catch (error) {
        if (latest()) reads.put(agent, { state: "ready", on: !next });
        return `${name} were not ${next ? "turned on" : "turned off"}: ${refusalClause(error, "the gateway did not answer")}.`;
      }
    },
  };
}
