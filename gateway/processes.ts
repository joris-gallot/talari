// The background processes a conversation's agent started (Hermes' terminal tool with `background`), as the panel's
// Processes shows them: from `process.list`, and what `process.kill` answers. Pure functions.
import { finite, integer, record, records, text } from "./decode";

/** A background process of the conversation, running or exited. */
export interface BackgroundProcess {
  /** Hermes' id for it (`proc_...`): what identifies it. */
  id: string;
  command: string;
  cwd: string | null;
  pid: number | null;
  running: boolean;
  /** How long it has been since it started, in seconds, when it was read. */
  uptime: number | null;
  exitCode: number | null;
  /** Stopped (`process.kill`, or the agent), rather than exited of itself. */
  stopped: boolean;
  /** The end of what it printed. */
  output: string;
}

/** The processes `process.list` answers, running ones first, then the newest. */
export function backgroundProcesses(payload: unknown): BackgroundProcess[] {
  return records(record(payload).processes)
    .filter((entry) => text(entry.session_id))
    .map((entry) => {
      const uptime = finite(entry.uptime_seconds);
      return {
        id: text(entry.session_id),
        command: text(entry.command),
        cwd: text(entry.cwd) || null,
        pid: integer(entry.pid),
        running: text(entry.status) !== "exited",
        uptime: uptime === null ? null : Math.max(0, uptime),
        exitCode: integer(entry.exit_code),
        stopped: text(entry.completion_reason) === "killed",
        output: text(entry.output_tail) || text(entry.output_preview),
      };
    })
    .sort((a, b) => Number(b.running) - Number(a.running) || (a.uptime ?? Infinity) - (b.uptime ?? Infinity));
}

type KillStatus = "killed" | "already_exited" | "not_found" | "error";

// What a stop that did not go answers, by `process.kill`'s status; `null`: it is stopped.
const stopRefusals: Record<KillStatus, string | null> = {
  killed: null,
  already_exited: null,
  not_found: "This process is not there anymore.",
  error: "The process could not be stopped.",
};

/** Why `process.kill` did not stop the process, `null` once it is stopped. */
export function stopRefusal(payload: unknown): string | null {
  const answer = record(payload);
  const status = text(answer.status) as KillStatus;
  if (!(status in stopRefusals)) return stopRefusals.error;
  const refusal = stopRefusals[status];
  return refusal && status === "error" && text(answer.error) ? `${refusal} ${text(answer.error)}` : refusal;
}

/** How long a process has run, as the panel says it: `42s`, `3m`, `1h 5m`. */
export function runtimeOf(uptime: number): string {
  const seconds = Math.max(0, Math.floor(uptime));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  return minutes % 60 ? `${hours}h ${minutes % 60}m` : `${hours}h`;
}
