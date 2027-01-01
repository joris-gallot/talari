import { expect, test } from "nsh/test";
import { GatewayClient } from "../gateway/client";
import type { SessionSnapshot } from "../gateway/protocol";
import { gatewayReady, ScriptedGateway, scriptedRest } from "../gateway/scripted";
import { openConversation } from "./chat";
import { adoptGateway, agentOf } from "./connection";
import { setPreference } from "./settings";
import { forgetReadingError, readingError, watchReplies } from "./speech";

const snapshot = (id: string): SessionSnapshot => ({
  session_id: `live-${id}`,
  stored_session_id: id,
  running: false,
  info: { title: `Conversation ${id}`, model: "sonnet", provider: "anthropic" },
  // The other conversation ends on a reply of its own, which a turn ending elsewhere must not read.
  messages: id === "s2" ? [{ role: "user", text: "Second", row_id: 1 }, { role: "assistant", text: "Two", row_id: 2 }] : [],
});

const gateway = new ScriptedGateway((method, params) =>
  method === "session.resume" ? { result: snapshot((params as { session_id: string }).session_id) } : { result: {} },
);
gateway.push(gatewayReady(true));
const rest = scriptedRest(() => [404, { detail: "Not Found" }]);
adoptGateway(await GatewayClient.over(gateway), "http://gw", rest.fetch);
watchReplies();

// A store test has no data folder to play audio from: a reading started stops at once, with its refusal.
const read = () => readingError() !== null;

async function turn(live: string, reply: string) {
  const event = (type: string, payload: Record<string, unknown>) =>
    gateway.push({ jsonrpc: "2.0", method: "event", params: { type, session_id: live, payload } });
  event("message.start", { turn_id: "t1" });
  event("message.delta", { turn_id: "t1", text: reply });
  event("message.complete", { turn_id: "t1", status: "complete" });
  await new Promise((resolve) => setTimeout(resolve, 50));
}

test("replies are not read aloud until the preference asks for it", async () => {
  await openConversation({ id: "s1", agent: agentOf(null) });
  await turn("live-s1", "The disks are fine.");
  expect(read()).toBe(false);
});

test("with the preference on, the open conversation's reply is read aloud as its turn ends", async () => {
  setPreference("readReplies", true);
  await openConversation({ id: "s1", agent: agentOf(null) });
  await turn("live-s1", "All three hosts are up.");
  expect(read()).toBe(true);
  forgetReadingError();
});

test("a reply in a conversation the window does not show is not read", async () => {
  await openConversation({ id: "s2", agent: agentOf(null) });
  await turn("live-s1", "Done in the other one.");
  expect(read()).toBe(false);
  setPreference("readReplies", false);
});
