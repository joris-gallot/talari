import { expect, test } from "nsh/test";
import { GatewayClient } from "../gateway/client";
import type { SessionSnapshot } from "../gateway/protocol";
import { gatewayReady, ScriptedGateway } from "../gateway/scripted";
import { chatLoad, chatSendError, chatTitle, openConversation, sendMessage, turnRunning } from "./chat";
import { adoptGateway } from "./connection";

type Reply = { result?: unknown; error?: unknown };

/** Replies the test holds back by method, and lets go of one at a time. */
const held = new Map<string, (reply: Reply) => void>();
const holding = new Set<string>();
const snapshots: Record<string, SessionSnapshot> = {
  s1: { session_id: "live-1", stored_session_id: "s1", running: true, info: { title: "The first one" } },
  s2: { session_id: "live-2", stored_session_id: "s2", running: false, info: { title: "The second one" } },
};

const gateway = new ScriptedGateway((method, params) => {
  if (holding.has(method)) return new Promise<Reply>((resolve) => held.set(method, resolve));
  if (method === "session.resume") return { result: snapshots[(params as { session_id: string }).session_id] };
  return { result: {} };
});
gateway.push(gatewayReady(true));
// No REST route answers on this port: the sidebar's list fails, which these tests do not look at.
adoptGateway(await GatewayClient.over(gateway), "http://127.0.0.1:9");

function hold(method: string) {
  holding.add(method);
}

async function release(method: string, reply: Reply) {
  holding.delete(method);
  await waitFor(() => held.has(method));
  held.get(method)!(reply);
  held.delete(method);
}

async function waitFor(condition: () => boolean) {
  for (let waited = 0; !condition(); waited += 5) {
    if (waited > 2_000) throw new Error("timed out");
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

const submitsTo = (live: string) =>
  gateway.sent.filter((m) => m.method === "prompt.submit" && (m.params as { session_id: string }).session_id === live).length;

test("opening a conversation drops the title and the turn of the one left while its own loads", async () => {
  await openConversation("s1");
  expect(chatTitle()).toBe("The first one");
  expect(turnRunning()).toBe(true);
  hold("session.resume");
  const opening = openConversation("s2");
  expect(chatLoad()).toBe("loading");
  expect(chatTitle()).toBe(null);
  expect(turnRunning()).toBe(false);
  await release("session.resume", { result: snapshots.s2 });
  await opening;
  expect(chatTitle()).toBe("The second one");
});

test("a message steered into a turn that ended goes nowhere once another conversation opened", async () => {
  await openConversation("s1");
  hold("session.steer");
  const sending = sendMessage("And check the logs");
  await openConversation("s2");
  // The turn ended as it was steered: before, the message then went out as the next prompt of the open conversation.
  await release("session.steer", { result: { status: "ended" } });
  expect(await sending).toBe(false);
  expect(submitsTo("live-2")).toBe(0);
});

test("a send that fails after the user left its conversation shows no error on the next one", async () => {
  await openConversation("s2");
  hold("prompt.submit");
  const sending = sendMessage("Deploy it");
  await waitFor(() => turnRunning());
  await openConversation("s1");
  expect(turnRunning()).toBe(true);
  await release("prompt.submit", { error: { code: 5000, message: "The gateway is busy." } });
  expect(await sending).toBe(false);
  expect(chatSendError()).toBe(null);
  // The turn shown is the open conversation's, still running.
  expect(turnRunning()).toBe(true);
});
