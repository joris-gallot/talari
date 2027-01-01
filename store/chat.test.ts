import { expect, test } from "nsh/test";
import { GatewayClient } from "../gateway/client";
import type { SessionSnapshot } from "../gateway/protocol";
import type { ChatItem } from "../gateway/transcript";
import { gatewayReady, ScriptedGateway } from "../gateway/scripted";
import { answerApproval, chatCompacting, chatQueue, chatUpload, editQueued, onQueuedEdit, queueMessage, removeQueued, steerQueued, chatLostTurn, discardLostTurn, retryLostTurn, onDraftReturned, changeWorkdir, chatDrafting, chatItems, chatWorksUnseen, chatLoad, chatError, chatTitle, chatWorkdir, newConversation, openConversation, runCommand, sendMessage, stopTurn, turnRunning } from "./chat";
import { approvalKeeps, toggleApprovalJob } from "./thread";
import { adoptGateway, agentOf } from "./connection";
import { allSessions, deleteSession } from "./sessions";
import { answerAsk, openAsks } from "./asks";

type Reply = { result?: unknown; error?: unknown };

/** Replies the test holds back by method, and lets go of one at a time. */
const held = new Map<string, (reply: Reply) => void>();
const holding = new Set<string>();
const snapshots: Record<string, SessionSnapshot> = {
  s1: { session_id: "live-1", stored_session_id: "s1", running: true, info: { title: "The first one" } },
  s2: { session_id: "live-2", stored_session_id: "s2", running: false, info: { title: "The second one" } },
  s3: { session_id: "live-3", stored_session_id: "s3", running: false, subscription_id: "sub-3", info: { title: "The third one" } },
  s4: {
    session_id: "live-4",
    stored_session_id: "s4",
    running: true,
    info: { title: "Asking" },
    open_requests: [{ id: "srq-1", method: "sudo", params: { session_id: "live-4", command: "apt install jq" } }],
  },
  s5: {
    session_id: "live-5",
    stored_session_id: "s5",
    running: false,
    info: { title: "Lost" },
    pending: [
      { admission_id: "held", status: "unknown", execution_generation: 2, text: "Still checked", detached_hold: { remaining_s: 30 } },
      { admission_id: "adm-lost", status: "unknown", execution_generation: 3, text: "Deploy the site" },
      { admission_id: "adm-next", status: "queued", text: "Then tell me" },
    ],
  },
  s7: {
    session_id: "live-7",
    stored_session_id: "s7",
    running: false,
    info: { title: "Failed" },
    messages: [{ role: "user", text: "Deploy the site", row_id: 1 }],
    inflight: { user: "Deploy the site", assistant: "", streaming: false, error: "HTTP 400: refused", status: "error" },
  },
  s6: {
    session_id: "live-6",
    stored_session_id: "s6",
    running: true,
    info: { title: "Queued" },
    queue_held: true,
    pending: [
      { admission_id: "q2", status: "queued", sequence: 2, text: "Then deploy", controls: ["steer", "send_next", "replace"] },
      { admission_id: "q1", status: "queued", sequence: 1, text: "Check the logs", controls: ["steer", "send_next", "replace"] },
      { admission_id: "stuck", status: "queued", sequence: 3, text: "Kept", controls: ["steer", "send_next", "replace"] },
    ],
  },
};

