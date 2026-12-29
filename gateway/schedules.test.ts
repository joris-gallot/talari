import { expect, test } from "nsh/test";
import { refusalLine } from "./errors";
import { createBody, draftProblems, momentLabel, refusesWhen, type Schedule, scheduleLine, scheduleOf, schedulesOf, updateBody } from "./schedules";

const at = (y: number, m: number, d: number, h = 0, min = 0) => new Date(y, m - 1, d, h, min).getTime();
const hhmm = (date: Date) => `${date.getHours()}:${String(date.getMinutes()).padStart(2, "0")}`;

const job = (more: Record<string, unknown> = {}) => ({
  id: "brief",
  name: "Morning brief",
  prompt: "Write my morning brief.",
  schedule: { kind: "cron", expr: "0 7 * * *", display: "every day at 7am" },
  schedule_display: "every day at 7am",
  enabled: true,
  state: "scheduled",
  next_run_at: new Date(at(2026, 12, 29, 7)).toISOString(),
  last_run_at: null,
  ...more,
});

test("a job reads as a task: its name, when it runs as given, and its next run", () => {
  expect(scheduleOf(job())).toEqual({
    id: "brief",
    name: "Morning brief",
    prompt: "Write my morning brief.",
    when: "every day at 7am",
    whenText: "every day at 7am",
    state: "scheduled",
    nextRunAt: at(2026, 12, 29, 7),
    lastRunAt: null,
    lastFailure: null,
  });
  expect(scheduleOf({ name: "No id" })).toBe(null);
  expect(scheduleOf(job({ name: "", prompt: "Check the disks\nand more" }))?.name).toBe("Check the disks");
  expect(schedulesOf([job(), "junk", job({ id: "two" })]).map((s) => s.id)).toEqual(["brief", "two"]);
  expect(schedulesOf({ jobs: [job()] }).length).toBe(1);
  expect(schedulesOf(null)).toEqual([]);
});

test("a task's state: running wins, then done, then paused", () => {
  expect(scheduleOf(job({ latest_execution: { id: "x", status: "running" } }))?.state).toBe("running");
  expect(scheduleOf(job({ live_execution: { id: "x", status: "claimed" }, latest_execution: { id: "y", status: "refused" } }))?.state).toBe("running");
  expect(scheduleOf(job({ state: "completed", enabled: false }))?.state).toBe("done");
  expect(scheduleOf(job({ state: "error", last_error: "bad cron expression" }))).toMatchObject({ state: "done", lastFailure: "bad cron expression" });
  expect(scheduleOf(job({ state: "paused", enabled: false }))?.state).toBe("paused");
  expect(scheduleOf(job({ state: "", enabled: false }))?.state).toBe("paused");
  expect(scheduleOf(job({ state: "paused", enabled: false }))?.nextRunAt).toBe(null);
});

test("a failed last run says why in one line; a later success clears it", () => {
  expect(scheduleOf(job({ last_status: "error", last_error: "host3 did not answer.\nTraceback" }))?.lastFailure).toBe("host3 did not answer.");
  expect(scheduleOf(job({ latest_execution: { id: "x", status: "failed", error: "Timed out" }, last_error: "older" }))?.lastFailure).toBe("Timed out");
  expect(scheduleOf(job({ latest_execution: { id: "x", status: "succeeded" }, last_error: "older" }))?.lastFailure).toBe(null);
  expect(scheduleOf(job({ last_status: "error" }))?.lastFailure).toBe("It failed.");
});

test("a one-off offers its time back to edit, not its display", () => {
  const once = scheduleOf(job({ schedule: { kind: "once", run_at: "2026-12-30T14:00:00+01:00", display: "once at 2026-12-30 14:00" }, schedule_display: "once at 2026-12-30 14:00" }));
  expect(once?.whenText).toBe("2026-12-30T14:00");
  expect(once?.when).toBe("once at 2026-12-30 14:00");
});

test("next runs read by day: today, tomorrow, this week, then the date", () => {
  const now = at(2026, 12, 28, 10);
  expect(momentLabel(at(2026, 12, 28, 18), now, hhmm)).toBe("Today at 18:00");
  expect(momentLabel(at(2026, 12, 29, 7), now, hhmm)).toBe("Tomorrow at 7:00");
  expect(momentLabel(at(2026, 12, 31, 9), now, hhmm)).toBe("Thursday at 9:00");
  expect(momentLabel(at(2027, 1, 6, 9, 30), now, hhmm)).toBe("Jan 6 at 9:30");
});

test("a task's line: when, then what it does or its next run", () => {
  const now = at(2026, 12, 28, 10);
  const task = scheduleOf(job())!;
  expect(scheduleLine(task, now, hhmm)).toBe("Every day at 7am · Next: Tomorrow at 7:00");
  expect(scheduleLine({ ...task, state: "paused", nextRunAt: null }, now, hhmm)).toBe("Every day at 7am · Paused");
  expect(scheduleLine({ ...task, state: "running" }, now, hhmm)).toBe("Every day at 7am · Running now");
  expect(scheduleLine({ ...task, nextRunAt: now - 1 }, now, hhmm)).toBe("Every day at 7am · Due now");
  expect(scheduleLine({ ...task, nextRunAt: null }, now, hhmm)).toBe("Every day at 7am");
});

test("a draft needs instructions and a time; it is made for the Inbox, and an edit sends only what changed", () => {
  expect(draftProblems({ name: "", prompt: " ", when: "" })).toEqual({ prompt: "Say what the agent should do.", when: "Say when it should run." });
  expect(draftProblems({ name: "", prompt: "Do it", when: "2h" })).toEqual({});
  expect(createBody({ name: " Brief ", prompt: " Do it ", when: " every 2h " })).toEqual({ name: "Brief", prompt: "Do it", schedule: "every 2h", deliver: "inbox" });
  const before = scheduleOf(job()) as Schedule;
  expect(updateBody(before, { name: "Morning brief", prompt: "Write my morning brief.", when: "every day at 7am" })).toEqual({ updates: {} });
  expect(updateBody(before, { name: "Brief", prompt: "Write my morning brief.", when: "weekdays at 7am" })).toEqual({
    updates: { name: "Brief", schedule: "weekdays at 7am" },
  });
});

test("a refusal shows its first line, and says when it is about the schedule", () => {
  const message = "Invalid schedule 'soon'. Use:\n  - Interval: '30m'";
  expect(refusalLine(message)).toBe("Invalid schedule 'soon'.");
  expect(refusesWhen(refusalLine(message))).toBe(true);
  expect(refusalLine("Job not found")).toBe("Job not found");
  expect(refusesWhen("Job not found")).toBe(false);
});
