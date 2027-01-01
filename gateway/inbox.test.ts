import { expect, test } from "nsh/test";
import { agentAt } from "./agent";
import { endedRuns, type InboxRun, inboxRunsOf, mergeInbox, withRead } from "./inbox";

const work = agentAt("g", "work");

const run = (sessionId: string, deliveredAt: number, more: Partial<InboxRun> = {}): InboxRun => ({
  sessionId,
  agent: agentAt("g", "default"),
  jobId: "j",
  jobName: "Job",
  deliveredAt,
  preview: "",
  unread: false,
  running: false,
  ...more,
});

test("an inbox.list answer reads as runs, in ms, with a name and one-line preview", () => {
  const raw = {
    items: [
      { session_id: "c1", job_id: "brief", job_name: " Morning brief ", delivered_at: 1_700_000_000, preview: "Three\n\nthings ", unread: true, running: false },
      { session_id: "c2", job_id: "disks", job_name: "", delivered_at: "soon", unread: "yes", running: true },
      { session_id: "c3" },
      { job_name: "No session" },
      "junk",
    ],
    unread_count: 1,
  };
  expect(inboxRunsOf(raw, work)).toEqual([
    { sessionId: "c1", agent: work, jobId: "brief", jobName: "Morning brief", deliveredAt: 1_700_000_000_000, preview: "Three things", unread: true, running: false },
    { sessionId: "c2", agent: work, jobId: "disks", jobName: "disks", deliveredAt: 0, preview: "", unread: false, running: true },
    { sessionId: "c3", agent: work, jobId: "", jobName: "Scheduled task", deliveredAt: 0, preview: "", unread: false, running: false },
  ]);
  expect(inboxRunsOf({ items: "none" }, work)).toEqual([]);
  expect(inboxRunsOf(null, work)).toEqual([]);
});

test("every agent's runs merge newest first", () => {
  const merged = mergeInbox({ default: [run("a", 3), run("b", 1)], work: [run("c", 2)] });
  expect(merged.map((r) => r.sessionId)).toEqual(["a", "c", "b"]);
});

test("a run ended when it lands done or stops running; one still running or known done did not", () => {
  const before = [run("going", 1, { running: true }), run("done", 2), run("still", 3, { running: true })];
  const after = [run("going", 1), run("done", 2), run("still", 3, { running: true }), run("new", 4), run("starting", 5, { running: true })];
  expect(endedRuns(before, after).map((r) => r.sessionId)).toEqual(["going", "new"]);
});

test("marking read changes only that run, and keeps the list when nothing changes", () => {
  const runs = [run("a", 1, { unread: true }), run("b", 2)];
  expect(withRead(runs, "a", true).map((r) => r.unread)).toEqual([false, false]);
  expect(withRead(runs, "b", false).map((r) => r.unread)).toEqual([true, true]);
  expect(withRead(runs, "b", true)[1]).toBe(runs[1]);
});