const gateway = new ScriptedGateway((method, params) => {
  if (holding.has(method)) return new Promise<Reply>((resolve) => held.set(method, resolve));
  if (method === "session.resume") return { result: snapshots[(params as { session_id: string }).session_id] };
  const cwd = (params as { cwd?: string }).cwd;
  if (method === "config.get") return { result: { cwd: cwd ?? "/home/hermes", branch: "" } };
  const command = (params as { command?: string }).command;
  if (method === "slash.exec" && /^(work|goal)\b/.test(command ?? "")) return { error: { code: 4018, message: "skill commands go through command.dispatch" } };
  if (method === "slash.exec") return { result: { output: "42 calls" } };
  const name = (params as { name?: string }).name;
  if (method === "command.dispatch" && name === "goal") return { result: { type: "send", message: "Continue the goal", notice: null, goal_resume: "g1", display: "/goal" } };
  if (method === "prompt.submit" && (params as { goal_resume?: string }).goal_resume === "gone") return { result: { status: "cancelled" } };
  if (method === "command.dispatch" && name === "work") return { result: { type: "skill", name, message: "# The work skill", display: "/work fix it" } };
  if (method === "command.dispatch") return { error: { code: 4018, message: `not a quick/plugin/bundle/skill command: /${name}` } };
  if (method === "session.create") return { result: { session_id: "live-9", stored_session_id: "s9" } };
  if (method === "prompt.submit") return { result: { admission_id: "adm-1", status: "queued" } };
  if (method === "prompt.cancel" && (params as { admission_id: string }).admission_id === "stuck") {
    return { error: { code: 4009, message: "admission already started", data: { reason: "admission_started" } } };
  }
  if (method === "file.attach") return { result: { attached: true, ref_text: `@file:${(params as { name: string }).name}` } };
  if (method === "prompt.btw") return { result: { task_id: "side-1" } };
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
  await openConversation({ id: "s1", agent: agentOf(null) });
  expect(chatTitle()).toBe("The first one");
  expect(turnRunning()).toBe(true);
  hold("session.resume");
  const opening = openConversation({ id: "s2", agent: agentOf(null) });
  expect(chatLoad()).toBe("loading");
  expect(chatTitle()).toBe(null);
  expect(turnRunning()).toBe(false);
  await release("session.resume", { result: snapshots.s2 });
  await opening;
  expect(chatTitle()).toBe("The second one");
});

test("a message waits while its conversation loads, or once it did not load: it would start another conversation", async () => {
  await openConversation({ id: "s2", agent: agentOf(null) });
  hold("session.resume");
  const opening = openConversation({ id: "s3", agent: agentOf(null) });
  const creates = gateway.sent.filter((m) => m.method === "session.create").length;
  expect(await sendMessage("Hello")).toBe(false);
  expect(await runCommand("/usage")).toBe(false);
  await release("session.resume", { error: { code: 5000, message: "busy" } });
  await opening;
  expect(chatLoad()).toBe("failed");
  expect(await sendMessage("Hello")).toBe(false);
  expect(gateway.sent.filter((m) => m.method === "session.create").length).toBe(creates);
});

test("a conversation whose turn failed out of sight says why once opened", async () => {
  await openConversation({ id: "s7", agent: agentOf(null) });
  expect(chatItems().map((item) => item.kind)).toEqual(["user", "notice"]);
  expect(chatItems()[1]).toMatchObject({ text: "HTTP 400: refused" });
});

test("a message for the running turn, admitted as the user left its conversation, is not handed to another one", async () => {
  await openConversation({ id: "s1", agent: agentOf(null) });
  const handed = gateway.sent.filter((m) => m.method === "prompt.steer_queued").length;
  hold("prompt.submit");
  const sending = sendMessage("And check the logs");
  await waitFor(() => held.has("prompt.submit"));
  await openConversation({ id: "s2", agent: agentOf(null) });
  await release("prompt.submit", { result: { admission_id: "adm-1", status: "queued" } });
  // Queued on its own conversation, it runs there after the turn.
  expect(await sending).toBe(true);
  expect(submitsTo("live-2")).toBe(0);
  expect(gateway.sent.filter((m) => m.method === "prompt.steer_queued").length).toBe(handed);
  expect(chatItems().some((item) => item.kind === "user")).toBe(false);
});

test("a send that fails after the user left its conversation shows no error on the next one", async () => {
  await openConversation({ id: "s2", agent: agentOf(null) });
  hold("prompt.submit");
  const sending = sendMessage("Deploy it");
  await waitFor(() => turnRunning());
  await openConversation({ id: "s1", agent: agentOf(null) });
  expect(turnRunning()).toBe(true);
  await release("prompt.submit", { error: { code: 5000, message: "The gateway is busy." } });
  expect(await sending).toBe(false);
  expect(chatError()).toBe(null);
  // The turn shown is the open conversation's, still running.
  expect(turnRunning()).toBe(true);
});

