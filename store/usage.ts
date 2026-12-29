// Each agent's usage over a period, as Agent Settings shows it: read from the gateway when its section opens.
import { signal } from "nsh";
import { agentUsageOf, type AgentUsage, type UsagePeriod } from "../gateway/usage";
import { agentScoped } from "./agent-scoped";
import { gatewayApi } from "./connection";
import { agentKey, keyed, load, type Loaded } from "./keyed";

export type UsageRead = Loaded<{ usage: AgentUsage }>;

const reads = keyed<UsageRead>();
const period = signal<UsagePeriod>(30);

/** The period the Usage section shows, the same for every agent (tracked where it is read). */
export const usagePeriod = () => period();
export const showUsagePeriod = (days: UsagePeriod) => period.set(days);

/** An agent's usage over `period` days, `null` before it was asked for (tracked where it is read). */
export const agentUsage = (agent: string, period: UsagePeriod) => reads.get(agentKey(agent, period));

/** Reads an agent's usage over `period` days, unless it is known or on its way; a failed read is tried again. */
export function loadUsage(agent: string, period: UsagePeriod) {
  const api = gatewayApi(agent);
  return load(reads, agentKey(agent, period), api && (async () => ({ usage: agentUsageOf(await api.usage(period), period) })));
}

agentScoped([reads], [reads]);
