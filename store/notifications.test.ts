import { expect, test } from "nsh/test";
import { GatewayClient } from "../gateway/client";
import type { SessionSnapshot } from "../gateway/protocol";
import { gatewayReady, ScriptedGateway } from "../gateway/scripted";
import { openConversation } from "./chat";
import { adoptGateway } from "./connection";
import { notificationId, notifiedConversation } from "./notifications";

const running = new Set<string>();
const snapshot = (id: string): SessionSnapshot => ({ session_id: `live-${id}`, stored_session_id: id, running: running.has(id), info: {}, messages: [] });

let gateway: ScriptedGateway;

async function connect() {
  gateway = new ScriptedGateway((method, params) => {
    if (method === "session.resume") return { result: snapshot(String((params as { session_id: string }).session_id)) };
    return { result: {} };
  });
  gateway.push(gatewayReady(true));
  adoptGateway(await GatewayClient.over(gateway), "http://127.0.0.1:9");
}

/** The profile each `session.resume` of `id` named, in order. */
const resumedOn = (id: string) =>
  gateway.sent
    .filter((message) => message.method === "session.resume")
    .map((message) => message.params as Record<string, unknown>)
    .filter((params) => params.session_id === id)
    .map((params) => params.profile ?? null);

test("a notification's id names its conversation's agent, read back as it is pressed", () => {
  expect(notifiedConversation(notificationId({ id: "s5", profile: "juniper" }))).toEqual({ id: "s5", profile: "juniper" });
  expect(notifiedConversation(notificationId({ id: "s5", profile: null }))).toEqual({ id: "s5", profile: null });
  // One shown before ids named an agent, its conversation not listed.
  expect(notifiedConversation("chat:s5")).toEqual({ id: "s5", profile: null });
  expect(notifiedConversation("update:1.2.0")).toBeNull();
});

test("a notification pressed at launch opens its conversation on its own agent, before the sidebar lists it", async () => {
  await connect();
  await openConversation(notifiedConversation(notificationId({ id: "s5", profile: "juniper" }))!);
  expect(resumedOn("s5")).toEqual(["juniper"]);
});

test("a conversation followed in the background is resumed on its own agent after a reconnection", async () => {
  await connect();
  running.add("s6");
  await openConversation({ id: "s6", profile: "juniper" });
  await openConversation({ id: "s7", profile: null });
  await connect();
  for (let waited = 0; resumedOn("s6").length < 1; waited += 5) {
    if (waited > 2_000) throw new Error("timed out");
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  expect(resumedOn("s6")).toEqual(["juniper"]);
});
