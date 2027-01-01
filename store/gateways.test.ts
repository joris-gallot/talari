import { expect, test } from "nsh/test";
import { agentAt } from "../gateway/agent";
import { GatewayClient } from "../gateway/client";
import { gatewayReady, ScriptedGateway, scriptedRest } from "../gateway/scripted";
import { chatItems, currentConversation, openConversation } from "./chat";
import { adoptGateway, gatewayId } from "./connection";
import { type ConversationEvent, onConversationEvent } from "./following";

// Two gateways, each with one conversation: Home's `h1` runs on `live-h`, Lab's `l1` on `live-l`.
function gatewayWith(live: string, stored: string) {
  return new ScriptedGateway((method) =>
    method === "session.resume" ? { result: { session_id: live, stored_session_id: stored, running: true, info: { title: stored } } } : { result: {} },
  );
}

const home = "http://127.0.0.1:9";
const lab = "http://127.0.0.1:8";
const list = scriptedRest(() => [200, { sessions: [], total: 0 }]).fetch;

async function connect(socket: ScriptedGateway, origin: string) {
  socket.push(gatewayReady(true));
  adoptGateway(await GatewayClient.over(socket), origin, list);
}

async function waitFor(condition: () => boolean) {
  for (let waited = 0; !condition(); waited += 5) {
    if (waited > 2_000) throw new Error("timed out");
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

const resumes = (socket: ScriptedGateway) => socket.sent.filter((message) => message.method === "session.resume").length;

test("a conversation of a gateway the window no longer shows is still heard, and opening it shows its gateway", async () => {
  const homeSocket = gatewayWith("live-h", "h1");
  const labSocket = gatewayWith("live-l", "l1");
  await connect(labSocket, lab);
  await connect(homeSocket, home);
  const onHome = agentAt(home, "default");
  const onLab = agentAt(lab, "default");
  const heard: ConversationEvent[] = [];
  onConversationEvent((event) => heard.push(event));

  await openConversation({ id: "h1", agent: onHome });
  await waitFor(() => currentConversation()?.id === "h1");
  // Lab's conversation opens: the window shows Lab, and Home's goes on in the background.
  await openConversation({ id: "l1", agent: onLab });
  await waitFor(() => currentConversation()?.id === "l1");
  expect(gatewayId()).toBe(lab);

  homeSocket.event("approval.request", "live-h", { command: "rm -rf build", description: "clean" });
  await waitFor(() => heard.some((event) => event.event.type === "approval.request"));
  const asked = heard.find((event) => event.event.type === "approval.request")!;
  expect(asked.sessionId).toBe("h1");
  expect(asked.agent).toBe(onHome);
  expect(asked.attention?.kind).toBe("approval");
  // The open conversation is Lab's: Home's event shows nothing in it.
  expect(chatItems().some((item) => item.kind === "approval")).toBe(false);

  // Lab's event of the same live id as another of Home's would not reach Home's conversation, nor the reverse.
  labSocket.event("message.start", "live-h");
  await new Promise((resolve) => setTimeout(resolve, 10));
  expect(heard.filter((event) => event.event.type === "message.start")).toEqual([]);

  // Home reconnects: its conversation is followed again on Home, and Lab's open one is not read again.
  const labReads = resumes(labSocket);
  const homeAgain = gatewayWith("live-h", "h1");
  await connect(homeAgain, home);
  await waitFor(() => resumes(homeAgain) > 0);
  expect(homeAgain.sent.find((message) => message.method === "session.resume")?.params).toEqual({ session_id: "h1", omit_messages: true, profile: "default" });
  expect(resumes(labSocket)).toBe(labReads);
  expect(gatewayId()).toBe(lab);

  // Opening Home's conversation again (a notification pressed) shows Home.
  await openConversation({ id: "h1", agent: onHome });
  await waitFor(() => currentConversation()?.id === "h1");
  expect(gatewayId()).toBe(home);
});
