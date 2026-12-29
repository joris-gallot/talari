// What the agents ask the user for outside their messages (a skill's secret, a sudo password): shown with the open
// conversation they belong to, answered once. Hermes waits two minutes, then withdraws it; the value goes in the
// answer only, never kept.
import { signal } from "nsh";
import { type Ask, askOf } from "../gateway/asks";
import { chatLiveId } from "./chat";
import { gateway, onGatewayEvent, onGatewayForgotten, onGatewayReady } from "./connection";

const asks = signal<Ask[]>([]);
const answers = new Map<string, (value: string) => void>();
// What is typed in each ask's field, until it is sent, skipped or withdrawn.
const typed = signal<Record<string, string>>({});

/** What the open conversation's agent asks for now, oldest first (tracked where it is read). */
export function openAsks(): Ask[] {
  const live = chatLiveId();
  return live ? asks().filter((ask) => ask.sessionId === live) : [];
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
  asks.update((list) => list.filter((ask) => ask.id !== id));
  typed.update(({ [id]: _gone, ...rest }) => rest);
}

// Each socket's requests: what is still open comes again with the resumes that follow (`open_requests`).
onGatewayReady(() => {
  asks.set([]);
  answers.clear();
  typed.set({});
  gateway()?.onServerRequest(({ id, method, params }) => {
    const ask = askOf(id, method, params);
    if (!ask) return null;
    asks.update((list) => [...list.filter((known) => known.id !== id), ask]);
    return new Promise((resolve) => answers.set(id, (value) => resolve({ value })));
  });
});
onGatewayEvent((event) => {
  if (event.type === "request.cancel") drop(event.requestId);
});
onGatewayForgotten(() => {
  asks.set([]);
  answers.clear();
  typed.set({});
});
