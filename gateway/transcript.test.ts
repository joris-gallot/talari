import { expect, test } from "nsh/test";
import { decodeEvent, type GatewayEvent } from "./events";
import {
  applyEvent,
  type ChatItem,
  clarifyReply,
  foldTurns,
  fromRows,
  lastTurn,
  lastUserRow,
  reactionTarget,
  resendText,
  sentPromptId,
  settlePrompt,
  type ShownItem,
  takesReactions,
  toolPreview,
  turnShowsLife,
  withClarifyState,
  withFailedTurn,
  withInflight,
  withPendingPrompt,
  withPrompts,
  withReactions,
  withSteer,
  workDuration,
} from "./transcript";

const event = (type: string, payload: Record<string, unknown> = {}): GatewayEvent => decodeEvent({ type, session_id: "live", payload });
const play = (items: ChatItem[], events: GatewayEvent[]) => events.reduce((list, e) => applyEvent(list, e), items);

test("a stored transcript keeps user, assistant and tool rows in order", () => {
  const items = fromRows([
    { role: "user", text: "List files", row_id: 1 },
    { role: "tool", name: "terminal", context: "ls", row_id: 2 },
    { role: "assistant", text: "Two files.", reasoning: "Ran ls.", row_id: 3 },
    { role: "system", text: "hidden", row_id: 4 },
  ]);
  expect(items.map((item) => item.kind)).toEqual(["user", "tool", "assistant"]);
  expect(items[2]).toMatchObject({ text: "Two files.", reasoning: "Ran ls.", streaming: false });
});

test("a transcript sent as stored rows reads like a projected one", () => {
  const call = (id: string, name: string, args: Record<string, unknown>) => ({ id, function: { name, arguments: JSON.stringify(args) } });
  const items = fromRows([
    { role: "user", content: "Check the backup timer", row_id: 1 },
    { role: "user", content: "[System: model switched]", row_id: 2 },
    { role: "assistant", tool_calls: [call("c1", "terminal", { command: "systemctl  status\nbackup.timer" })], reasoning: "Look at the unit.", row_id: 3 },
    { role: "tool", tool_call_id: "c1", tool_name: "terminal", content: "<untrusted_tool_result>...", row_id: 4 },
    { role: "assistant", content: "", tool_calls: [call("c2", "browser_exec", { code: "# Open the status page\nnew_tab()" })], row_id: 5 },
    { role: "tool", tool_call_id: "c2", tool_name: "browser_exec", content: "ok", row_id: 6 },
    { role: "tool", tool_call_id: "lost", tool_name: "read_file", content: "ok", row_id: 7 },
    { role: "assistant", content: [{ type: "text", text: "The key " }, { type: "text", text: "expired." }], row_id: 8 },
    { role: "assistant", content: "scaffolding", display_kind: "hidden", row_id: 9 },
  ]);
  expect(items.map((item) => item.kind)).toEqual(["user", "assistant", "tool", "tool", "tool", "assistant"]);
  expect(items[0]).toMatchObject({ text: "Check the backup timer" });
  expect(items[1]).toMatchObject({ text: "", reasoning: "Look at the unit." });
  expect(items[2]).toMatchObject({ name: "terminal", detail: "systemctl status backup.timer" });
  expect(items[3]).toMatchObject({ name: "browser_exec", detail: "Open the status page" });
  expect(items[4]).toMatchObject({ name: "read_file", detail: "" });
  expect(items[5]).toMatchObject({ text: "The key expired." });
});

test("a tool row's preview follows Hermes: the step's comment, else the main argument on one line", () => {
  expect(toolPreview("browser_exec", { code: "click_at_xy(200, 131)\ntime.sleep(2)" })).toBe("click_at_xy(200, 131) time.sleep(2)");
  expect(toolPreview("web_extract", { urls: ["https://a.example", "https://b.example"] })).toBe("https://a.example");
  expect(toolPreview("my_plugin", { query: "deploy key" })).toBe("deploy key");
  expect(toolPreview("my_plugin", { other: 1 })).toBe("");
  expect(toolPreview("terminal", { command: "x".repeat(100) })).toHaveLength(80);
});

test("the turn's start confirms the pending message instead of adding a second one", () => {
  const items = play(withPendingPrompt([], "p1", "Hello"), [event("message.start", { turn_id: "t1", user_text: "Hello" })]);
  expect(items).toEqual([{ id: "p1", kind: "user", text: "Hello", pending: false }]);
});

test("a start without the prompt's text, or the gateway admitting it, confirms the message sent", () => {
  // The gateway leaves user_text out for a long or quoted prompt.
  const started = play(withPendingPrompt([], "p1", "Hello"), [event("message.start", { turn_id: "t1", user_submission_id: "s1" })]);
  expect(started).toEqual([{ id: "p1", kind: "user", text: "Hello", pending: false }]);
  const id = sentPromptId(1);
  const admitted = settlePrompt(withPendingPrompt([], id, "Hello"), id);
  expect(admitted).toEqual([{ id, kind: "user", text: "Hello", pending: false }]);
  // Then the turn's start, with its text, finds nothing left to confirm and adds no second message.
  expect(play(admitted, [event("message.start", { turn_id: "t1", user_text: "Hello" })])).toHaveLength(1);
});

test("a message sent with attachments is confirmed by a start that carries their refs", () => {
  const shown = [{ id: "d0", kind: "file" as const, name: "a.log", path: null, preview: null, size: 10 }];
  const id = sentPromptId(1);
  const pending = withPendingPrompt([], id, "Fix it", undefined, shown);
  const started = play(pending, [event("message.start", { turn_id: "t1", user_text: "@file:uploads/a.log\n\nFix it" })]);
  expect(started).toHaveLength(1);
  expect(started[0]).toMatchObject({ pending: false, attachments: shown });
  // Already admitted: the start adds nothing.
  expect(play(settlePrompt(pending, id), [event("message.start", { turn_id: "t1", user_text: "@file:uploads/a.log\n\nFix it" })])).toHaveLength(1);
});

test("another window's message shows its attachments, and a stored one reads them back", () => {
  const live = play([], [event("message.start", { turn_id: "t2", user_text: "What is this?", user_attachment_refs: ["@image:/i/u.png"] })]);
  expect(live[0]).toMatchObject({ kind: "user", text: "What is this?", attachments: [{ kind: "image", path: "/i/u.png" }] });
  const stored = fromRows([{ role: "user", text: "What do you see in this image?\n\n@image:/i/v.png", row_id: 1 }]);
  expect(stored[0]).toMatchObject({ kind: "user", text: "", attachments: [{ kind: "image", name: "v.png" }] });
});

