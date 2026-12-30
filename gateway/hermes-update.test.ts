import { expect, test } from "nsh/test";
import { hermesCheckOf, hermesEndOf, hermesLine, hermesStartOf, hermesUpdateStatusOf, waitingLine } from "./hermes-update";

test("Hermes' check says how far behind it is and whether Talari can update it", () => {
  const check = hermesCheckOf({ install_method: "git", current_version: "0.14.2", behind: 4, update_available: true, can_apply: true, update_command: "hermes update", message: null });
  expect(check).toEqual({ current: "0.14.2", behind: 4, available: true, canApply: true, command: "hermes update", message: null });
  expect(hermesLine(check)).toBe("0.14.2, 4 new commits");
  expect(hermesLine({ ...check, behind: 1 })).toBe("0.14.2, 1 new commit");
  expect(hermesLine({ ...check, behind: -1 })).toBe("0.14.2, a newer version");
  expect(hermesLine({ ...check, current: null, behind: -1 })).toBe("A newer version");
  expect(hermesCheckOf({ install_method: "docker", behind: null })).toMatchObject({ behind: null, available: false, canApply: false, command: null });
});

test("starting the update reads Hermes' refusals, which come with a 200", () => {
  expect(hermesStartOf({ ok: true, name: "hermes-update", action_id: "abc" })).toEqual({ ok: true, actionId: "abc" });
  expect(hermesStartOf({ ok: true, already_running: true })).toEqual({ ok: true, actionId: null });
  expect(hermesStartOf({ ok: false, error: "docker_update_unsupported", message: "Pull the new image." })).toEqual({ ok: false, message: "Pull the new image." });
  expect(hermesStartOf({ ok: false })).toEqual({ ok: false, message: "Hermes did not start the update." });
});

test("the update's status says what it waits for, and how it ended", () => {
  const waiting = hermesUpdateStatusOf({ running: true, action_id: "abc", waiting_for_idle: true, can_cancel: true, wait_remaining_s: 1789.6, active_work: [{}, {}], lines: [] });
  expect(waiting).toMatchObject({ running: true, waiting: true, canCancel: true, waitLeft: 1790, activeWork: 2, actionId: "abc" });
  expect(hermesEndOf(waiting, "abc")).toBe(null);
  expect(waitingLine(2, 1790)).toBe("Waiting for 2 running tasks to finish (30 min left)");
  expect(waitingLine(1, 40)).toBe("Waiting for 1 running task to finish (40 s left)");
  expect(waitingLine(0, null)).toBe("Waiting for the running work to finish");

  const completed = hermesUpdateStatusOf({ running: true, lines: ["=== hermes-update completed abc ==="] });
  expect(hermesEndOf(completed, "abc")).toEqual({ kind: "done" });
  expect(hermesEndOf(hermesUpdateStatusOf({ running: false, exit_code: 1, receipt: { outcome: "success", action_id: "abc" } }), null)).toEqual({ kind: "done" });
  expect(hermesEndOf(hermesUpdateStatusOf({ running: false, exit_code: 1, cancelled: true }), "abc")).toEqual({ kind: "cancelled" });
  expect(hermesEndOf(hermesUpdateStatusOf({ running: false, exit_code: 1, receipt: { outcome: "partial" } }), "abc")).toMatchObject({ kind: "failed" });
  expect(hermesEndOf(hermesUpdateStatusOf({ running: false, exit_code: 1, lines: ["=== hermes-update started abc ===", "error: your local changes would be overwritten", ""] }), "abc")).toEqual({
    kind: "failed",
    message: "error: your local changes would be overwritten",
  });
});
