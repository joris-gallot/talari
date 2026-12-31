// What fills the open conversation's context window, read from the gateway as its usage details open, and when the
// usage Hermes reports leaves the context out (no model call counted it yet in this run of the agent).
import { type ContextPart, contextParts, type ContextWindow, contextWindow } from "../gateway/context";
import { chatLiveId, chatProfile } from "./chat";
import { gateway, onGatewayForgotten } from "./connection";
import { keyed, load, type Loaded } from "./keyed";

type Breakdown = { parts: ContextPart[]; window: ContextWindow | null };

const breakdowns = keyed<Loaded<Breakdown>>();

/** The open conversation's context by part, once read; the last one read stays while it is read again (tracked where it is read). */
export function contextBreakdown(): Loaded<Breakdown> | null {
  const id = chatLiveId();
  return id ? breakdowns.get(id) : null;
}

/** How full the open conversation's context is, as the last breakdown read estimates it (tracked where it is read). */
export function contextEstimate(): ContextWindow | null {
  const read = contextBreakdown();
  return read?.state === "ready" ? read.window : null;
}

/** Reads the open conversation's context by part again, its turns having grown it since. */
export function readContextBreakdown() {
  const id = chatLiveId();
  const client = gateway()?.forProfile(chatProfile());
  if (!id) return;
  void load(
    breakdowns,
    id,
    client
      ? async () => {
          const result = await client.request("session.context_breakdown", { session_id: id });
          return { parts: contextParts(result), window: contextWindow(result) };
        }
      : null,
    true,
  );
}

onGatewayForgotten(() => breakdowns.clear());
