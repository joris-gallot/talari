import { expect, test } from "nsh/test";
import { GatewayClient } from "../gateway/client";
import { gatewayReady, ScriptedGateway, scriptedRest } from "../gateway/scripted";
import { openConversation } from "./chat";
import { adoptGateway, agentOf } from "./connection";
import { contextBreakdown, contextEstimate, readContextBreakdown } from "./context";

let answer: { result?: unknown; error?: unknown } = {
  result: { categories: [{ id: "conversation", tokens: 9000 }, { id: "skills", tokens: 2000 }], context_used: 11_000, context_max: 200_000, context_percent: 6, context_estimated: true },
};
const gateway = new ScriptedGateway((method) => {
  if (method === "session.resume") return { result: { session_id: "live-s1", stored_session_id: "s1", running: false, info: { title: "One" }, messages: [] } };
  return method === "session.context_breakdown" ? answer : { result: {} };
});
gateway.push(gatewayReady(true));
adoptGateway(await GatewayClient.over(gateway), "http://gw", scriptedRest(() => [404, { detail: "Not Found" }]).fetch);
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

test("the open conversation's context is read by part as its details open", async () => {
  expect(contextBreakdown()).toBeNull();
  await openConversation({ id: "s1", agent: agentOf(null) });
  readContextBreakdown();
  await settle();
  expect(gateway.sent.filter((m) => m.method === "session.context_breakdown").map((m) => m.params)).toEqual([{ session_id: "live-s1", profile: "default" }]);
  const read = contextBreakdown();
  expect(read?.state === "ready" ? read.parts.map((part) => [part.name, part.tokens]) : read).toEqual([["Conversation", 9000], ["Skills", 2000]]);
  expect(contextEstimate()).toEqual({ used: 11_000, max: 200_000, percent: 6, estimated: true });
});

test("a read that fails leaves the parts read before", async () => {
  answer = { error: { code: -32601, message: "Method not found" } };
  readContextBreakdown();
  await settle();
  expect(contextBreakdown()?.state).toBe("ready");
});
