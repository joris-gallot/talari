// The open conversation's manage_connections cards, as the user answers them: the credentials typed for a target
// (kept in memory only, dropped once sent), the answers on their way, and why one was not taken.
import { type ConnectionOperation, type ConnectionTarget, connectionAnswer } from "../gateway/connections";
import { refusalClause } from "../gateway/errors";
import { chatLiveId, chatRequests } from "./chat";
import { onGatewayForgotten } from "./connection";
import { keyed } from "./keyed";

const typed = keyed<Record<string, string>>();
const sending = keyed<boolean>();
const refused = keyed<string>();

const targetKey = (operation: ConnectionOperation, target: ConnectionTarget) => `${operation.opId}\n${target.name}`;

/** What was typed in `target`'s fields, by field name (tracked where it is read). */
export const connectionValues = (operation: ConnectionOperation, target: ConnectionTarget) => typed.get(targetKey(operation, target)) ?? {};

export function typeConnectionValue(operation: ConnectionOperation, target: ConnectionTarget, field: string, value: string) {
  const key = targetKey(operation, target);
  typed.put(key, { ...(typed.get(key) ?? {}), [field]: value });
}

/** Whether an answer of `target` is on its way (`null`: the card's Continue) (tracked where it is read). */
export const isAnswering = (operation: ConnectionOperation, target: ConnectionTarget | null) => !!sending.get(target ? targetKey(operation, target) : operation.opId);

/** Why the card's last answer was not taken (tracked where it is read). */
export const connectionRefusal = (operation: ConnectionOperation) => refused.get(operation.opId);

/** Approves `target` (Try again once it failed), with the credentials typed, or skips it. */
export function answerTarget(operation: ConnectionOperation, target: ConnectionTarget, approved: boolean) {
  const key = targetKey(operation, target);
  const answer = connectionAnswer(target, approved, typed.get(key) ?? {});
  return respond(operation, key, { targets: [answer] }, () => typed.remove(key));
}

/** Lets the agent go on without the targets left: the card's Continue. */
export const continueConnection = (operation: ConnectionOperation) => respond(operation, operation.opId, { settled_by: "continue" });

async function respond(operation: ConnectionOperation, key: string, result: { targets?: ReturnType<typeof connectionAnswer>[]; settled_by?: "continue" }, sent?: () => void) {
  const client = chatRequests();
  const live = chatLiveId();
  if (!client || !live || sending.get(key)) return;
  sending.put(key, true);
  refused.remove(operation.opId);
  try {
    await client.request("connection.respond", { owner: { type: "session", session_id: live }, op_id: operation.opId, result }, 60_000);
    sent?.();
  } catch (error) {
    refused.put(operation.opId, `The answer was not taken: ${refusalClause(error, "the gateway did not take it")}.`);
  } finally {
    sending.remove(key);
  }
}

onGatewayForgotten(() => {
  typed.clear();
  sending.clear();
  refused.clear();
});
