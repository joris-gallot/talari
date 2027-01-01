import { expect, test } from "nsh/test";
import { GatewayClient } from "../gateway/client";
import type { ConnectionOperation } from "../gateway/connections";
import { gatewayReady, ScriptedGateway } from "../gateway/scripted";
import type { ChatItem } from "../gateway/transcript";
import { chatItems, openConversation } from "./chat";
import { adoptGateway, agentOf } from "./connection";
import { answerTarget, connectionRefusal, connectionValues, continueConnection, typeConnectionValue } from "./connections";

const target = {
  name: "echo-server",
  kind: "mcp",
  action: "install",
  state: "pending",
  required_env: [{ name: "ECHO_TOKEN", required: true, secret: true, default: "" }],
  launch: { kind: "stdio", target: "echo hello" },
};
let refuse = false;
const gateway = new ScriptedGateway((method) => {
  if (method === "session.resume") {
    return {
      result: {
        session_id: "live-c1",
        stored_session_id: "c1",
        running: true,
        info: { title: "Installing" },
        messages: [],
        pending_connection: { op_id: "op1", seq: 1, deadline_at: 1, timeout_seconds: 600, tool_call_id: "call_2", targets: [target] },
      },
    };
  }
  if (method === "connection.respond") return refuse ? { error: { code: 4002, message: "invalid answer", data: { reason: "invalid_answer" } } } : { result: { status: "ok", settled: false } };
  return { result: {} };
});
gateway.push(gatewayReady(true));
adoptGateway(await GatewayClient.over(gateway), "http://127.0.0.1:9");
await openConversation({ id: "c1", agent: agentOf(null) });

const card = () => (chatItems().find((item) => item.kind === "connection") as Extract<ChatItem, { kind: "connection" }> | undefined)?.operation as ConnectionOperation;
const answers = () => gateway.sent.filter((m) => m.method === "connection.respond").map((m) => m.params);

test("a card still open as the conversation resumes shows again, and an approval sends the secret typed once, for the live session", async () => {
  expect(card()).toMatchObject({ opId: "op1", settled: false });
  const [row] = card().targets;
  typeConnectionValue(card(), row!, "ECHO_TOKEN", "s3cret");
  await answerTarget(card(), row!, true);
  expect(answers().at(-1)).toEqual({
    owner: { type: "session", session_id: "live-c1" },
    op_id: "op1",
    result: { targets: [{ name: "echo-server", status: "approved", env: { ECHO_TOKEN: "s3cret" } }] },
    profile: "default",
  });
  // Sent, the secret is not kept.
  expect(connectionValues(card(), row!)).toEqual({});
});

test("Continue lets the turn go on, and an answer refused says why on the card", async () => {
  await continueConnection(card());
  expect(answers().at(-1)).toMatchObject({ op_id: "op1", result: { settled_by: "continue" } });
  refuse = true;
  const [row] = card().targets;
  typeConnectionValue(card(), row!, "ECHO_TOKEN", "kept");
  await answerTarget(card(), row!, false);
  expect(answers().at(-1)).toMatchObject({ result: { targets: [{ name: "echo-server", status: "skipped" }] } });
  expect(connectionRefusal(card())).toBe("The answer was not taken: invalid answer.");
  // Not taken, what was typed stays to send again.
  expect(connectionValues(card(), row!)).toEqual({ ECHO_TOKEN: "kept" });
});