test("deleting the open conversation lets go of its subscription, as the gateway's socket refuses session.close", async () => {
  await openConversation({ id: "s3", agent: agentOf(null) });
  // No REST route answers here: the delete itself fails, after the window let go of the conversation.
  await deleteSession({ id: "s3", title: "The third one", agent: agentOf(null) });
  expect(gateway.sent.some((m) => m.method === "session.close")).toBe(false);
  expect(gateway.sent.filter((m) => m.method === "session.detach").map((m) => m.params)).toEqual([{ session_id: "live-3", subscription_id: "sub-3", profile: "default" }]);
});

test("a folder picked for a new conversation goes with its first message, as the user's pick", async () => {
  newConversation();
  expect(await changeWorkdir("/srv/sites/blog")).toBe(null);
  expect(chatWorkdir()).toEqual({ cwd: "/srv/sites/blog", branch: null });
  await sendMessage("Draft the next post");
  const create = gateway.sent.find((m) => m.method === "session.create");
  expect(create?.params).toMatchObject({ cwd: "/srv/sites/blog", cwd_explicit: true });
});

test("a command shows what it printed, a new conversation's session created first", async () => {
  await openConversation({ id: "s2", agent: agentOf(null) });
  expect(await runCommand("/usage")).toBe(true);
  expect(chatItems().at(-1)).toMatchObject({ kind: "command", command: "/usage", output: "42 calls", state: "done" });
  newConversation();
  const created = gateway.sent.filter((m) => m.method === "session.create").length;
  expect(await runCommand("/usage")).toBe(true);
  expect(gateway.sent.filter((m) => m.method === "session.create").length).toBe(created + 1);
  expect(gateway.sent.findLast((m) => m.method === "slash.exec")?.params).toEqual({ session_id: "live-9", command: "usage", profile: "default" });
  expect(chatItems().at(-1)).toMatchObject({ kind: "command", output: "42 calls", state: "done" });
});

test("a skill's message is sent, its bubble showing the command", async () => {
  newConversation();
  await runCommand("/work fix it");
  const submit = gateway.sent.findLast((m) => m.method === "prompt.submit");
  expect((submit?.params as { text: string }).text).toBe("# The work skill");
  expect(chatItems().find((item) => item.kind === "user")).toMatchObject({ text: "/work fix it" });
  expect(chatItems().some((item) => item.kind === "command")).toBe(false);
});

test("/goal's message carries its resume token, and a goal gone meanwhile sends nothing", async () => {
  newConversation();
  await runCommand("/goal");
  const submit = gateway.sent.findLast((m) => m.method === "prompt.submit");
  expect(submit?.params).toMatchObject({ text: "Continue the goal", goal_resume: "g1" });

  newConversation();
  expect(await sendMessage("Continue the goal", [], "/goal", "gone")).toBe(false);
  expect(turnRunning()).toBe(false);
  expect(chatItems().some((item) => item.kind === "user")).toBe(false);
  const note = chatItems().find((item) => item.kind === "command");
  expect(note).toMatchObject({ command: "/goal", state: "done" });
  expect(note?.kind === "command" && note.output).toMatch(/goal was cleared or changed/);
});

test("a message for the running turn is queued under its submission id and handed to the turn, its bubble standing for it, not the queue card", async () => {
  await openConversation({ id: "s1", agent: agentOf(null) });
  expect(await sendMessage("And check the logs")).toBe(true);
  const submit = gateway.sent.findLast((m) => m.method === "prompt.submit");
  expect(submit?.params).toMatchObject({ session_id: "live-1", text: "And check the logs", queued: true });
  expect(typeof (submit?.params as { submission_id?: unknown }).submission_id).toBe("string");
  expect(gateway.sent.findLast((m) => m.method === "prompt.steer_queued")?.params).toMatchObject({ session_id: "live-1", admission_id: "adm-1" });
  expect(chatItems().at(-1)).toMatchObject({ kind: "user", text: "And check the logs", steer: true });
  gateway.event("session.info", "live-1", { pending: [{ admission_id: "adm-1", status: "started", steering: true, sequence: 1, text: "And check the logs" }] });
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(chatQueue().messages).toEqual([]);
  // The turn never read it: back in the queue, it runs after the turn, from the card.
  gateway.event("session.info", "live-1", { pending: [{ admission_id: "adm-1", status: "queued", sequence: 1, text: "And check the logs", controls: ["steer"] }] });
  await waitFor(() => chatQueue().messages.length === 1);
  expect(chatQueue().messages[0]).toMatchObject({ admission: "adm-1", text: "And check the logs", steering: false });
  expect(chatItems().some((item) => item.kind === "user" && item.text === "And check the logs")).toBe(false);
  gateway.event("session.info", "live-1", { pending: [] });
});

