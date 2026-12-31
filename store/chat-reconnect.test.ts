import { expect, test } from "nsh/test";
import { GatewayClient } from "../gateway/client";
import type { SessionSnapshot } from "../gateway/protocol";
import { gatewayReady, ScriptedGateway } from "../gateway/scripted";
import { chatError, chatItems, chatLoad, openConversation, sendMessage, turnRunning } from "./chat";
import { adoptGateway } from "./connection";

type Reply = { result?: unknown; error?: unknown };

const greeting: NonNullable<SessionSnapshot["messages"]> = [
  { role: "user", text: "Hello", row_id: 1 },
  { role: "assistant", text: "Hi there", row_id: 2 },
];
// What the gateway stores of the conversation, whichever socket asks.
let stored = greeting;
let running = false;
const snapshot = (): SessionSnapshot => ({ session_id: "live-1", stored_session_id: "s1", running, info: { title: "One" }, messages: stored });

// Replies held back by method, on the socket of the moment.
const holding = new Set<string>();
const held = new Map<string, (reply: Reply) => void>();

let gateway: ScriptedGateway;

/** Connects a new socket to the same gateway, as a reconnection does. */
async function connect() {
  gateway = new ScriptedGateway((method) => {
    if (holding.has(method)) return new Promise<Reply>((resolve) => held.set(method, resolve));
    if (method === "session.resume") return { result: snapshot() };
    if (method === "prompt.submit") return { result: { admission_id: "a1", status: "queued" } };
    return { result: {} };
  });
  gateway.push(gatewayReady(true));
  adoptGateway(await GatewayClient.over(gateway), "http://127.0.0.1:9");
}

/** The socket drops with what it held unanswered. */
function drop() {
  holding.clear();
  held.clear();
  gateway.end(1006);
}

async function waitFor(condition: () => boolean) {
  for (let waited = 0; !condition(); waited += 5) {
    if (waited > 2_000) throw new Error("timed out");
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

async function opened(state: { running: boolean }) {
  stored = greeting;
  running = state.running;
  await openConversation({ id: "s1", profile: null });
}

await connect();

test("a reconnection reads the open conversation again in place: it stays on screen until the answer comes", async () => {
  await opened({ running: false });
  drop();
  holding.add("session.resume");
  stored = [...greeting, { role: "user", text: "From the phone", row_id: 3 }];
  await connect();
  await waitFor(() => held.has("session.resume"));
  expect(chatLoad()).toBe("ready");
  expect(chatItems()).toHaveLength(2);
  holding.delete("session.resume");
  held.get("session.resume")!({ result: snapshot() });
  await waitFor(() => chatItems().length === 3);
});

test("a conversation still loading as the socket dropped is opened again once it is back", async () => {
  await opened({ running: false });
  holding.add("session.resume");
  const opening = openConversation({ id: "s1", profile: null });
  await waitFor(() => held.has("session.resume"));
  drop();
  await opening;
  await connect();
  await waitFor(() => chatLoad() === "ready");
  expect(chatItems()).toHaveLength(2);
});

test("a message whose socket dropped before the answer is read back once it is back: there, it was sent", async () => {
  await opened({ running: false });
  holding.add("prompt.submit");
  const sending = sendMessage("Deploy it");
  await waitFor(() => held.has("prompt.submit"));
  // The gateway took it: stored, its turn running.
  stored = [...greeting, { role: "user", text: "Deploy it", row_id: 3 }];
  running = true;
  drop();
  await connect();
  expect(await sending).toBe(true);
  expect(chatError()).toBe(null);
  expect(turnRunning()).toBe(true);
});

test("a message whose socket dropped before the answer, not there once it is back, was not sent", async () => {
  await opened({ running: false });
  holding.add("prompt.submit");
  const sending = sendMessage("Deploy it");
  await waitFor(() => held.has("prompt.submit"));
  drop();
  await connect();
  expect(await sending).toBe(false);
  expect(chatError()).toMatch(/not sent/);
  expect(chatItems()).toHaveLength(2);
});

test("a message for the running turn, lost with its socket, may have been read: the user decides", async () => {
  await opened({ running: true });
  holding.add("session.steer");
  const sending = sendMessage("And check the logs");
  await waitFor(() => held.has("session.steer"));
  drop();
  await connect();
  expect(await sending).toBe(false);
  expect(chatError()).toMatch(/may have read it/);
});
