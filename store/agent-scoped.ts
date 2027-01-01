// What a store keeps for each agent, and when it goes: with its agent, with its gateway, or read again after its reconnection.
import type { Keyed } from "./keyed";
import { signal, untracked } from "nsh";
import { onDisconnected, onGatewayForgotten, onGatewayReady } from "./connection";
import { keyOfAgent, keyOfGateway } from "./keyed";
import { onAgentDeleted } from "./profiles";

/**
 * The gateways that answered a method is missing (an older Hermes), until each connects again: it may have been updated
 * meanwhile, and another gateway is not concerned.
 */
export function gatewaysLacking() {
  const lacking = signal<ReadonlySet<string>>(new Set());
  const without = (gateway: string) => (set: ReadonlySet<string>) => new Set([...set].filter((id) => id !== gateway));
  onGatewayReady((gateway) => lacking.update(without(gateway)));
  onGatewayForgotten((gateway) => lacking.update(without(gateway)));
  onDisconnected(() => lacking.set(new Set()));
  return {
    /** Whether the gateway lacks it (tracked where it is read). */
    has: (gateway: string) => lacking().has(gateway),
    add: (gateway: string) => {
      if (!untracked(lacking).has(gateway)) lacking.update((set) => new Set([...set, gateway]));
    },
  };
}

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
