import { expect, test } from "nsh/test";
import { GatewayClient } from "../gateway/client";
import type { SessionSnapshot } from "../gateway/protocol";
import { gatewayReady, ScriptedGateway } from "../gateway/scripted";
import { chatError, chatItems, chatLoad, openConversation, queueMessage, sendMessage, steerQueued, turnRunning } from "./chat";
import { adoptGateway, agentOf } from "./connection";

type Reply = { result?: unknown; error?: unknown };

const greeting: NonNullable<SessionSnapshot["messages"]> = [
  { role: "user", text: "Hello", row_id: 1 },
  { role: "assistant", text: "Hi there", row_id: 2 },
];
// What the gateway stores of the conversation, whichever socket asks.
let stored = greeting;
let running = false;
// How the gateway numbers the conversation's events, when it does, and those a dropped socket missed.
let replay: { epoch: string; last: number; missed: Record<string, unknown>[] } | null = null;
const snapshot = (): SessionSnapshot => ({
  session_id: "live-1",
  stored_session_id: "s1",
  running,
  info: { title: "One" },
  messages: stored,
  ...(replay ? { replay_epoch: replay.epoch, last_sequence: replay.last } : {}),
});

// The messages sent, by submission id, and those the gateway took: one sent again is taken once, as Hermes does.
const submissions: string[] = [];
// The methods asked, whichever socket asked them.
const asked: string[] = [];
const taken = new Set<string>();
let lastSubmit = { submission_id: "", text: "" };

function take({ submission_id, text }: typeof lastSubmit) {
  if (taken.has(submission_id)) return;
  taken.add(submission_id);
  stored = [...stored, { role: "user", text, row_id: stored.length + 1 }];
  running = true;
}

// Replies held back by method, on the socket of the moment.
const holding = new Set<string>();
const held = new Map<string, (reply: Reply) => void>();

let gateway: ScriptedGateway;

