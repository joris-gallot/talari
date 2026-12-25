import { expect, test } from "nsh/test";
import { currentTask, parseTaskPlan, planActive, planProgress, planStep, type Task } from "./tasks";

test("a plan reads its tasks in order, nested under their parents", () => {
  const plan = parseTaskPlan({
    revision: 3,
    todos: [
      { id: "1", content: "Read the logs", status: "completed" },
      { id: "2", content: "Fix the timer", status: "in_progress" },
      { id: "2a", content: "Write the unit", status: "pending", parent: "2" },
      { id: "2b", content: "  Reload systemd ", status: "weird", parent: "2a" },
      { id: "3", content: "Drop the cron", status: "cancelled" },
    ],
  });
  expect(plan?.revision).toBe(3);
  expect(plan?.tasks.map((task) => [task.id, task.status, task.depth])).toEqual([
    ["1", "completed", 0],
    ["2", "in_progress", 0],
    ["2a", "pending", 1],
    ["2b", "pending", 2],
    ["3", "cancelled", 0],
  ]);
  expect(plan?.tasks[3].content).toBe("Reload systemd");
  expect(planProgress(plan!.tasks)).toEqual({ done: 1, total: 4 });
  expect(currentTask(plan!.tasks)?.id).toBe("2");
  expect(planActive(plan!.tasks)).toBe(true);
});

test("an unused store, a malformed payload or a parent loop is no trouble", () => {
  expect(parseTaskPlan({ todos: [], revision: 0 })).toBe(null);
  expect(parseTaskPlan({ todos: "nope" })).toBe(null);
  expect(parseTaskPlan(null)).toBe(null);
  expect(parseTaskPlan({ todos: [], revision: 4 })).toEqual({ tasks: [], revision: 4 });
  const loop = parseTaskPlan({ revision: 1, todos: [{ id: "a", content: "A", status: "completed", parent: "b" }, { id: "b", content: "B", status: "completed", parent: "a" }, { id: "c", content: "" }] });
  expect(loop?.tasks.map((task) => task.depth)).toEqual([1, 1]);
  expect(planActive(loop!.tasks)).toBe(false);
  expect(currentTask(loop!.tasks)).toBe(null);
});

const task = (id: string, status: Task["status"]): Task => ({ id, content: id, status, depth: 0 });

test("a plan shows while it has work left, and a finished one only stays a moment where one showed", () => {
  const working = [task("a", "completed"), task("b", "in_progress")];
  const done = [task("a", "completed"), task("b", "completed")];
  expect(planStep([], -1, { tasks: working, revision: 2 })).toEqual({ tasks: working, revision: 2, linger: false });
  expect(planStep(working, 2, { tasks: done, revision: 3 })).toEqual({ tasks: done, revision: 3, linger: true });
  // A finished plan opens nothing: a turn that read back an old one, or a replay.
  expect(planStep([], 3, { tasks: done, revision: 3 })).toEqual({ tasks: [], revision: 3, linger: false });
  // A late older version is dropped while a plan shows; with none shown, a rebuilt agent counting again is taken.
  expect(planStep(done, 3, { tasks: working, revision: 2 })).toBe(null);
  expect(planStep([], 3, { tasks: working, revision: 1 })?.tasks).toEqual(working);
  // Emptied: the plan goes at once.
  expect(planStep(working, 2, { tasks: [], revision: 4 })).toEqual({ tasks: [], revision: 4, linger: false });
});
