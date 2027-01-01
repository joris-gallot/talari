// What the agents ask the user for outside their messages (a skill's secret, a sudo password): shown with the open
// conversation they belong to, answered once. Hermes waits two minutes, then withdraws it; the value goes in the
// answer only, never kept.
import { signal } from "nsh";
import { gatewayOf } from "../gateway/agent";
import { type Ask, askOf } from "../gateway/asks";
import { chatAgent, chatLiveId } from "./chat";
import { clientAt, onGatewayEvent, onGatewayForgotten, onGatewayReady } from "./connection";

const asks = signal<Ask[]>([]);
// The gateway each ask came from.
const sources = new Map<string, string>();
const answers = new Map<string, (value: string) => void>();
// What is typed in each ask's field, until it is sent, skipped or withdrawn.
const typed = signal<Record<string, string>>({});

/** What the open conversation's agent asks for now, oldest first (tracked where it is read). */
export function openAsks(): Ask[] {
  const live = chatLiveId();
  const gateway = gatewayOf(chatAgent());
  return live ? asks().filter((ask) => ask.sessionId === live && sources.get(ask.id) === gateway) : [];
}

/** What is typed for an ask (tracked where it is read). */
export const askValue = (id: string) => typed()[id] ?? "";
export const typeAskValue = (id: string, value: string) => typed.update((all) => ({ ...all, [id]: value }));

/** Answers an ask; `""` skips it. */
export function answerAsk(id: string, value: string) {
  answers.get(id)?.(value);
  drop(id);
}

function drop(id: string) {
  answers.delete(id);
  sources.delete(id);
  asks.update((list) => list.filter((ask) => ask.id !== id));
  typed.update(({ [id]: _gone, ...rest }) => rest);
}

/** Drops the asks of `gateway`: its socket is gone. */
function dropAll(gateway: string) {
  for (const [id, of] of [...sources]) if (of === gateway) drop(id);
}

// Each socket's requests: what is still open comes again with the resumes that follow (`open_requests`).
onGatewayReady((gateway) => {
  dropAll(gateway);
  clientAt(gateway)?.onServerRequest(({ id, method, params }) => {
    const ask = askOf(id, method, params);
    if (!ask) return null;
    sources.set(id, gateway);
    asks.update((list) => [...list.filter((known) => known.id !== id), ask]);
    return new Promise((resolve) => answers.set(id, (value) => resolve({ value })));
  });
});
onGatewayEvent((event, gateway) => {
  if (event.type === "request.cancel" && sources.get(event.requestId) === gateway) drop(event.requestId);
});
onGatewayForgotten(dropAll);
