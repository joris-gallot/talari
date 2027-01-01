import { expect, test } from "nsh/test";
import { GatewayClient } from "../gateway/client";
import { gatewayReady, ScriptedGateway, scriptedRest } from "../gateway/scripted";
import { openConversation } from "./chat";
import { adoptGateway, agentOf } from "./connection";
import { bringBackNewer, bringBackOlder, canBringBackOlder, readHistory, rememberSent } from "./history";

let list: { result?: unknown; error?: unknown } = { result: { entries: ["Check host2", "Summarize the logs"] } };
let add: { result?: unknown; error?: unknown } = { result: { ok: true, remembered: true } };
const gateway = new ScriptedGateway((method) => {
  switch (method) {
    case "session.resume":
      return {
        result: {
          session_id: "live-s1",
          stored_session_id: "s1",
          running: false,
          info: { title: "One" },
          messages: [{ role: "user", text: "Why is the timer failing?", row_id: 1 }, { role: "assistant", text: "Expired keys.", row_id: 2 }, { role: "user", text: "Check host2", row_id: 3 }],
        },
      };
    case "prompt.history.list":
      return list;
    case "prompt.history.add":
      return add;
    default:
      return { result: {} };
  }
});
gateway.push(gatewayReady(true));
adoptGateway(await GatewayClient.over(gateway), "http://gw", scriptedRest(() => [404, { detail: "Not Found" }]).fetch);
const sent = (method: string) => gateway.sent.filter((m) => m.method === method).map((m) => m.params);

await openConversation({ id: "s1", agent: agentOf(null) });

test("Up brings back the conversation's messages, then the rest of its agent's", async () => {
  await readHistory(agentOf(null));
  expect(sent("prompt.history.list")).toEqual([{ profile: "default" }]);
  expect(bringBackOlder("")).toBe("Check host2");
  expect(bringBackOlder("Check host2")).toBe("Why is the timer failing?");
  expect(bringBackOlder("Why is the timer failing?")).toBe("Summarize the logs");
  expect(canBringBackOlder("Summarize the logs")).toBe(false);
  expect(bringBackNewer("Summarize the logs")).toBe("Why is the timer failing?");
  // Read once a minute at most.
  await readHistory(agentOf(null));
  expect(sent("prompt.history.list").length).toBe(1);
});

test("a message sent joins the agent's history first; one Hermes leaves out does not stay", async () => {
  await rememberSent(agentOf(null), " Restart the timer ");
  expect(sent("prompt.history.add")).toEqual([{ text: "Restart the timer", profile: "default" }]);
  expect(bringBackOlder("")).toBe("Check host2");
  expect(bringBackOlder("Check host2")).toBe("Why is the timer failing?");
  expect(bringBackOlder("Why is the timer failing?")).toBe("Restart the timer");

  add = { result: { ok: true, remembered: false } };
  await rememberSent(agentOf(null), "token sk-123");
  expect(bringBackOlder("")).toBe("Check host2");
  expect(bringBackOlder("Check host2")).toBe("Why is the timer failing?");
  expect(bringBackOlder("Why is the timer failing?")).toBe("Restart the timer");
});

test("an agent whose history the gateway refuses still brings back its conversation's messages", async () => {
  list = { error: { code: 4003, message: "permission_denied" } };
  await readHistory(agentOf("juniper"));
  expect(sent("prompt.history.list").at(-1)).toEqual({ profile: "juniper" });
});