test("deltas stream into one reply, which completes", () => {
  const items = play(
    [],
    [
      event("message.start", { turn_id: "t1", user_text: "Hi" }),
      event("reasoning.delta", { turn_id: "t1", text: "Thinking " }),
      event("message.delta", { turn_id: "t1", text: "Hel" }),
      event("message.delta", { turn_id: "t1", text: null }),
      event("message.delta", { turn_id: "t1", text: "lo" }),
    ],
  );
  const reply = items[1] as Extract<ChatItem, { kind: "assistant" }>;
  expect(reply).toMatchObject({ text: "Hello", reasoning: "Thinking ", streaming: true });
  const done = applyEvent(items, event("message.complete", { turn_id: "t1", status: "complete", text: "Hello" }));
  expect(done[1]).toMatchObject({ text: "Hello", streaming: false, status: "complete" });
  expect(done.length).toBe(2);
});

test("a tool call splits the reply around it and completes with its summary", () => {
  const items = play(
    [],
    [
      event("message.delta", { turn_id: "t1", text: "Let me look." }),
      event("tool.start", { tool_id: "c1", name: "terminal", preview: "ls -la" }),
      event("tool.complete", { tool_id: "c1", name: "terminal", summary: "3 files", duration_s: 0.4 }),
      event("message.delta", { turn_id: "t1", text: "Found 3." }),
    ],
  );
  expect(items.map((item) => item.kind)).toEqual(["assistant", "tool", "assistant"]);
  expect(items[0]).toMatchObject({ streaming: false });
  expect(items[1]).toMatchObject({ state: "done", detail: "3 files", durationS: 0.4 });
  expect(items[2]).toMatchObject({ text: "Found 3.", streaming: true });
});

test("a tool call keeps its input, output, diff and failure for its card", () => {
  const items = play(
    [],
    [
      event("tool.start", { tool_id: "c1", name: "terminal", preview: "make", args: { command: "make" } }),
      event("tool.complete", { tool_id: "c1", name: "terminal", result: { exit_code: 2, output: "error: missing rule" }, duration_s: 1.2 }),
      event("tool.start", { tool_id: "c2", name: "patch", preview: "a.ts" }),
      event("tool.complete", { tool_id: "c2", name: "patch", result: { success: true }, inline_diff: "a/a.ts → b/a.ts\n-old\n+new" }),
    ],
  );
  expect(items[0]).toMatchObject({ input: '{\n  "command": "make"\n}', failure: "Exited with code 2.", output: { hidden: 0 } });
  expect((items[0] as { output: { text: string } }).output.text).toContain("missing rule");
  expect(items[1]).toMatchObject({ failure: null, diff: [{ kind: "file", text: "a.ts" }, { kind: "remove", text: "old" }, { kind: "add", text: "new" }] });
});

test("a stored call opens onto its arguments and its result", () => {
  const items = fromRows([
    { role: "assistant", content: "", tool_calls: [{ id: "k1", function: { name: "read_file", arguments: '{"path":"notes.md"}' } }] },
    { role: "tool", tool_call_id: "k1", content: '{"success": false, "error": "No such file"}' },
  ]);
  expect(items).toHaveLength(1);
  expect(items[0]).toMatchObject({ kind: "tool", name: "read_file", detail: "notes.md", input: '{\n  "path": "notes.md"\n}', failure: "No such file" });
});

test("a call through the bridge shows as the tool it ran, live and read back", () => {
  const args = { calls: [{ name: "image_generate", arguments: { prompt: "a pixel cat" } }] };
  const stored = fromRows([
    { role: "assistant", content: "", tool_calls: [{ id: "b1", function: { name: "tool_call", arguments: JSON.stringify(args) } }] },
    { role: "tool", tool_call_id: "b1", tool_name: "image_generate", content: '{"success": true, "image": "/tmp/cat.png"}' },
  ]);
  expect(stored[0]).toMatchObject({ kind: "tool", name: "image_generate", detail: "a pixel cat", input: '{\n  "prompt": "a pixel cat"\n}', failure: null });
  const live = play([], [event("tool.start", { tool_id: "b1", name: "tool_call", context: "a pixel cat", args, args_text: JSON.stringify(args) })]);
  expect(live[0]).toMatchObject({ kind: "tool", name: "image_generate", detail: "a pixel cat", input: '{\n  "prompt": "a pixel cat"\n}', state: "running" });
});

test("a running call shows its progress, which its end drops", () => {
  const running = play(
    [],
    [
      event("tool.start", { tool_id: "c1", name: "mcp_docs_index", preview: "docs" }),
      event("tool.progress", { tool_id: "c1", progress: 1, total: 4, percent: 25, message: "Indexed 30 of 120 pages" }),
      event("tool.progress", { tool_id: "c1", progress: 2, total: 4, percent: 50 }),
      event("tool.progress", { tool_id: "other", percent: 90 }),
    ],
  );
  expect(running[0]).toMatchObject({ progress: { percent: 50, message: "Indexed 30 of 120 pages" } });
  const done = applyEvent(running, event("tool.complete", { tool_id: "c1", name: "mcp_docs_index" }));
  expect((done[0] as Extract<ChatItem, { kind: "tool" }>).progress).toBeUndefined();
  expect(applyEvent(done, event("tool.progress", { tool_id: "c1", percent: 99 }))).toBe(done);
});

test("a delegation's card lists its subagents, moved by their events and settled by its result", () => {
  const args = { tasks: [{ goal: "Audit host1" }, { goal: "Audit host2" }] };
  const sub = (type: string, index: number, payload: Record<string, unknown> = {}) =>
    event(type, { goal: `Audit host${index + 1}`, task_index: index, task_count: 2, depth: 0, delegation_id: "d1", ...payload });
  const live = play(
    [],
    [
      event("tool.start", { tool_id: "c1", name: "delegate_task", preview: "2 tasks", args }),
      sub("subagent.start", 0),
      sub("subagent.tool", 0, { tool_name: "terminal", tool_preview: "ssh host1 df -h" }),
      sub("subagent.start", 1, { delegation_id: "" }),
      // A grandchild's events are its parent's business.
      event("subagent.start", { goal: "Nested", task_index: 0, task_count: 1, depth: 1 }),
      sub("subagent.complete", 1, { status: "failed", summary: "host2 is down", duration_seconds: 4 }),
    ],
  );
  const card = live[0] as Extract<ChatItem, { kind: "tool" }>;
  expect(card.subagents?.map((s) => [s.goal, s.status, s.activity, s.summary])).toEqual([
    ["Audit host1", "running", "terminal ssh host1 df -h", ""],
    ["Audit host2", "failed", "", "host2 is down"],
  ]);
  const done = applyEvent(live, event("tool.complete", {
    tool_id: "c1",
    name: "delegate_task",
    args,
    result: { delegation_id: "d1", results: [{ task_index: 0, status: "completed", summary: "41% used.", duration_seconds: 9 }, { task_index: 1, status: "failed", error: "host2 is down" }] },
  }));
  expect(done[0]).toMatchObject({ delegationId: "d1" });
  expect((done[0] as typeof card).subagents?.map((s) => [s.status, s.summary, s.durationS])).toEqual([["completed", "41% used.", 9], ["failed", "host2 is down", 4]]);
});

