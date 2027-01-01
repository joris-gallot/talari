// What a store keeps for each agent, and when it goes: with its agent, with its gateway, or read again after its reconnection.
import type { Keyed } from "./keyed";
import { onGatewayForgotten, onGatewayReady } from "./connection";
import { keyOfAgent, keyOfGateway } from "./keyed";
import { onAgentDeleted } from "./profiles";

/**
 * Drops the values `stores` keep by agent (keyed by the agent, or `agentKey`) with their agent and with its gateway.
 * After a reconnection of its gateway the values `reread` keeps stay shown, and the next `load` of each reads it
 * again: another client may have changed them meanwhile.
 */
export function agentScoped(stores: readonly Keyed<unknown>[], reread: readonly Keyed<unknown>[] = []) {
  onAgentDeleted((agent) => {
    for (const store of stores) store.drop(keyOfAgent(agent));
  });
  onGatewayForgotten((gateway) => {
    for (const store of stores) store.drop(keyOfGateway(gateway));
  });
  if (reread.length)
    onGatewayReady((gateway) => {
      for (const store of reread) store.stale(keyOfGateway(gateway));
    });
}