test("a message handed to a turn that just ended waits in the queue, to run after it, with nothing to say", async () => {
  await openConversation({ id: "s1", agent: agentOf(null) });
  hold("prompt.steer_queued");
  const sending = sendMessage("Option 3");
  await waitFor(() => held.has("prompt.steer_queued"));
  await release("prompt.steer_queued", { error: { code: 4009, message: "session idle", data: { reason: "session_idle" } } });
  expect(await sending).toBe(true);
  expect(chatError()).toBe(null);
  expect(chatItems().some((item) => item.kind === "user" && item.text === "Option 3")).toBe(false);
  expect(chatQueue().messages.map((m) => m.admission)).toEqual(["adm-1"]);
  gateway.event("session.info", "live-1", { pending: [] });
});

test("a message the turn refused for another reason says why, and waits in the queue", async () => {
  await openConversation({ id: "s1", agent: agentOf(null) });
  hold("prompt.steer_queued");
  const sending = sendMessage("Option 4");
  await waitFor(() => held.has("prompt.steer_queued"));
  await release("prompt.steer_queued", { error: { code: 4030, message: "not yours", data: { reason: "permission_denied" } } });
  expect(await sending).toBe(true);
  expect(chatError()).toMatch(/^The message was not sent in this turn: .+\. It waits in the queue\.$/);
  expect(chatQueue().messages.map((m) => m.admission)).toEqual(["adm-1"]);
  gateway.event("session.info", "live-1", { pending: [] });
});

test("a Stop the gateway refuses says why under the conversation", async () => {
  await openConversation({ id: "s1", agent: agentOf(null) });
  hold("session.interrupt");
  const stopping = stopTurn();
  // Read again, the conversation names no generation to stop either.
  await release("session.interrupt", { error: { code: 4009, message: "stale", data: { reason: "stale_generation" } } });
  await stopping;
  expect(chatError()).toMatch(/did not stop: the turn changed elsewhere/);
});

test("a Stop refused as stale without its generation goes once more on the one the conversation runs", async () => {
  snapshots.s1 = { ...snapshots.s1, execution_generation: 4 };
  try {
    await openConversation({ id: "s1", agent: agentOf(null) });
    // A queued message started the next turn before its news came.
    snapshots.s1 = { ...snapshots.s1, execution_generation: 5 };
    hold("session.interrupt");
    const stopping = stopTurn();
    await release("session.interrupt", { error: { code: 4009, message: "stale", data: { reason: "stale_generation" } } });
    await stopping;
    expect(chatError()).toBe(null);
    const sent = gateway.sent.filter((m) => m.method === "session.interrupt").slice(-2);
    expect(sent.map((m) => (m.params as { execution_generation: number }).execution_generation)).toEqual([4, 5]);
  } finally {
    snapshots.s1 = { ...snapshots.s1, execution_generation: undefined };
  }
});

test("a Stop refused as stale goes once more on the generation the refusal names", async () => {
  await openConversation({ id: "s1", agent: agentOf(null) });
  hold("session.interrupt");
  const stopping = stopTurn();
  await release("session.interrupt", { error: { code: 4009, message: "stale", data: { reason: "stale_generation", execution_generation: 7 } } });
  await stopping;
  expect(chatError()).toBe(null);
  const sent = gateway.sent.filter((m) => m.method === "session.interrupt").slice(-1)[0];
  expect(sent?.params).toMatchObject({ execution_generation: 7 });
});

test("a conversation followed in the background is resumed without its messages once its events stop", async () => {
  await openConversation({ id: "s2", agent: agentOf(null) });
  await openConversation({ id: "s1", agent: agentOf(null) });
  const before = gateway.sent.length;
  gateway.event("session.replay_gap", "live-2");
  await waitFor(() => gateway.sent.slice(before).some((m) => m.method === "session.resume"));
  expect(gateway.sent.slice(before).find((m) => m.method === "session.resume")?.params).toMatchObject({ session_id: "s2", omit_messages: true });
});