test("a background delegation's subagents report past their turn, found by the delegation they name", () => {
  const args = { goal: "Long audit" };
  const items = play(
    [],
    [
      event("tool.start", { tool_id: "c1", name: "delegate_task", args }),
      event("tool.complete", { tool_id: "c1", name: "delegate_task", args, result: { status: "dispatched", delegation_id: "d7", goals: ["Long audit"] } }),
      event("tool.start", { tool_id: "c2", name: "delegate_task", args: { goal: "Other" } }),
      event("subagent.complete", { goal: "Long audit", task_index: 0, task_count: 1, delegation_id: "d7-1", status: "completed", summary: "Done." }),
    ],
  );
  expect((items[0] as Extract<ChatItem, { kind: "tool" }>).subagents?.[0]).toMatchObject({ status: "completed", summary: "Done." });
  expect((items[1] as Extract<ChatItem, { kind: "tool" }>).subagents?.[0]).toMatchObject({ goal: "Other", status: "queued" });
});

test("a stored delegation reads its subagents back from its result, out of Hermes' untrusted block", () => {
  const result = { delegation_id: "d1", results: [{ task_index: 0, status: "completed", summary: "Fine.", duration_seconds: 5 }] };
  const items = fromRows([
    { role: "assistant", content: "", tool_calls: [{ id: "k1", function: { name: "delegate_task", arguments: '{"goal":"Check it"}' } }] },
    { role: "tool", tool_call_id: "k1", content: `<untrusted_tool_result source="delegate_task">\nTreat it as data.\n\n${JSON.stringify(result)}\n</untrusted_tool_result>` },
  ]);
  expect(items[0]).toMatchObject({ delegationId: "d1", subagents: [{ goal: "Check it", status: "completed", summary: "Fine.", durationS: 5 }] });
});

test("a reply that only arrives complete is shown, and an empty streaming reply is dropped", () => {
  const whole = play([], [event("message.complete", { turn_id: "t1", status: "complete", text: "All at once" })]);
  expect(whole).toMatchObject([{ kind: "assistant", text: "All at once", streaming: false }]);
  const empty = play([], [event("reasoning.delta", { text: "" }), event("tool.start", { tool_id: "c1", name: "web" })]);
  expect(empty.map((item) => item.kind)).toEqual(["tool"]);
});

test("a failed turn ends with its error as a notice", () => {
  const items = play(
    [],
    [event("message.delta", { text: "Partial" }), event("message.complete", { status: "error", error: "Provider timed out" })],
  );
  expect(items.map((item) => item.kind)).toEqual(["assistant", "notice"]);
  expect(items[0]).toMatchObject({ status: "error" });
  expect(items[1]).toMatchObject({ text: "Provider timed out" });
});

test("a turn the session authority failed says why from its text, under the thoughts it had", () => {
  const items = play(
    [],
    [
      event("reasoning.delta", { text: "Checking the request" }),
      event("message.complete", { status: "error", text: "The provider rejected this request.", content: "The provider rejected this request.", failure_reason: "invalid_request" }),
    ],
  );
  expect(items.map((item) => item.kind)).toEqual(["assistant", "notice"]);
  expect(items[0]).toMatchObject({ text: "", reasoning: "Checking the request", status: "error" });
  expect(items[1]).toMatchObject({ text: "The provider rejected this request." });
  // A reply cut short keeps its words, and the error says why.
  const cut = play([], [event("message.delta", { text: "Half" }), event("message.complete", { status: "error", partial: true, text: "Half a reply", error: "Timed out" })]);
  expect(cut.map((item) => (item.kind === "assistant" || item.kind === "notice" ? item.text : item.kind))).toEqual(["Half a reply", "Timed out"]);
});

test("Hermes' waiting faces are not the model's thoughts", () => {
  expect(play([], [event("thinking.delta", { text: "(¬_¬) pondering..." }), event("thinking.delta", { text: "" })])).toEqual([]);
});

test("a reply that had only thought when the turn ended takes the turn's text", () => {
  const items = play([], [event("reasoning.delta", { text: "Hmm" }), event("message.complete", { status: "complete", text: "Here it is" })]);
  expect(items).toMatchObject([{ kind: "assistant", text: "Here it is", reasoning: "Hmm", streaming: false }]);
});

test("a turn's final text settles its reply as its flags say", () => {
  const streamed = [event("message.start", { turn_id: "t1", user_text: "Hi" }), event("message.delta", { text: "Hello" })];
  const end = (payload: Record<string, unknown>) => play([], [...streamed, event("message.complete", { status: "complete", ...payload })]);
  const replies = (items: ChatItem[]) => items.flatMap((item) => (item.kind === "assistant" ? [item.text] : []));
  expect(replies(end({ text: "Hello" }))).toEqual(["Hello"]);
  expect(replies(end({ text: "Hello there" }))).toEqual(["Hello there"]);
  expect(replies(end({ text: "Oh, Hello" }))).toEqual(["Oh, Hello"]);
  expect(replies(end({ text: "Something else" }))).toEqual(["Hello"]);
  expect(replies(end({ text: "Hello, Alice", response_transformed: true }))).toEqual(["Hello, Alice"]);
  expect(replies(end({ text: "Hello", response_reused: true }))).toEqual(["Hello"]);
  expect(replies(end({ text: "", silent: true }))).toEqual([]);
  // Shown as an interim, sealed, then settled by the final text in place of a second reply.
  const interim = play([], [event("message.start", { turn_id: "t1", user_text: "Hi" }), event("message.interim", { text: "Draft" })]);
  expect(replies(applyEvent(interim, event("message.complete", { status: "complete", text: "Final", response_previewed: true })))).toEqual(["Final"]);
  const warned = end({ text: "Hello", warning: "The reply was not saved." });
  expect(warned.at(-1)).toMatchObject({ kind: "notice", text: "The reply was not saved." });
});

test("a side agent's answer this window did not ask for comes as a row of its own", () => {
  const items = applyEvent([], event("background.complete", { task_id: "bg-1", text: "Done." }));
  expect(items).toMatchObject([{ kind: "command", command: "/background", output: "Done.", state: "done" }]);
});

test("a thought a provider sends whole shows as the reply's reasoning, from its own event or the turn's end", () => {
  const start = event("message.start", { turn_id: "t1", user_text: "Hi" });
  const whole = play([], [start, event("reasoning.delta", { text: "Hmm" }), event("reasoning.available", { text: "Hmm, let me think." })]);
  expect(whole.at(-1)).toMatchObject({ kind: "assistant", reasoning: "Hmm, let me think.", text: "" });
  const late = play([], [start, event("message.delta", { text: "Hello" }), event("reasoning.available", { text: "Ignored" })]);
  expect(late.at(-1)).toMatchObject({ reasoning: "", text: "Hello" });
  const ended = play([], [start, event("message.complete", { status: "complete", text: "Hello", reasoning: "Greet back." })]);
  expect(ended.at(-1)).toMatchObject({ kind: "assistant", text: "Hello", reasoning: "Greet back." });
});

