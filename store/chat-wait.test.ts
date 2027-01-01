import { expect, test } from "nsh/test";
import { GatewayClient } from "../gateway/client";
import { gatewayReady, ScriptedGateway } from "../gateway/scripted";
import { chatWait, openConversation } from "./chat";
import { adoptGateway, agentOf } from "./connection";

const gateway = new ScriptedGateway((method) => {
  if (method === "session.resume") return { result: { session_id: "live-w1", stored_session_id: "w1", running: true, info: { title: "Wait" }, messages: [] } };
  return { result: {} };
});
gateway.push(gatewayReady(true));
adoptGateway(await GatewayClient.over(gateway), "http://127.0.0.1:9");
await openConversation({ id: "w1", agent: agentOf(null) });

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

test("the running turn shows the wait Hermes explains, not its spinner's words, until the model answers", async () => {
  gateway.event("thinking.delta", "live-w1", { text: "\u0ca0_\u0ca0 brainstorming..." });
  await settle();
  expect(chatWait()).toBe(null);
  gateway.event("thinking.delta", "live-w1", { text: "\u23f3 waiting on fake-model \u2014 60s waiting for the first stream chunk" });
  await settle();
  expect(chatWait()).toBe("Waiting on fake-model: 60s waiting for the first stream chunk");
  gateway.event("message.delta", "live-w1", { text: "Here" });
  await settle();
  expect(chatWait()).toBe(null);
  gateway.event("thinking.delta", "live-w1", { text: "\u2699 processing prompt \u2014 31%" });
  await settle();
  gateway.event("thinking.delta", "live-w1", { text: "" });
  await settle();
  expect(chatWait()).toBe(null);
});
