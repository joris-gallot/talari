// Hermes updating itself on the gateway's machine (hermes_cli/web_routers/actions.py, update_wait.py): what its check
// says, what its update action reports as it waits for running work, applies and restarts the gateway, and what the
// window's Updates says of it.
import { record, strings, trimmed } from "./decode";

/** What `/api/hermes/update/check` says of the Hermes the gateway runs. */
export interface HermesCheck {
  /** Its version, as Hermes derives it. */
  current: string | null;
  /** How many commits it is behind its channel: `-1` for some, unknown; `null` when the check could not run. */
  behind: number | null;
  available: boolean;
  /** Whether Talari can start the update: a git install only. */
  canApply: boolean;
  /** The command that updates it where it runs, for the installs Talari cannot update. */
  command: string | null;
  /** Hermes' word on its install, or why the check failed. */
  message: string | null;
}

export function hermesCheckOf(raw: unknown): HermesCheck {
  const answer = record(raw);
  const behind = typeof answer.behind === "number" ? answer.behind : null;
  return {
    current: trimmed(answer.current_version) || null,
    behind,
    available: answer.update_available === true,
    canApply: answer.can_apply === true,
    command: trimmed(answer.update_command) || null,
    message: trimmed(answer.message) || null,
  };
}

/** What starting the update answered: started (or already running), with the action's id, or refused and why. */
export type HermesStart = { ok: true; actionId: string | null } | { ok: false; message: string };

export function hermesStartOf(raw: unknown): HermesStart {
  const answer = record(raw);
  if (answer.ok === true) return { ok: true, actionId: trimmed(answer.action_id) || null };
  return { ok: false, message: trimmed(answer.message) || trimmed(answer.error) || "Hermes did not start the update." };
}

/** The `hermes-update` action as its status reports it. */
export interface HermesUpdateStatus {
  running: boolean;
  exitCode: number | null;
  actionId: string | null;
  /** Waiting for the running work to finish before the gateway restarts. */
  waiting: boolean;
  canCancel: boolean;
  cancelled: boolean;
  /** Seconds left of the wait, when it has a limit. */
  waitLeft: number | null;
  /** How many turns, tasks and processes it waits for. */
  activeWork: number;
  /** The receipt's outcome once it ended: success, partial, failed, refused. */
  outcome: string | null;
  lines: string[];
}

export function hermesUpdateStatusOf(raw: unknown): HermesUpdateStatus {
  const answer = record(raw);
  const exitCode = typeof answer.exit_code === "number" ? answer.exit_code : null;
  const receipt = record(answer.receipt);
  return {
    running: answer.running === true || (answer.running !== false && exitCode === null),
    exitCode,
    actionId: trimmed(answer.action_id) || trimmed(receipt.action_id) || null,
    waiting: answer.waiting_for_idle === true,
    canCancel: answer.can_cancel === true,
    cancelled: answer.cancelled === true,
    waitLeft: typeof answer.wait_remaining_s === "number" ? Math.max(0, Math.round(answer.wait_remaining_s)) : null,
    activeWork: Array.isArray(answer.active_work) ? answer.active_work.length : 0,
    outcome: trimmed(receipt.outcome) || null,
    lines: strings(answer.lines),
  };
}

/** How an update that is no longer running ended: done, cancelled, or failed with the reason its log gives. */
export type HermesEnd = { kind: "done" } | { kind: "cancelled" } | { kind: "failed"; message: string };

export function hermesEndOf(status: HermesUpdateStatus, actionId: string | null): HermesEnd | null {
  const completed = actionId !== null && status.lines.some((line) => line.trim() === `=== hermes-update completed ${actionId} ===`);
  if (status.exitCode === 0 || completed || status.outcome === "success") return { kind: "done" };
  if (status.running) return null;
  if (status.cancelled) return { kind: "cancelled" };
  if (status.outcome === "partial") return { kind: "failed", message: "Hermes updated only in part: run hermes update on the gateway's machine to finish." };
  const last = status.lines.map((line) => line.trim()).filter((line) => line && !line.startsWith("===")).at(-1);
  return { kind: "failed", message: last ? (last.length > 200 ? `${last.slice(0, 199)}…` : last) : "Hermes did not update." };
}

/** What the Hermes row says it would bring: the version it runs and how far behind it is. */
export function hermesLine(check: HermesCheck): string {
  const behind = check.behind === null || check.behind < 0 ? "a newer version" : `${check.behind} new commit${check.behind === 1 ? "" : "s"}`;
  return check.current ? `${check.current}, ${behind}` : behind[0]!.toUpperCase() + behind.slice(1);
}

/** The row's line while Hermes waits for the running work: how much, and how long it may still wait. */
export function waitingLine(activeWork: number, waitLeft: number | null): string {
  const what = activeWork ? `${activeWork} running task${activeWork === 1 ? "" : "s"}` : "the running work";
  const left = waitLeft === null ? "" : ` (${waitLeft >= 60 ? `${Math.ceil(waitLeft / 60)} min` : `${waitLeft} s`} left)`;
  return `Waiting for ${what} to finish${left}`;
}