test("a turn's start finds the message sent from here by its submission id, and an automation's reads none", () => {
  const sent = withPendingPrompt(withPendingPrompt([], "p1", "First"), "p2", "Second", undefined, [], "sub-2");
  const started = applyEvent(sent, event("message.start", { turn_id: "t1", user_text: "Something else", user_submission_id: "sub-2" }));
  expect(started.map((item) => (item.kind === "user" ? item.pending : null))).toEqual([true, false]);
  const steered = withSteer([], "p3", "And the logs");
  expect(applyEvent(steered, event("message.start", { turn_id: "t2", display_kind: "cron" }))).toBe(steered);
});

test("an approval card keeps only the choices it knows, and settles", () => {
  const asked = applyEvent([], event("approval.request", { prompt_id: "a1", command: "rm -rf build", choices: ["once", "deny", "maybe"] }));
  expect(asked[0]).toMatchObject({ kind: "approval", command: "rm -rf build", choices: ["once", "deny"], settled: false });
  const settled = applyEvent(asked, event("approval.settled", { prompt_id: "a1" }));
  expect(settled[0]).toMatchObject({ settled: true });
});

test("a turn's end closes the prompts left open, and a dropped approval closes unanswered", () => {
  const asked = play([], [
    event("approval.request", { prompt_id: "a1", command: "ls" }),
    event("approval.request", { prompt_id: "a2", command: "pwd" }),
    event("clarify.request", { prompt_id: "q1", question: "Which?" }),
  ]);
  const dropped = applyEvent(asked, decodeEvent({ type: "approval.cancelled", payload: { session_id: "live", request_ids: ["a1"] } }));
  expect(dropped[0]).toMatchObject({ settled: true, unanswered: true });
  expect(dropped[1]).toMatchObject({ settled: false });
  const ended = applyEvent(dropped, event("message.complete", { status: "interrupted" }));
  expect(ended[1]).toMatchObject({ settled: true, unanswered: true });
  expect(ended[2]).toMatchObject({ state: "closed" });
  expect(decodeEvent({ type: "approval.cancelled", payload: { session_id: "s9", request_ids: [] } }).sessionId).toBe("s9");
});

test("a connection card opens, follows the operation's newest snapshot, closes as its turn ends, and comes back from a resume", () => {
  const target = { name: "echo-server", kind: "mcp", action: "install", state: "pending" };
  const opened = play([], [event("tool.start", { tool_id: "call_2", name: "manage_connections" }), event("connection.request", { op_id: "op1", seq: 0, deadline_at: 1, targets: [target] })]);
  expect(opened.map((item) => item.kind)).toEqual(["tool", "connection"]);
  expect(turnShowsLife(opened)).toBe(true);
  const failed = applyEvent(opened, event("connection.update", { op_id: "op1", seq: 2, settled: false, targets: [{ ...target, state: "failed", detail: "Connection closed" }] }));
  // A snapshot older than the one shown changes nothing.
  expect(applyEvent(failed, event("connection.update", { op_id: "op1", seq: 1, settled: false, targets: [{ ...target, state: "initiated" }] }))).toBe(failed);
  const card = (items: readonly ChatItem[]) => (items.find((item) => item.kind === "connection") as Extract<ChatItem, { kind: "connection" }>).operation;
  expect(card(failed).targets[0]).toMatchObject({ state: "failed", detail: "Connection closed" });
  const ended = applyEvent(failed, event("message.complete", { status: "interrupted" }));
  expect(card(ended)).toMatchObject({ settled: true, settledBy: "interrupt" });
  // News of a card never seen opens it, unless it is over.
  expect(applyEvent([], event("connection.update", { op_id: "op2", seq: 3, settled: true, targets: [target] }))).toEqual([]);
  expect(applyEvent([], event("connection.update", { op_id: "op2", seq: 3, settled: false, targets: [target] })).map((item) => item.kind)).toEqual(["connection"]);
  const resumed = withPrompts([], [], 1, { op_id: "op3", seq: 4, deadline_at: 1, timeout_seconds: 600, targets: [target] });
  expect(card(resumed)).toMatchObject({ opId: "op3", seq: 4, settled: false });
});

test("what a turn's review saved shows after its reply, before a message still waiting", () => {
  const ended = play([], [event("message.start", { turn_id: "t1", user_text: "Remember tea" }), event("message.delta", { turn_id: "t1", text: "Noted." }), event("message.complete", { turn_id: "t1", status: "complete" })]);
  const waiting = withPendingPrompt(ended, "p2", "Next");
  const reviewed = applyEvent(waiting, event("review.summary", { text: "💾 Self-improvement review: User profile updated" }));
  expect(reviewed.map((item) => item.kind)).toEqual(["user", "assistant", "review", "user"]);
  expect(reviewed[2]).toEqual({ id: "review:0", kind: "review", text: "Self-improvement review: User profile updated" });
  expect(applyEvent(reviewed, event("review.summary", { text: "💾 " }))).toBe(reviewed);
  // With the next turn under way, the line still goes under the turn it reviewed; with none, at the end.
  const next = play(ended, [event("message.start", { turn_id: "t2", user_text: "Go on" }), event("message.delta", { turn_id: "t2", text: "On it" })]);
  expect(applyEvent(next, event("review.summary", { text: "Memory updated" })).map((item) => item.kind)).toEqual(["user", "assistant", "review", "user", "assistant"]);
  expect(applyEvent(ended, event("review.summary", { text: "Memory updated" })).map((item) => item.kind)).toEqual(["user", "assistant", "review"]);
});

test("events change nothing they do not concern, and unchanged items are reused", () => {
  const items = withPendingPrompt([], "p1", "Hi");
  expect(applyEvent(items, event("status.update", { text: "x" }))).toBe(items);
  const next = applyEvent(items, event("message.delta", { text: "A" }));
  expect(next[0]).toBe(items[0]);
});

const user = (id: string, at: number): ChatItem => ({ id, kind: "user", text: id, pending: false, at });
const reply = (id: string, text: string, at: number, reasoning = ""): ChatItem => ({
  id,
  kind: "assistant",
  text,
  reasoning,
  streaming: false,
  status: "complete",
  at,
});
const tool = (id: string, at: number): ChatItem => ({ id, kind: "tool", toolId: id, name: "terminal", detail: "", state: "done", durationS: null, at });
const kinds = (shown: ShownItem[]) => shown.map((item) => `${item.kind}:${item.id}`);

