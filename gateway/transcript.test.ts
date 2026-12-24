import { expect, test } from "nsh/test";
import type { GatewayEvent } from "./protocol";
import { applyEvent, type ChatItem, foldTurns, fromRows, type ShownItem, toolPreview, withPendingPrompt, workDuration } from "./transcript";

const event = (type: string, payload: Record<string, unknown> = {}): GatewayEvent => ({ type, session_id: "live", payload });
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

test("an approval card keeps only the choices it knows, and settles", () => {
  const asked = applyEvent([], event("approval.request", { prompt_id: "a1", command: "rm -rf build", choices: ["once", "deny", "maybe"] }));
  expect(asked[0]).toMatchObject({ kind: "approval", command: "rm -rf build", choices: ["once", "deny"], settled: false });
  const settled = applyEvent(asked, event("approval.settled", { prompt_id: "a1" }));
  expect(settled[0]).toMatchObject({ settled: true });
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
  expect(closed[3]).toMatchObject({ text: "Done.", reasoning: "" });
  expect(workDuration(165)).toBe("2m 45s");

  const open = foldTurns(items, false, (id) => id === "work:u1");
  expect(kinds(open).slice(0, 8)).toEqual(["user:u1", "work:work:u1", "assistant:r1", "tool:t1", "assistant:r2", "tool:t2", "approval:a1", "assistant:r3"]);
  expect(open[7]).toMatchObject({ reasoning: "Sum it up." });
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
