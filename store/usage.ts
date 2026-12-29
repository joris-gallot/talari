// Each agent's usage over a period, as Agent Settings shows it: read from the gateway when its section opens.
import { signal } from "nsh";
import { agentUsageOf, type AgentUsage, type UsagePeriod } from "../gateway/usage";
import { gatewayApi, onGatewayForgotten } from "./connection";
import { keyed, keyOfAgent, load, type Loaded } from "./keyed";
import { onAgentDeleted } from "./profiles";

export type UsageRead = Loaded<{ usage: AgentUsage }>;

const reads = keyed<UsageRead>();
const period = signal<UsagePeriod>(30);

/** The period the Usage section shows, the same for every agent (tracked where it is read). */
export const usagePeriod = () => period();
export const showUsagePeriod = (days: UsagePeriod) => period.set(days);
const keyOf = (agent: string, period: UsagePeriod) => `${agent}\n${period}`;

onGatewayForgotten(() => reads.clear());

/** An agent's usage over `period` days, `null` before it was asked for (tracked where it is read). */
export const agentUsage = (agent: string, period: UsagePeriod) => reads.get(keyOf(agent, period));

/** Reads an agent's usage over `period` days, unless it is known or on its way; a failed read is tried again. */
export function loadUsage(agent: string, period: UsagePeriod) {
  const api = gatewayApi(agent);
  return load(reads, keyOf(agent, period), api && (async () => ({ usage: agentUsageOf(await api.usage(period), period) })));
}

/** Forgets what was read of an agent's usage (it was deleted: another may take its name). */
onAgentDeleted((agent) => reads.drop(keyOfAgent(agent)));