test("a replay gap on the open conversation opens it again, messages and all", async () => {
  await openConversation({ id: "s1", agent: agentOf(null) });
  const before = gateway.sent.length;
  gateway.event("session.replay_gap", "live-1");
  await waitFor(() => gateway.sent.slice(before).some((m) => m.method === "session.resume"));
  const resume = gateway.sent.slice(before).find((m) => m.method === "session.resume");
  expect(resume?.params).toMatchObject({ session_id: "s1" });
  expect((resume?.params as { omit_messages?: boolean }).omit_messages).toBeUndefined();
});

test("allowing a schedule card names the tasks kept, and a refused answer says so", async () => {
  await openConversation({ id: "s1", agent: agentOf(null) });
  gateway.event("approval.request", "live-1", {
    prompt_id: "p9",
    choices: ["once", "deny"],
    approval_kind: "schedule",
    jobs: [
      { index: 1, name: "Brief", summary: "Every day at 7am" },
      { index: 2, name: "Digest", summary: "Mondays" },
    ],
  });
  await waitFor(() => chatItems().some((item) => item.kind === "approval" && item.promptId === "p9"));
  const card = () => chatItems().find((item) => item.kind === "approval" && item.promptId === "p9") as Extract<ChatItem, { kind: "approval" }>;
  expect(approvalKeeps(card())).toEqual([1, 2]);
  toggleApprovalJob(card(), 1);
  hold("approval.respond");
  const answering = answerApproval("p9", "once");
  await waitFor(() => held.has("approval.respond"));
  expect(gateway.sent.findLast((m) => m.method === "approval.respond")?.params).toMatchObject({ prompt_id: "p9", choice: "once", include: [2] });
  await release("approval.respond", { error: { code: 4000, message: "invalid params", data: { reason: "invalid_params" } } });
  await answering;
  expect(chatError()).toMatch(/^The answer was not sent: invalid params\.$/);
});

test("a call being written shows until it starts or the turn moves on", async () => {
  await openConversation({ id: "s1", agent: agentOf(null) });
  gateway.event("tool.generating", "live-1", { name: "execute_code" });
  await waitFor(() => chatDrafting() === "execute_code");
  gateway.event("tool.start", "live-1", { tool_id: "c1", name: "execute_code", args: { code: "print(1)" } });
  await waitFor(() => chatDrafting() === null);
  gateway.event("tool.generating", "live-1", { name: "tool_call" });
  await waitFor(() => chatDrafting() === "tool_call");
  // Progress of another call says nothing of the draft.
  gateway.event("tool.progress", "live-1", { tool_id: "c1", percent: 50 });
  gateway.event("message.delta", "live-1", { text: "Done" });
  await waitFor(() => chatDrafting() === null);
  gateway.event("tool.generating", "live-1", { name: "image_generate" });
  await waitFor(() => chatDrafting() === "image_generate");
  gateway.event("message.complete", "live-1", { status: "complete" });
  await waitFor(() => !turnRunning());
  expect(chatDrafting()).toBeNull();
});

test("a running turn with nothing of it showing says it works, until its next words come", async () => {
  await openConversation({ id: "s1", agent: agentOf(null) });
  await waitFor(() => chatWorksUnseen());
  gateway.event("message.delta", "live-1", { text: "Here" });
  await waitFor(() => !chatWorksUnseen());
  gateway.event("message.complete", "live-1", { status: "complete" });
  await waitFor(() => !turnRunning());
  await new Promise((resolve) => setTimeout(resolve, 700));
  expect(chatWorksUnseen()).toBe(false);
});

test("a sudo password still asked when the conversation is resumed is asked again, and answered once", async () => {
  await openConversation({ id: "s4", agent: agentOf(null) });
  await waitFor(() => openAsks().some((ask) => ask.id === "srq-1"));
  await openConversation({ id: "s4", agent: agentOf(null) });
  expect(openAsks().filter((ask) => ask.id === "srq-1")).toHaveLength(1);
  answerAsk("srq-1", "hunter2");
  await waitFor(() => gateway.sent.some((m) => m.id === "srq-1"));
  expect(gateway.sent.filter((m) => m.id === "srq-1")).toEqual([{ jsonrpc: "2.0", id: "srq-1", result: { value: "hunter2" } }]);
});