/** Connects a new socket to the same gateway, as a reconnection does. */
async function connect() {
  gateway = new ScriptedGateway((method, params) => {
    asked.push(method);
    if (method === "prompt.submit") {
      lastSubmit = params as typeof lastSubmit;
      submissions.push(lastSubmit.submission_id);
    }
    if (holding.has(method)) return new Promise<Reply>((resolve) => held.set(method, resolve));
    if (method === "session.resume") return { result: snapshot() };
    if (method === "session.events.since") return { result: { events: replay?.missed ?? [], truncated: false, snapshot_required: false } };
    if (method === "prompt.submit") {
      // A queued one waits for the turn: it is not stored yet.
      if (!(params as { queued?: boolean }).queued) take(lastSubmit);
      return { result: { admission_id: "a1", status: "queued" } };
    }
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
  submissions.length = 0;
  asked.length = 0;
  await openConversation({ id: "s1", agent: agentOf(null) });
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
  const opening = openConversation({ id: "s1", agent: agentOf(null) });
  await waitFor(() => held.has("session.resume"));
  drop();
  await opening;
  await connect();
  await waitFor(() => chatLoad() === "ready");
  expect(chatItems()).toHaveLength(2);
});

test("a message whose socket dropped before the answer goes again under its submission id: the gateway had it, it runs once", async () => {
  await opened({ running: false });
  holding.add("prompt.submit");
  const sending = sendMessage("Deploy it");
  await waitFor(() => held.has("prompt.submit"));
  take(lastSubmit);
  drop();
  await connect();
  expect(await sending).toBe(true);
  expect(chatError()).toBe(null);
  expect(turnRunning()).toBe(true);
  expect(submissions).toEqual([submissions[0], submissions[0]]);
  expect(chatItems().filter((item) => item.kind === "user" && item.text === "Deploy it")).toHaveLength(1);
});

test("a message whose socket dropped before the gateway had it goes once the socket is back, even said just before", async () => {
  await opened({ running: false });
  stored = [...greeting, { role: "user", text: "Deploy it", row_id: 3 }, { role: "assistant", text: "Done", row_id: 4 }];
  holding.add("prompt.submit");
  const sending = sendMessage("Deploy it");
  await waitFor(() => held.has("prompt.submit"));
  drop();
  await connect();
  expect(await sending).toBe(true);
  expect(chatError()).toBe(null);
  expect(turnRunning()).toBe(true);
  expect(submissions).toEqual([submissions[0], submissions[0]]);
  expect(chatItems().filter((item) => item.kind === "user" && item.text === "Deploy it")).toHaveLength(2);
});

test("a message queued during a turn whose socket dropped before the answer is queued again under its submission id, and not said unqueued", async () => {
  await opened({ running: true });
  holding.add("prompt.submit");
  const queuing = queueMessage("Then deploy");
  await waitFor(() => held.has("prompt.submit"));
  drop();
  await connect();
  expect(await queuing).toBe(true);
  expect(chatError()).toBe(null);
  expect(submissions).toEqual([submissions[0], submissions[0]]);
});

test("a queued message handed to the turn as the socket dropped is handed again once it is back, as Hermes answers an exact retry", async () => {
  await opened({ running: true });
  holding.add("prompt.steer_queued");
  const steering = steerQueued("a7");
  await waitFor(() => held.has("prompt.steer_queued"));
  drop();
  await connect();
  expect(await steering).toBe(true);
  expect(chatError()).toBe(null);
  expect(asked.filter((method) => method === "prompt.steer_queued")).toHaveLength(2);
});

test("a message for the running turn whose admission was lost with its socket is admitted again under its submission id, then handed", async () => {
  await opened({ running: true });
  holding.add("prompt.submit");
  const sending = sendMessage("And check the logs");
  await waitFor(() => held.has("prompt.submit"));
  drop();
  await connect();
  expect(await sending).toBe(true);
  expect(chatError()).toBe(null);
  expect(submissions).toEqual([submissions[0], submissions[0]]);
  expect(asked.filter((method) => method === "prompt.steer_queued")).toHaveLength(1);
  // Read back, the conversation shows the message once, waiting for the turn to read it.
  expect(chatItems().filter((item) => item.kind === "user" && item.text === "And check the logs")).toHaveLength(1);
});

test("a message for the running turn, lost with its socket as it was handed, is handed again, never said maybe read", async () => {
  await opened({ running: true });
  holding.add("prompt.steer_queued");
  const sending = sendMessage("And check the logs");
  await waitFor(() => held.has("prompt.steer_queued"));
  drop();
  await connect();
  expect(await sending).toBe(true);
  expect(chatError()).toBe(null);
  expect(submissions).toHaveLength(1);
  expect(asked.filter((method) => method === "prompt.steer_queued")).toHaveLength(2);
  expect(chatItems().filter((item) => item.kind === "user" && item.text === "And check the logs")).toHaveLength(1);
});

test("a reconnection as a reply streams reads back what the socket missed onto the words shown, each event once", async () => {
  const delta = (seq: number, text: string) => ({ type: "message.delta", session_id: "live-1", payload: { text }, replay_epoch: "e1", seq });
  replay = { epoch: "e1", last: 1, missed: [] };
  try {
    await opened({ running: true });
    gateway.push({ jsonrpc: "2.0", method: "event", params: { type: "message.start", session_id: "live-1", payload: {}, replay_epoch: "e1", seq: 2 } });
    gateway.push({ jsonrpc: "2.0", method: "event", params: delta(3, "Hello") });
    await waitFor(() => chatItems().some((item) => item.kind === "assistant" && item.text === "Hello"));
    drop();
    // The gateway's snapshot holds no word of the reply; what the old socket missed is kept, numbered.
    replay = { epoch: "e1", last: 4, missed: [delta(4, " world")] };
    await connect();
    await waitFor(() => asked.includes("session.events.since"));
    // A live event the replay also holds is shown once.
    gateway.push({ jsonrpc: "2.0", method: "event", params: delta(4, " world") });
    gateway.push({ jsonrpc: "2.0", method: "event", params: delta(5, "!") });
    await waitFor(() => chatItems().some((item) => item.kind === "assistant" && item.text === "Hello world!"));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(chatItems().filter((item) => item.kind === "assistant").map((item) => (item as { text: string }).text)).toEqual(["Hi there", "Hello world!"]);
  } finally {
    replay = null;
  }
});
