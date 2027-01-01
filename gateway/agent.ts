// An agent as Talari names it: one profile of one of the gateways it keeps, so that two gateways' `default` differ.

/** A profile of a gateway, `profile@gateway`: what Talari keeps by agent is keyed by it, and its requests go by it. */
export type Agent = string & { readonly agent: unique symbol };

/** A profile's name as the gateway gives it, never an `Agent`: where one is expected, an agent does not type-check. */
export type Profile = string & { readonly agent?: undefined };

/** `profile` on the gateway `gateway` names (a kept gateway's id). Hermes' profile names hold no `@`. */
export const agentAt = (gateway: string, profile: Profile): Agent => `${profile}@${gateway}` as Agent;

/** The profile an agent is, as the gateway names it. */
export const profileOf = (agent: Agent): string => agent.slice(0, agent.indexOf("@"));

/** The gateway an agent lives on. */
export const gatewayOf = (agent: Agent): string => agent.slice(agent.indexOf("@") + 1);