test("a message whose admission is cancelled before its turn ends the wait and goes back to the composer", async () => {
  await openConversation({ id: "s2", agent: agentOf(null) });
  const returned: string[] = [];
  const stop = onDraftReturned((text) => returned.push(text));
  expect(await sendMessage("Run the backup")).toBe(true);
  expect(turnRunning()).toBe(true);
  gateway.event("message.complete", "live-2", { text: "", admission_id: "someone-else", outcome: "cancelled" });
  gateway.event("message.complete", "live-2", { text: "", admission_id: "adm-1", outcome: "cancelled" });
  await waitFor(() => !turnRunning());
  stop();
  expect(returned).toEqual(["Run the backup"]);
  expect(chatItems().some((item) => item.kind === "user" && item.text === "Run the backup")).toBe(false);
});

test("a turn whose end was lost ends once session.info says idle, unless a turn starts right after", async () => {
  await openConversation({ id: "s1", agent: agentOf(null) });
  expect(turnRunning()).toBe(true);
  gateway.event("session.info", "live-1", { running: false });
  gateway.event("message.start", "live-1", { turn_id: "t2", user_text: "" });
  await new Promise((resolve) => setTimeout(resolve, 400));
  expect(turnRunning()).toBe(true);
  gateway.event("session.info", "live-1", { running: false });
  await waitFor(() => !turnRunning());
});

test("a conversation whose live session Hermes reclaimed is resumed before its next message", async () => {
  await openConversation({ id: "s2", agent: agentOf(null) });
  gateway.push({ jsonrpc: "2.0", method: "event", params: { type: "session.reclaimed", payload: { session_id: "live-2", stored_session_id: "s2", reason: "idle_timeout" } } });
  await new Promise((resolve) => setTimeout(resolve, 20));
  const before = gateway.sent.length;
  expect(await sendMessage("Still there?")).toBe(true);
  const sent = gateway.sent.slice(before).map((m) => m.method);
  expect(sent.indexOf("session.resume")).toBeGreaterThanOrEqual(0);
  expect(sent.indexOf("session.resume")).toBeLessThan(sent.indexOf("prompt.submit"));
  expect(gateway.sent.slice(before).find((m) => m.method === "session.resume")?.params).toMatchObject({ session_id: "s2", omit_messages: true });
});

test("/btw asks a side agent, and its answer fills the command's row", async () => {
  await openConversation({ id: "s2", agent: agentOf(null) });
  expect(await runCommand("/btw what changed?")).toBe(true);
  expect(gateway.sent.filter((m) => m.method === "prompt.btw").slice(-1)[0]?.params).toMatchObject({ session_id: "live-2", text: "what changed?" });
  expect(gateway.sent.some((m) => m.method === "slash.exec" && (m.params as { command: string }).command.startsWith("btw"))).toBe(false);
  await waitFor(() => chatItems().some((item) => item.kind === "command" && item.task === "side-1"));
  gateway.event("btw.complete", "live-2", { task_id: "side-1", text: "Only the README.", question: "what changed?" });
  await waitFor(() => chatItems().some((item) => item.kind === "command" && item.state === "done" && item.output === "Only the README."));
  expect(turnRunning()).toBe(false);
});

test("a message lost as the gateway restarted is let go, or let go and sent again", async () => {
  await openConversation({ id: "s5", agent: agentOf(null) });
  expect(chatLostTurn()).toEqual({ admission: "adm-lost", generation: 3, text: "Deploy the site" });
  expect(await discardLostTurn()).toBe(true);
  expect(gateway.sent.filter((m) => m.method === "prompt.resolve_unknown").slice(-1)[0]?.params).toMatchObject({ session_id: "live-5", admission_id: "adm-lost", execution_generation: 3 });
  expect(chatLostTurn()).toBe(null);
  await openConversation({ id: "s5", agent: agentOf(null) });
  const before = submitsTo("live-5");
  await retryLostTurn();
  expect(submitsTo("live-5")).toBe(before + 1);
  // A session.info that publishes the list without it takes the card away; one without a list leaves it.
  await openConversation({ id: "s5", agent: agentOf(null) });
  gateway.event("session.info", "live-5", { title: "Lost" });
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(chatLostTurn()).not.toBe(null);
  gateway.event("session.info", "live-5", { pending: [] });
  await waitFor(() => chatLostTurn() === null);
});

