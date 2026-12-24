import { expect, test } from "nsh/test";
import type { GatewayEvent } from "./protocol";
import { applyEvent, type ChatItem, fromRows, toolPreview, withPendingPrompt } from "./transcript";

const event = (type: string, payload: Record<string, unknown> = {}): GatewayEvent => ({ type, session_id: "live", payload });
const play = (items: ChatItem[], events: GatewayEvent[]) => events.reduce(applyEvent, items);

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