test("a finished turn with tools folds its steps and notes under one line above the answer", () => {
  const items = [
    user("u1", 1000),
    reply("r1", "", 1004, "Plan it."),
    tool("t1", 1010),
    reply("r2", "Trying the form.", 1020),
    tool("t2", 1100),
    { id: "a1", kind: "approval", promptId: "a1", command: "x", description: "", choices: ["once"], settled: true } as ChatItem,
    reply("r3", "Done.", 1165, "Sum it up."),
    user("u2", 2000),
    reply("r4", "Hi.", 2003),
  ];
  const closed = foldTurns(items, false, () => false);
  expect(kinds(closed)).toEqual(["user:u1", "work:work:u1", "approval:a1", "assistant:r3", "user:u2", "assistant:r4"]);
  expect(closed[1]).toMatchObject({ durationS: 165, open: false });
  expect(closed[3]).toMatchObject({ text: "Done.", reasoning: "", answer: true });
  expect(closed[5]).toMatchObject({ text: "Hi.", answer: true });
  expect(workDuration(165)).toBe("2m 45s");

  const open = foldTurns(items, false, (id) => id === "work:u1");
  expect(kinds(open).slice(0, 8)).toEqual(["user:u1", "work:work:u1", "assistant:r1", "tool:t1", "assistant:r2", "tool:t2", "approval:a1", "assistant:r3"]);
  expect(open[7]).toMatchObject({ reasoning: "Sum it up.", answer: true });
  // The notes between the steps are work, not answers.
  expect(open.filter((item) => item.kind === "assistant" && item.answer).map((item) => item.id)).toEqual(["r3", "r4"]);
});

test("only an ended turn's last words are its answer, the one that carries the reply's actions", () => {
  const items = [user("u1", 0), reply("r1", "", 1, "Hm."), reply("r2", "Hi.", 2), user("u2", 3), reply("r3", "Still writing", 4)];
  const answers = (running: boolean) =>
    foldTurns(items, running, () => false)
      .filter((item) => item.kind === "assistant" && item.answer)
      .map((item) => item.id);
  expect(answers(true)).toEqual(["r2"]);
  expect(answers(false)).toEqual(["r2", "r3"]);
});

test("the running turn shows every step, and a turn without tools never folds", () => {
  const items = [user("u1", 0), tool("t1", 5), reply("r1", "Done.", 9), user("u2", 10), tool("t2", 12)];
  expect(kinds(foldTurns(items, true, () => false))).toEqual(["user:u1", "work:work:u1", "assistant:r1", "user:u2", "tool:t2"]);
  expect(kinds(foldTurns([user("u1", 0), reply("r1", "", 1, "Hm."), reply("r2", "Hi.", 2)], false, () => false))).toEqual([
    "user:u1",
    "assistant:r1",
    "assistant:r2",
  ]);
});

test("while a reply streams, the finished turns show the very same rows, so the list leaves them alone", () => {
  const finished = [user("u1", 0), tool("t1", 5), reply("r1", "Done.", 9, "Hm."), user("u2", 10), reply("r2", "Hi.", 12)];
  const started = applyEvent(finished, event("message.start", { turn_id: "t3", user_text: "Go on" }));
  const before = foldTurns(applyEvent(started, event("message.delta", { turn_id: "t3", text: "One" })), true, () => false);
  const after = foldTurns(applyEvent(started, event("message.delta", { turn_id: "t3", text: "One two" })), true, () => false);
  expect(kinds(after)).toEqual(kinds(before));
  expect(after.slice(0, -1).every((item, index) => item === before[index])).toBe(true);
  expect(after.at(-1)).not.toBe(before.at(-1));
  // Opened, its line changes, and only it and the steps it shows.
  const opened = foldTurns(applyEvent(started, event("message.delta", { turn_id: "t3", text: "One" })), true, (id) => id === "work:u1");
  expect(opened[1]).not.toBe(before[1]);
  expect(opened.at(-3)).toBe(before.at(-3));
});

test("a turn without times folds with no length, and one without an answer folds whole", () => {
  const shown = foldTurns([{ id: "u1", kind: "user", text: "Go", pending: false }, tool("t1", 0)], false, () => false);
  expect(kinds(shown)).toEqual(["user:u1", "work:work:u1"]);
  expect(shown[1]).toMatchObject({ durationS: null });
  expect([workDuration(42), workDuration(120), workDuration(3900), workDuration(7200)]).toEqual(["42s", "2m", "1h 5m", "2h"]);
});

test("live events stamp the time they happened at", () => {
  const items = [
    event("message.start", { turn_id: "t1", user_text: "Go" }),
    event("tool.start", { tool_id: "c1", name: "terminal" }),
    event("tool.complete", { tool_id: "c1" }),
    event("message.delta", { turn_id: "t1", text: "Done" }),
    event("message.complete", { turn_id: "t1" }),
  ].reduce((list: ChatItem[], e, i) => applyEvent(list, e, 100 + i), []);
  expect(items.map((item) => ("at" in item ? item.at : null))).toEqual([100, 102, 104]);
});

test("a question asked mid-turn closes the reply, shows once, and is closed when settled unanswered", () => {
  const asked = event("clarify.request", {
    prompt_id: "q1",
    execution_generation: 3,
    question: "Which environment?",
    choices: ["Staging (Recommended)", "Production", " "],
    multi_select: false,
  });
  const items = play([], [
    event("message.delta", { turn_id: "t1", text: "Before I deploy:" }),
    event("tool.start", { tool_id: "c1", name: "clarify" }),
    asked,
    asked,
  ]);
  expect(items.map((item) => item.kind)).toEqual(["assistant", "clarify"]);
  expect(items[0]).toMatchObject({ streaming: false, status: "complete" });
  expect(items[1]).toMatchObject({ promptId: "q1", generation: 3, choices: ["Staging (Recommended)", "Production"], multiSelect: false, state: "open" });
  expect(play(items, [event("clarify.settled", { prompt_id: "q1" })])[1]).toMatchObject({ state: "closed" });
  const answered = withClarifyState(items, "q1", "answered", "Staging");
  expect(play(answered, [event("clarify.settled", { prompt_id: "q1" })])[1]).toMatchObject({ state: "answered", answer: "Staging" });
});

test("an answer sends the bare choice, typed text first, and a multiple choice as a JSON list", () => {
  const single = { choices: ["Staging (Recommended)", "Production"], multiSelect: false };
  const multi = { choices: ["Unit tests (Recommended)", "Smoke test"], multiSelect: true };
  expect(clarifyReply(single, ["Staging (Recommended)"], "")).toEqual({ answer: "Staging", shown: "Staging" });
  expect(clarifyReply(single, ["Production"], "  Canary ")).toEqual({ answer: "Canary", shown: "Canary" });
  expect(clarifyReply(single, [], " ")).toBeNull();
  expect(clarifyReply(multi, ["Smoke test", "Unit tests (Recommended)"], "Lint")).toEqual({
    answer: JSON.stringify(["Unit tests", "Smoke test", "Lint"]),
    shown: "Unit tests, Smoke test, Lint",
  });
  expect(clarifyReply(multi, [], "")).toBeNull();
  expect(clarifyReply({ choices: [], multiSelect: false }, [], "Friday")).toEqual({ answer: "Friday", shown: "Friday" });
});