test("a compacting status line labels the turn's unseen work until the turn shows life again", async () => {
  await openConversation({ id: "s1", agent: agentOf(null) });
  gateway.event("status.update", "live-1", { kind: "compacting", text: "compacting context" });
  await waitFor(() => chatCompacting());
  gateway.event("message.delta", "live-1", { text: "Back" });
  await waitFor(() => !chatCompacting());
});

test("leaving an idle conversation lets go of its subscription; opening it again resumes it", async () => {
  await openConversation({ id: "s3", agent: agentOf(null) });
  const before = gateway.sent.length;
  await openConversation({ id: "s2", agent: agentOf(null) });
  expect(gateway.sent.slice(before).filter((m) => m.method === "session.detach").map((m) => m.params)).toEqual([{ session_id: "live-3", subscription_id: "sub-3", profile: "default" }]);
  await openConversation({ id: "s3", agent: agentOf(null) });
  const replayed = gateway.sent.length;
  gateway.event("session.replay_gap", "live-3");
  await waitFor(() => gateway.sent.slice(replayed).some((m) => m.method === "session.resume"));
  expect(gateway.sent.slice(replayed).some((m) => m.method === "session.detach")).toBe(false);
});

test("Option-Return during a turn queues the message, which shows until Hermes lists the queue without it", async () => {
  await openConversation({ id: "s1", agent: agentOf(null) });
  expect(chatQueue()).toEqual({ messages: [], held: false });
  expect(await queueMessage("Then deploy")).toBe(true);
  expect(gateway.sent.filter((m) => m.method === "prompt.submit").slice(-1)[0]?.params).toMatchObject({ session_id: "live-1", text: "Then deploy", queued: true });
  expect(chatQueue().messages.map((m) => [m.admission, m.text])).toEqual([["adm-1", "Then deploy"]]);
  // Its turn started: the list Hermes publishes no longer has it.
  gateway.event("session.info", "live-1", { pending: [] });
  await waitFor(() => chatQueue().messages.length === 0);
});

test("with no turn running, a queued message is sent as any other", async () => {
  await openConversation({ id: "s2", agent: agentOf(null) });
  expect(await queueMessage("Hello")).toBe(true);
  expect((gateway.sent.filter((m) => m.method === "prompt.submit").slice(-1)[0]?.params as { queued?: boolean }).queued).toBe(undefined);
  expect(chatQueue().messages).toEqual([]);
});

test("a queued message is steered, edited or removed, and comes back with the refusal when Hermes keeps it", async () => {
  await openConversation({ id: "s6", agent: agentOf(null) });
  expect(chatQueue().held).toBe(true);
  expect(chatQueue().messages.map((m) => m.admission)).toEqual(["q1", "q2", "stuck"]);

  expect(await steerQueued("q1")).toBe(true);
  expect(gateway.sent.filter((m) => m.method === "prompt.steer_queued").slice(-1)[0]?.params).toMatchObject({ session_id: "live-6", admission_id: "q1" });
  expect(chatQueue().messages[0]).toMatchObject({ admission: "q1", steering: true, edit: false });

  const edited: string[] = [];
  const stop = onQueuedEdit((text) => edited.push(text));
  await editQueued("q2");
  stop();
  expect(edited).toEqual(["Then deploy"]);
  expect(gateway.sent.filter((m) => m.method === "prompt.cancel").slice(-1)[0]?.params).toMatchObject({ admission_id: "q2" });
  expect(chatQueue().messages.map((m) => m.admission)).toEqual(["q1", "stuck"]);

  expect(await removeQueued("stuck")).toBe(false);
  expect(chatQueue().messages.map((m) => m.admission)).toEqual(["q1", "stuck"]);
  expect(chatError()).toBe("The message was not removed: admission already started.");
});

