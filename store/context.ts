// What fills the open conversation's context window, read from the gateway as its usage details open.
import { type ContextPart, contextParts } from "../gateway/context";
import { chatLiveId, chatProfile } from "./chat";
import { gateway, onGatewayForgotten } from "./connection";
import { keyed, load, type Loaded } from "./keyed";

const breakdowns = keyed<Loaded<{ parts: ContextPart[] }>>();

/** The open conversation's context by part, once read; the last one read stays while it is read again (tracked where it is read). */
export function contextBreakdown(): Loaded<{ parts: ContextPart[] }> | null {
  const id = chatLiveId();
  return id ? breakdowns.get(id) : null;
}

/** Reads the open conversation's context by part again, its turns having grown it since. */
export function readContextBreakdown() {
  const id = chatLiveId();
  const client = gateway()?.forProfile(chatProfile());
  if (!id) return;
  void load(breakdowns, id, client ? async () => ({ parts: contextParts(await client.request("session.context_breakdown", { session_id: id })) }) : null, true);
}

onGatewayForgotten(() => breakdowns.clear());