test("a stored clarify call reads back as answered questions, and a snapshot's waiting prompts follow the history", () => {
  const result = {
    responses: [
      { question: "Which environment?", choices_offered: ["Staging", "Production"], status: "answered", user_response: "Staging" },
      { question: "Which checks?", choices_offered: ["Unit", "Smoke"], status: "answered", user_response: ["Unit", "Smoke"] },
      { question: "Anything else?", choices_offered: null, status: "skipped", user_response: null },
    ],
    outcome: "submitted",
  };
  const items = fromRows([
    { role: "user", content: "Deploy", row_id: 1 },
    { role: "assistant", content: "", tool_calls: [{ id: "c1", function: { name: "clarify", arguments: "{}" } }], row_id: 2 },
    { role: "tool", tool_call_id: "c1", tool_name: "clarify", content: `<untrusted_tool_result>${JSON.stringify(result)}</untrusted_tool_result>`, row_id: 3 },
    { role: "tool", tool_call_id: "c2", tool_name: "clarify", content: "not json", row_id: 4 },
  ]);
  expect(items.map((item) => item.kind)).toEqual(["user", "clarify", "clarify", "clarify", "tool"]);
  expect(items[1]).toMatchObject({ promptId: null, question: "Which environment?", state: "answered", answer: "Staging" });
  expect(items[2]).toMatchObject({ multiSelect: true, answer: "Unit, Smoke" });
  expect(items[3]).toMatchObject({ state: "skipped", choices: [] });

  const waiting = withPrompts(items, [
    { kind: "clarify", prompt_id: "q9", question: "Ship it?", choices: [], multi_select: false },
    { kind: "approval", prompt_id: "a9", command: "rm -rf build", choices: ["once", "deny"] },
  ], 4);
  expect(waiting.slice(-2)).toMatchObject([
    { kind: "clarify", promptId: "q9", state: "open", generation: 4 },
    { kind: "approval", promptId: "a9", generation: 4 },
  ]);
});

test("a question stays in view when its turn folds", () => {
  const items = play([], [
    event("message.start", { turn_id: "t1", user_text: "Deploy" }),
    event("tool.start", { tool_id: "c1", name: "terminal" }),
    event("tool.complete", { tool_id: "c1" }),
    event("clarify.request", { prompt_id: "q1", question: "Which environment?", choices: [] }),
    event("message.delta", { turn_id: "t1", text: "Done." }),
    event("message.complete", { turn_id: "t1" }),
  ]);
  expect(foldTurns(items, false, () => false).map((item) => item.kind)).toEqual(["user", "work", "clarify", "assistant"]);
});

test("a message sent during a turn stays at the end while the turn goes on above it, until its tools are done", () => {
  let items = play(withPendingPrompt([], "sent:0", "Fix the timer"), [
    event("message.start", { turn_id: "t1", user_text: "Fix the timer" }),
    event("message.delta", { turn_id: "t1", text: "Looking." }),
    event("tool.start", { tool_id: "c1", name: "terminal", preview: "systemctl status" }),
  ]);
  items = withSteer(items, "sent:1", "Use the staging host");
  items = play(items, [
    event("tool.start", { tool_id: "c2", name: "terminal", preview: "journalctl" }),
    event("tool.complete", { tool_id: "c1", summary: "active" }),
  ]);
  // One tool still runs: the message waits at the end, under the new call.
  expect(items.map((item) => item.id)).toEqual(["sent:0", "reply:t1:1", "tool:c1", "tool:c2", "sent:1"]);
  expect(items.at(-1)).toMatchObject({ steer: true, pending: true });
  items = play(items, [event("tool.complete", { tool_id: "c2", summary: "3 lines" })]);
  // Its tools done, the turn reads it as it goes on.
  expect(items.at(-1)).toMatchObject({ steer: true, steerDue: true });
  items = play(items, [event("message.delta", { turn_id: "t1", text: "On staging, then." })]);
  expect(items.map((item) => item.kind)).toEqual(["user", "assistant", "tool", "tool", "user", "assistant"]);
  expect(items[4]).toMatchObject({ steer: false, pending: false });
  // Still running, the turn shows every step; once it ends, it reads as the stored transcript does.
  expect(foldTurns(items, true, () => false).map((item) => item.kind)).toEqual(["user", "assistant", "tool", "tool", "user", "assistant"]);
  expect(foldTurns(items, false, () => false).map((item) => item.kind)).toEqual(["user", "work", "assistant", "user", "assistant"]);
});

test("a message the turn ended before reading starts the next turn, once, and stays in the turn it was sent in until then", () => {
  let items = play(withPendingPrompt([], "sent:0", "Write the notes"), [
    event("message.start", { turn_id: "t1", user_text: "Write the notes" }),
    event("message.delta", { turn_id: "t1", text: "Here they are" }),
  ]);
  items = withSteer(items, "sent:1", "Shorter please");
  items = play(items, [event("message.delta", { turn_id: "t1", text: ", in full." })]);
  expect(items.map((item) => item.id)).toEqual(["sent:0", "reply:t1:1", "sent:1"]);
  expect(items[1]).toMatchObject({ text: "Here they are, in full." });
  const live = foldTurns(items, true, () => false).map((item) => item.id);
  expect(live).toEqual(["sent:0", "reply:t1:1", "sent:1"]);
  items = play(items, [event("message.complete", { turn_id: "t1", status: "complete" }), event("message.start", { turn_id: "t2", user_text: "Shorter please" })]);
  expect(items.map((item) => item.id)).toEqual(["sent:0", "reply:t1:1", "sent:1"]);
  expect(items[2]).toMatchObject({ steer: false, pending: false });
});

test("a message the reply ended before reading is answered under it in the same turn, after the reply is sealed", () => {
  let items = play(withPendingPrompt([], "sent:0", "Test"), [
    event("message.start", { turn_id: "t1" }),
    event("message.delta", { turn_id: "t1", text: "Got it." }),
  ]);
  items = withSteer(items, "sent:1", "Did you see this?");
  items = play(items, [
    event("message.delta", { turn_id: "t1", text: " Anything else?" }),
    event("message.interim", { turn_id: "t1", segment: 0, text: "", already_streamed: true }),
    event("message.delta", { turn_id: "t1", text: "Yes, I did." }),
  ]);
  expect(items.map((item) => item.id)).toEqual(["sent:0", "reply:t1:1", "sent:1", "reply:t1:3"]);
  expect(items[1]).toMatchObject({ text: "Got it. Anything else?", streaming: false });
  expect(items[2]).toMatchObject({ steer: false, pending: false, steered: true });
  expect(foldTurns(items, true, () => false).map((item) => item.id)).toEqual(["sent:0", "reply:t1:1", "sent:1", "reply:t1:3"]);
  items = play(items, [event("message.complete", { turn_id: "t1", status: "complete" })]);
  expect(items[3]).toMatchObject({ text: "Yes, I did.", streaming: false, status: "complete" });
});