test("a message's attachments are counted under it as each reaches the gateway", async () => {
  await openConversation({ id: "s2", agent: agentOf(null) });
  const notes = [1, 2, 3].map((n) => ({ id: `d${n}`, kind: "file" as const, name: `note${n}.txt`, path: null, preview: null, size: 1, type: "text/plain", bytes: new Uint8Array([n]) }));
  hold("file.attach");
  const sending = sendMessage("Three notes", notes);
  const sent = () => {
    const item = chatItems().find((each) => each.kind === "user" && each.text === "Three notes");
    return item ? chatUpload(item.id)?.sent : undefined;
  };
  await waitFor(() => sent() === 0);
  await release("file.attach", { result: { attached: true, ref_text: "@file:note1.txt" } });
  hold("file.attach");
  await waitFor(() => sent() === 1);
  await release("file.attach", { result: { attached: true, ref_text: "@file:note2.txt" } });
  expect(await sending).toBe(true);
  expect(sent()).toBe(undefined);
  expect(gateway.sent.filter((m) => m.method === "prompt.submit").slice(-1)[0]?.params).toMatchObject({ text: "@file:note1.txt\n@file:note2.txt\n@file:note3.txt\n\nThree notes" });
});

test("more images than a message carries are refused before any goes", async () => {
  await openConversation({ id: "s2", agent: agentOf(null) });
  const before = gateway.sent.length;
  const photos = Array.from({ length: 11 }, (_, n) => ({ id: `i${n}`, kind: "image" as const, name: `photo${n}.png`, path: null, preview: null, size: 1, type: "image/png", bytes: new Uint8Array([n]) }));
  expect(await sendMessage("Eleven photos", photos)).toBe(false);
  expect(gateway.sent.length).toBe(before);
  expect(chatError()).toBe("A message takes 10 images at most: remove some to send it.");
});

test("a new conversation is listed as its first message starts on its way, and taken back if it does not go", async () => {
  const note = { id: "d9", kind: "file" as const, name: "notes.txt", path: null, preview: null, size: 1, type: "text/plain", bytes: new Uint8Array([1]) };
  newConversation();
  hold("file.attach");
  const sending = sendMessage("Sum these up", [note]);
  await waitFor(() => allSessions().some((s) => s.id === "s9"));
  expect(allSessions().find((s) => s.id === "s9")).toMatchObject({ preview: "Sum these up", title: null });
  await release("file.attach", { error: { code: 5028, message: "disk full" } });
  expect(await sending).toBe(false);
  expect(allSessions().some((s) => s.id === "s9")).toBe(false);

  // Sent: it stays.
  newConversation();
  expect(await sendMessage("Hello again")).toBe(true);
  expect(allSessions().some((s) => s.id === "s9")).toBe(true);
});

test("a new conversation left while its attachments go shows its message and their count again, without asking the gateway", async () => {
  const notes = [1, 2].map((n) => ({ id: `e${n}`, kind: "file" as const, name: `photo${n}.txt`, path: null, preview: null, size: 1, type: "text/plain", bytes: new Uint8Array([n]) }));
  newConversation();
  hold("file.attach");
  const sending = sendMessage("Look at these", notes);
  await waitFor(() => allSessions().some((s) => s.id === "s9"));
  const message = () => chatItems().find((each) => each.kind === "user" && each.text === "Look at these");
  await waitFor(() => !!message() && chatUpload(message()!.id)?.sent === 0);

  await openConversation({ id: "s2", agent: agentOf(null) });
  expect(message()).toBe(undefined);
  const resumes = gateway.sent.filter((m) => m.method === "session.resume").length;
  await openConversation({ id: "s9", agent: agentOf(null) });
  // Hermes stores it with its message: until then, the window shows it as it was left.
  expect(gateway.sent.filter((m) => m.method === "session.resume").length).toBe(resumes);
  expect(chatLoad()).toBe("ready");
  expect(turnRunning()).toBe(true);
  expect(chatUpload(message()!.id)).toEqual({ sent: 0, total: 2 });

  await release("file.attach", { result: { attached: true, ref_text: "@file:photo1.txt" } });
  expect(await sending).toBe(true);
  expect(gateway.sent.filter((m) => m.method === "prompt.submit").slice(-1)[0]?.params).toMatchObject({ session_id: "live-9" });
  expect(chatUpload(message()!.id)).toBe(null);
  // Sent, it opens from the gateway again.
  await openConversation({ id: "s2", agent: agentOf(null) });
  await openConversation({ id: "s9", agent: agentOf(null) });
  expect(gateway.sent.filter((m) => m.method === "session.resume").length).toBe(resumes + 2);
});
