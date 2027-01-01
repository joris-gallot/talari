import { expect, test } from "nsh/test";
import { controlResultOf, controlsOf, goalActions, goalLine, heartbeatLine, intervalText, loopLine, turnsLine } from "./controls";

const timeOf = (date: Date) => `${date.getHours()}:${String(date.getMinutes()).padStart(2, "0")}`;
const now = new Date(2027, 0, 1, 14, 0).getTime();
const goal = (fields: Record<string, unknown>) =>
  controlsOf({ goal: { title: "Ship the release", status: "active", turns_used: 3, max_turns: 20, subgoals: [], gates: [], contract: {}, ...fields }, loop: null, heartbeat: null, revision: "r", updated_at: 0 })!.goal!;

test("a goal reads where it stands: working, waiting on its judge, on the user, paused, out of turns, done", () => {
  expect(goalLine(goal({}), now)).toBe(null);
  expect(turnsLine(goal({}))).toBe("3 of 20 turns");
  const until = new Date(2027, 0, 1, 14, 10).getTime() / 1000;
  const waiting = goal({ last_reason: "Old", wait_barrier: { type: "until", until_at: until, reason: "The build takes ten minutes." } });
  expect(waiting.state).toBe("waiting");
  expect(goalLine(waiting, now, timeOf)).toBe("Waiting until 14:10: The build takes ten minutes.");
  expect(goalActions(waiting)).toEqual(["goal.unwait", "goal.pause", "goal.clear"]);
  expect(goalLine(goal({ wait_barrier: { type: "pid", target: 4242 } }), now)).toBe("Waiting on process 4242");
  expect(goalLine(goal({ status: "paused", paused_reason: "waiting on you: Say which branch to ship." }), now)).toBe("Waiting on you: Say which branch to ship.");
  expect(goalLine(goal({ status: "paused", paused_reason: "user-paused" }), now)).toBe("Paused by you");
  expect(goalLine(goal({ status: "paused", paused_reason: "gate failed" }), now)).toBe("Paused: Gate failed");
  expect(goalLine(goal({ status: "paused", paused_reason: "judged unachievable: no access", last_verdict: "blocked" }), now)).toBe("Judged unachievable: No access");
  const spent = goal({ status: "paused", paused_reason: "turn budget exhausted (20/20)" });
  expect(goalLine(spent, now)).toBe("Out of turns: Resume gives it 20 more");
  expect(goalActions(spent)).toEqual(["goal.resume", "goal.clear"]);
  const done = goal({ status: "done", last_reason: "The release is out." });
  expect(goalLine(done, now)).toBe("Done: The release is out.");
  expect(goalActions(done)).toEqual(["goal.clear"]);
});

test("a loop and a heartbeat read how often, and what they do next", () => {
  const controls = controlsOf({
    goal: null,
    loop: { prompt: "Check CI", status: "active", mode: "interval", interval_seconds: 300, next_due_at: new Date(2027, 0, 1, 14, 5).getTime() / 1000, awaiting_response: false, deferred_by_goal: false },
    heartbeat: { prompt: "Still there?", status: "paused", interval_seconds: 1800, fire_count: 3 },
  })!;
  expect(loopLine(controls.loop!, now, timeOf)).toBe("Every 5 min \u00b7 Next at 14:05");
  expect(loopLine({ ...controls.loop!, everySeconds: null, running: true }, now)).toBe("Self-paced \u00b7 Running now");
  expect(heartbeatLine(controls.heartbeat!)).toBe("Every 30 min \u00b7 Paused");
  expect(heartbeatLine({ ...controls.heartbeat!, paused: false })).toBe("Every 30 min \u00b7 Sent 3 times");
  expect(intervalText(5400)).toBe("1 h 30 min");
  // A loop done or cleared is gone.
  expect(controlsOf({ goal: null, loop: { prompt: "Check CI", status: "done" }, heartbeat: null })!.loop).toBe(null);
  expect(controlsOf({ revision: "r" })).toBe(null);
});

test("a goal resumed answers with its prompt to send, and its token", () => {
  const result = controlResultOf({
    control: { goal: { title: "Ship", status: "active" }, loop: null, heartbeat: null },
    dispatch: { type: "send", output: null, notice: null, message: "Ship", display: null },
    goal_resume: "tok",
  });
  expect(result.controls?.goal?.title).toBe("Ship");
  expect(result.outcome).toEqual({ kind: "send", message: "Ship", shown: null, notice: null, goalResume: "tok" });
  expect(controlResultOf({ control: { goal: null, loop: null, heartbeat: null }, dispatch: { type: "exec", output: "\u23f8 Goal paused" } }).outcome).toEqual({ kind: "output", text: "\u23f8 Goal paused" });
});