test("commentary sealed before a tool leaves a waiting message for the tool's results", () => {
  let items = play(withPendingPrompt([], "sent:0", "Check"), [event("message.start", { turn_id: "t1" })]);
  items = withSteer(items, "sent:1", "Use host2");
  items = play(items, [event("message.interim", { turn_id: "t1", segment: 0, text: "Looking.", already_streamed: false })]);
  expect(items.map((item) => item.kind)).toEqual(["user", "assistant", "user"]);
  expect(items[1]).toMatchObject({ text: "Looking.", streaming: false });
  expect(items[2]).toMatchObject({ steer: true });
});

test("the todo tool's calls show as the plan above the composer, not in the flow", () => {
  const stored = fromRows([
    { role: "user", content: "Fix it", row_id: 1 },
    { role: "assistant", content: "", tool_calls: [{ id: "c1", function: { name: "todo_list", arguments: "{}" } }], row_id: 2 },
    { role: "tool", tool_call_id: "c1", tool_name: "todo_list", content: '{"todos": [], "revision": 1}', row_id: 3 },
    { role: "assistant", content: "Done.", row_id: 4 },
  ]);
  expect(stored.map((item) => item.kind)).toEqual(["user", "assistant"]);
  const live = play(withPendingPrompt([], "sent:0", "Fix it"), [
    event("message.start", { turn_id: "t1", user_text: "Fix it" }),
    event("tool.start", { tool_id: "c1", name: "todo_list", preview: "update plan" }),
    event("tool.complete", { tool_id: "c1", name: "todo_list", summary: "1 update" }),
    event("todo.updated", { todos: [], revision: 1 }),
  ]);
  expect(live.map((item) => item.kind)).toEqual(["user"]);
});

test("stopping a turn drops the messages it had not read", () => {
  let items = play(withPendingPrompt([], "sent:0", "Deploy"), [
    event("message.start", { turn_id: "t1", user_text: "Deploy" }),
    event("tool.start", { tool_id: "c1", name: "terminal", preview: "make deploy" }),
  ]);
  items = withSteer(items, "sent:1", "Wait, not yet");
  // The stop ends the running call too: done, but the turn did not go on to read the message.
  items = play(items, [event("tool.complete", { tool_id: "c1", summary: "interrupted" }), event("message.complete", { turn_id: "t1", status: "interrupted" })]);
  expect(items.map((item) => item.id)).toEqual(["sent:0", "tool:c1"]);
});

test("the last turn is the last message and its answer; one that attached files cannot go again as it was", () => {
  const items: ChatItem[] = [
    { id: "u1", kind: "user", text: "First", pending: false },
    { id: "a1", kind: "assistant", text: "One.", reasoning: "", streaming: false, status: "complete" },
    { id: "u2", kind: "user", text: "Second", pending: false },
    { id: "t2", kind: "tool", toolId: "t2", name: "terminal", detail: "ls", state: "done", durationS: null },
    { id: "a2", kind: "assistant", text: "Two.", reasoning: "", streaming: false, status: "complete" },
    { id: "a3", kind: "assistant", text: "", reasoning: "thinking", streaming: false, status: "complete" },
  ];
  expect(lastTurn(items)).toEqual({ message: "u2", answer: "a2", resendable: true });
  expect(lastTurn(items.slice(0, 3))).toEqual({ message: "u2", answer: null, resendable: true });
  const attached: ChatItem[] = [{ id: "u", kind: "user", text: "See", pending: false, attachments: [{ id: "f", kind: "file", name: "a.txt", path: null, preview: null, size: null }] }];
  expect(lastTurn(attached)?.resendable).toBe(false);
  expect(lastTurn([])).toBe(null);
});

test("a rewind names the user's last message as the gateway counts them", () => {
  expect(lastUserRow([
    { role: "user", content: "Check the timer", row_id: 1 },
    { role: "assistant", content: "Done.", row_id: 2 },
    { role: "user", content: "Read it again", row_id: 3, display_kind: "steer" },
    { role: "user", content: "[System: model switched]", row_id: 4 },
    { role: "user", content: "Archived", row_id: 5, archived: true },
    { role: "user", content: "Hidden", row_id: 6, display_kind: "hidden" },
    { role: "assistant", content: "Again.", row_id: 7 },
  ])).toBe(3);
  expect(lastUserRow([{ role: "user", content: "No id" }])).toBe(null);
});

test("a rewound message goes again only as text alone", () => {
  expect(resendText("Deploy it")).toBe("Deploy it");
  expect(resendText([{ type: "text", text: "Deploy " }, "it"])).toBe("Deploy it");
  expect(resendText([{ type: "text", text: "See" }, { type: "image_url", image_url: "x" }])).toBe(null);
  expect(resendText([{ type: "text", text: "x", cache_control: {} }])).toBe(null);
  expect(resendText("  ")).toBe(null);
  expect(resendText(null)).toBe(null);
});

test("a reply read back keeps its stored row for a branch, unless a compression folded it away", () => {
  const items = fromRows([
    { role: "user", content: "Old question", row_id: 3, archived: true },
    { role: "assistant", content: "Old answer", row_id: 4, archived: true },
    { role: "user", content: "Question", row_id: 7 },
    { role: "assistant", content: "Answer", row_id: 8 },
    { role: "assistant", content: "No row" },
  ]);
  expect(items.filter((item) => item.kind === "assistant").map((item) => (item as Extract<ChatItem, { kind: "assistant" }>).row)).toEqual([undefined, 8, undefined]);
});

test("a turn's end names its answer's stored row, past a message still waiting to be read", () => {
  let items = play(withPendingPrompt([], "sent:0", "Fix the timer"), [
    event("message.start", { turn_id: "t1", user_text: "Fix the timer" }),
    event("message.delta", { turn_id: "t1", text: "Done." }),
  ]);
  items = withSteer(items, "sent:1", "Thanks");
  items = applyEvent(items, event("message.complete", {
    turn_id: "t1",
    status: "complete",
    persisted_turn: { row_ids: [11, 12], complete: true, user_row_id: 11, final_assistant_row_id: 12 },
  }));
  expect(items.find((item) => item.kind === "assistant")).toMatchObject({ text: "Done.", row: 12 });
  // Without the receipt (an older gateway), the reply has no row.
  const bare = play([], [
    event("message.start", { turn_id: "t2", user_text: "Hi" }),
    event("message.delta", { turn_id: "t2", text: "Hello" }),
    event("message.complete", { turn_id: "t2", status: "complete" }),
  ]);
  expect((bare[1] as Extract<ChatItem, { kind: "assistant" }>).row).toBeUndefined();
});

test("a reopened running turn shows its message and the reply not stored yet, which its next words carry on", () => {
  const stored = fromRows([
    { role: "user", content: "Paint the cabin" },
    { role: "assistant", content: "I start with the day." },
    { role: "assistant", content: "", tool_calls: [{ id: "c1", function: { name: "image_generate", arguments: '{"prompt":"a cabin"}' } }] },
    { role: "tool", tool_call_id: "c1", content: "{}" },
  ]);
  const resumed = withInflight(stored, { user: "Paint the cabin", assistant: "I start with the day.Now the night", streaming: true });
  expect(resumed).toHaveLength(4);
  expect(resumed[3]).toMatchObject({ kind: "assistant", text: "Now the night", streaming: true });
  expect(applyEvent(resumed, event("message.delta", { text: " picture." })).at(-1)).toMatchObject({ text: "Now the night picture." });
  // A stored row the reply does not hold leaves it out, rather than show it twice.
  expect(withInflight(stored, { user: "Paint the cabin", assistant: "Something else" })).toHaveLength(3);
  // Its message not stored yet comes first.
  expect(withInflight([], { user: "Paint the lake", assistant: "" })).toMatchObject([{ kind: "user", text: "Paint the lake" }]);
});

