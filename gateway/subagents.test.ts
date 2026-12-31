import { expect, test } from "nsh/test";
import { type Subagent, subagentLine, subagentsOfCall, subagentsProgress, subagentUpdate, settleSubagents, settledStatus, steerTaken, transcriptLines, withSubagentUpdate } from "./subagents";

const tasks = { tasks: [{ goal: "Audit host1" }, { goal: "Audit host2 " }] };

test("a call's subagents start from its goals, waiting", () => {
  expect(subagentsOfCall(tasks).subagents.map((s) => [s.goal, s.status])).toEqual([["Audit host1", "queued"], ["Audit host2", "queued"]]);
  expect(subagentsOfCall({ goal: "One thing" }).subagents.map((s) => s.goal)).toEqual(["One thing"]);
  expect(subagentsOfCall({}).subagents).toEqual([]);
});

test("a call's result settles each task, by its index", () => {
  const result = JSON.stringify({
    delegation_id: "d1",
    results: [
      { task_index: 1, status: "timeout", summary: null, error: "Timed out after 600s", duration_seconds: 600 },
      { task_index: 0, status: "completed", summary: "All good.", model: "sonnet", duration_seconds: 42.5 },
    ],
  });
  const { subagents, delegationId } = subagentsOfCall(tasks, result);
  expect(delegationId).toBe("d1");
  expect(subagents.map((s) => [s.status, s.summary, s.model, s.durationS])).toEqual([
    ["completed", "All good.", "sonnet", 42.5],
    ["failed", "Timed out after 600s", "", 600],
  ]);
});

test("a background call leaves its tasks at work, and a refused one ran none", () => {
  const dispatched = { status: "dispatched", delegation_id: "d2", goals: ["A", "B"], refused: [{ task_index: 1, error: "No backend" }] };
  expect(subagentsOfCall({}, dispatched).subagents.map((s) => [s.goal, s.status, s.summary])).toEqual([["A", "waiting", ""], ["B", "failed", "No backend"]]);
  expect(subagentsOfCall(tasks, { error: "Delegation is off" }).subagents.map((s) => [s.status, s.summary])).toEqual([
    ["failed", "Delegation is off"],
    ["failed", "Delegation is off"],
  ]);
});

test("a message a subagent ended before reading reads apart from its reply, from the result's field or Hermes' note", () => {
  const note = (steer: string) => `[steer did not land \u2014 the subagent finished before it could be delivered: ${steer}]`;
  const result = JSON.stringify({
    results: [
      { task_index: 0, status: "completed", summary: "All good.", missed_steer: "Check host3 too" },
      // As gateways before the typed field wrote it.
      { task_index: 1, status: "completed", summary: `Done.\n\n${note("Skip the logs")}` },
    ],
  });
  const { subagents } = subagentsOfCall(tasks, result);
  expect(subagents.map((s) => [s.summary, s.missedSteer])).toEqual([
    ["All good.", "Check host3 too"],
    ["Done.", "Skip the logs"],
  ]);
  const ended = withSubagentUpdate(subagents, subagentUpdate("subagent.complete", { task_index: 0, task_count: 2, status: "failed", summary: note("Retry once"), missed_steer: "Retry once" })!);
  expect([ended[0].summary, ended[0].missedSteer]).toEqual(["All good.", "Retry once"]);
});

test("Hermes' status words read as a card's", () => {
  expect(["ok", "completed", "cancelled", "interrupted", "error", "timeout", "waiting_to_resume"].map(settledStatus)).toEqual([
    "completed",
    "completed",
    "interrupted",
    "interrupted",
    "failed",
    "failed",
    "waiting",
  ]);
});

