// What a store keeps for each agent, and when it goes: with its agent, with the gateway, or read again after a reconnection.
import type { Keyed } from "./keyed";
import { onGatewayForgotten, onGatewayReady } from "./connection";
import { keyOfAgent } from "./keyed";
import { onAgentDeleted } from "./profiles";

/**
 * Drops the values `stores` keep by agent (keyed by the agent, or `agentKey`) with their agent and with the gateway.
 * After a reconnection the values `reread` keeps stay shown, and the next `load` of each reads it again: another
 * client may have changed them meanwhile.
 */
export function agentScoped(stores: readonly Keyed<unknown>[], reread: readonly Keyed<unknown>[] = []) {
  onAgentDeleted((agent) => {
    for (const store of stores) store.drop(keyOfAgent(agent));
  });
  onGatewayForgotten(() => {
    for (const store of stores) store.clear();
  });
  if (reread.length)
    onGatewayReady(() => {
      for (const store of reread) store.stale();
    });
}