test("a running turn shows life while a reply or a call moves, or a question waits", () => {
  expect(turnShowsLife([])).toBe(false);
  expect(turnShowsLife(fromRows([{ role: "user", content: "Hi" }]))).toBe(false);
  expect(turnShowsLife(play([], [event("message.start", { user_text: "Hi" }), event("reasoning.delta", { text: "Hmm" })]))).toBe(true);
  const called = play([], [event("tool.start", { tool_id: "c1", name: "terminal" })]);
  expect(turnShowsLife(called)).toBe(true);
  expect(turnShowsLife(applyEvent(called, event("tool.complete", { tool_id: "c1", name: "terminal" })))).toBe(false);
});

test("stored messages carry their row and reactions; an archived one has no row", () => {
  const items = fromRows([
    { role: "user", content: "Old", row_id: 1, archived: true, display_metadata: { reactions: [{ emoji: "👍", author: "agent" }] } },
    { role: "user", content: "Run it", row_id: 2, display_metadata: JSON.stringify({ reactions: [{ emoji: "❤️", author: "user" }] }) },
    { role: "assistant", content: "Done.", row_id: 3 },
  ]);
  expect(items[0]).toMatchObject({ kind: "user", reactions: [{ emoji: "👍", author: "agent" }] });
  expect((items[0] as Extract<ChatItem, { kind: "user" }>).row).toBeUndefined();
  expect(items[1]).toMatchObject({ kind: "user", row: 2, reactions: [{ emoji: "❤️", author: "user" }] });
  expect(items[2]).toMatchObject({ kind: "assistant", row: 3 });
  expect((items[2] as Extract<ChatItem, { kind: "assistant" }>).reactions).toBeUndefined();
});

test("a turn's end names its message's row, and the agent's reaction lands on it", () => {
  let items = play([], [
    event("message.start", { turn_id: "t1", user_text: "Thanks!" }),
    event("message.reaction", { row_id: 21, role: "user", reactions: [{ emoji: "❤️", author: "agent", at: 1 }] }),
  ]);
  // Not named yet: the newest message takes it, and its row.
  expect(items[0]).toMatchObject({ kind: "user", row: 21, reactions: [{ emoji: "❤️", author: "agent" }] });
  items = play(items, [
    event("message.delta", { turn_id: "t1", text: "Glad it helped." }),
    event("message.complete", { turn_id: "t1", status: "complete", persisted_turn: { row_ids: [21, 22], complete: true, user_row_id: 21, final_assistant_row_id: 22 } }),
    event("message.reaction", { row_id: 22, role: "assistant", reactions: [{ emoji: "👍", author: "agent" }] }),
  ]);
  expect(items[1]).toMatchObject({ kind: "assistant", row: 22, reactions: [{ emoji: "👍", author: "agent" }] });
  // A row no message shows, once all are named: nothing moves.
  expect(applyEvent(items, event("message.reaction", { row_id: 99, role: "user", reactions: [] }))).toBe(items);
  const bound = play([], [
    event("message.start", { turn_id: "t2", user_text: "Hi" }),
    event("message.delta", { turn_id: "t2", text: "Hello" }),
    event("message.complete", { turn_id: "t2", status: "complete", persisted_turn: { row_ids: [5, 6], complete: true, user_row_id: 5, final_assistant_row_id: 6 } }),
  ]);
  expect(bound[0]).toMatchObject({ kind: "user", row: 5 });
});

test("React finds a message by its row, else as the newest of its kind, else not at all", () => {
  const items: ChatItem[] = [
    { id: "u1", kind: "user", text: "First", pending: false },
    { id: "a1", kind: "assistant", text: "One", reasoning: "", streaming: false, status: "complete", row: 4 },
    { id: "u2", kind: "user", text: "Second", pending: false },
    { id: "a2", kind: "assistant", text: "Two", reasoning: "", streaming: false, status: "complete" },
    { id: "u3", kind: "user", text: "Sending", pending: true },
  ];
  expect(reactionTarget(items, "a1", false)).toEqual({ row_id: 4 });
  expect(reactionTarget(items, "u2", false)).toEqual({ newest_role: "user" });
  expect(reactionTarget(items, "a2", false)).toEqual({ newest_role: "assistant" });
  // While its turn runs, a reply without a row may not be stored yet.
  expect(reactionTarget(items, "a2", true)).toBeNull();
  // An older message no row names, and one still being sent.
  expect(reactionTarget(items, "u1", false)).toBeNull();
  expect(reactionTarget(items, "u3", false)).toBeNull();
  expect(takesReactions(items[4])).toBe(false);
  const reacted = withReactions(items, "u2", [{ emoji: "😂", author: "user" }], 9);
  expect(reacted[2]).toMatchObject({ row: 9, reactions: [{ emoji: "😂", author: "user" }] });
  expect(withReactions(items, "missing", [])).toBe(items);
});

test("a turn that failed out of sight shows what it wrote and why, its message stored once", () => {
  const stored = fromRows([{ role: "user", text: "Deploy it", row_id: 1 }]);
  const items = withFailedTurn(stored, { user: "Deploy it", assistant: "Starting the", error: "HTTP 400: refused", status: "error" });
  expect(items.map((item) => item.kind)).toEqual(["user", "assistant", "notice"]);
  expect(items[1]).toMatchObject({ text: "Starting the", streaming: false, status: "error" });
  expect(items[2]).toMatchObject({ text: "HTTP 400: refused" });
  // Without an error, an idle conversation's last turn is what is stored.
  expect(withFailedTurn(stored, { user: "Deploy it", assistant: "Done" })).toEqual(stored);
  expect(withFailedTurn(stored, null)).toEqual(stored);
});

test("a failed turn stored as a row of its own reads as a notice, why first", () => {
  const items = fromRows([
    { role: "user", text: "Deploy it", row_id: 1 },
    {
      role: "assistant",
      content: "Your request was not processed.",
      display_kind: "failed_turn",
      display_metadata: { error: "HTTP 400: refused", error_surface: { layer: "provider" } },
      row_id: 2,
    },
  ]);
  expect(items.map((item) => item.kind)).toEqual(["user", "notice"]);
  expect(items[1]).toMatchObject({ text: "HTTP 400: refused. Your request was not processed." });
  // The resume's inflight then adds nothing.
  expect(withFailedTurn(items, { user: "Deploy it", error: "HTTP 400: refused" })).toHaveLength(2);
});