test("a subagent's events move its row: started, at work, done", () => {
  const event = (type: string, payload: Record<string, unknown>) => subagentUpdate(type, { goal: "Audit host2", task_count: 2, task_index: 1, depth: 0, ...payload })!;
  let list: Subagent[] = [];
  list = withSubagentUpdate(list, event("subagent.spawn_requested", { status: "queued", model: "haiku" }));
  expect(list.map((s) => [s.goal, s.status])).toEqual([["", "queued"], ["Audit host2", "queued"]]);
  expect(list[1].id).toBe("");
  list = withSubagentUpdate(list, event("subagent.start", { subagent_id: "sa-7" }));
  expect(list[1].id).toBe("sa-7");
  list = withSubagentUpdate(list, event("subagent.tool", { tool_name: "terminal", tool_preview: "ssh host2\n  df -h", tool_count: 3 }));
  expect(list[1]).toMatchObject({ status: "running", activity: "terminal ssh host2 df -h", toolCount: 3, model: "haiku" });
  list = withSubagentUpdate(list, event("subagent.thinking", { text: "Disk is fine." }));
  expect(list[1]).toMatchObject({ activity: "Disk is fine.", id: "sa-7" });
  list = withSubagentUpdate(list, event("subagent.complete", { status: "completed", summary: "41% used.", duration_seconds: 12 }));
  expect(list[1]).toMatchObject({ status: "completed", summary: "41% used.", durationS: 12, activity: "Disk is fine." });
  // A late tool line does not wake a finished one.
  list = withSubagentUpdate(list, event("subagent.tool", { tool_name: "terminal" }));
  expect(list[1].status).toBe("completed");
});

test("a subagent's own children are not its card's", () => {
  expect(subagentUpdate("subagent.start", { depth: 1 })?.nested).toBe(true);
  expect(subagentUpdate("subagent.start", { parent_id: "sa-1" })?.nested).toBe(true);
  expect(subagentUpdate("subagent.start", { depth: 0 })?.nested).toBe(false);
  expect(subagentUpdate("subagent.progress", {})).toBeNull();
});

test("a result settles what the events said, but a background one leaves them at work", () => {
  const running: Subagent = { index: 0, id: "sa-1", goal: "A", status: "running", activity: "terminal ls", toolCount: 2, summary: "", missedSteer: "", model: "haiku", durationS: null };
  const [done] = settleSubagents([running], subagentsOfCall({ goal: "A" }, { results: [{ task_index: 0, status: "completed", summary: "Done.", duration_seconds: 3 }] }).subagents);
  expect(done).toMatchObject({ id: "sa-1", status: "completed", summary: "Done.", durationS: 3, model: "haiku", activity: "terminal ls" });
  const [still] = settleSubagents([running], subagentsOfCall({ goal: "A" }, { status: "dispatched", goals: ["A"] }).subagents);
  expect(still.status).toBe("running");
});

test("a call's line counts its subagents, and each says what it does", () => {
  const of = (status: Subagent["status"], extra: Partial<Subagent> = {}): Subagent => ({ index: 0, id: "", goal: "", status, activity: "", toolCount: 0, summary: "", missedSteer: "", model: "", durationS: null, ...extra });
  expect(subagentsProgress([of("completed"), of("running"), of("queued")])).toBe("1 of 3 done");
  expect(subagentsProgress([of("completed"), of("failed")])).toBe("2 subagents");
  expect(subagentsProgress([of("running")])).toBe("1 subagent");
  expect(subagentLine(of("queued"))).toBe("Waiting to start");
  expect(subagentLine(of("running", { activity: "web_search rust" }))).toBe("web_search rust");
  expect(subagentLine(of("waiting"))).toBe("Still at work in the background");
  expect(subagentLine(of("completed", { summary: "Found 3." }))).toBe("Found 3.");
  expect(subagentLine(of("interrupted"))).toBe("Stopped");
});

test("a transcript's end is its last event lines, past its header", () => {
  const log = [
    "=== Hermes subagent live transcript ===",
    "delegation: d1   task: 0",
    "goal: Audit host1",
    "=".repeat(40),
    "10:00:01 user     | kickoff: Audit host1",
    "10:00:02 tool     | -> terminal(ssh host1 df -h)",
    "",
    "10:00:03 result   | terminal ok 0.4s: /var 91%",
    "",
  ].join("\n");
  expect(transcriptLines(log, false)).toEqual(["10:00:01 user     | kickoff: Audit host1", "10:00:02 tool     | -> terminal(ssh host1 df -h)", "10:00:03 result   | terminal ok 0.4s: /var 91%"]);
  expect(transcriptLines(log, false, 1)).toEqual(["10:00:03 result   | terminal ok 0.4s: /var 91%"]);
  // A cut read drops its first line, begun before the cut.
  expect(transcriptLines("ost1 df -h)\n10:00:03 result   | ok", true)).toEqual(["10:00:03 result   | ok"]);
  expect(transcriptLines("", false)).toEqual([]);
});

test("a message to a subagent is taken only when queued", () => {
  expect(steerTaken({ status: "queued", subagent_id: "sa-1", text: "hi" })).toBe(true);
  expect(steerTaken({ status: "rejected" })).toBe(false);
  expect(steerTaken(null)).toBe(false);
});
