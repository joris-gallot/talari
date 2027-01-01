// Hermes' session controls: the goal it works toward across turns (/goal), the loop that sends a prompt again
// (/loop), the heartbeat that wakes it (/heartbeat), as `session.control.read` and `session.control.update` carry
// them, what each says under its name, and the actions Talari offers on them.
import { finite, integer, isRecord, record, strings, trimmed } from "./decode";
import { slashOutcomeOf, type SlashOutcome } from "./slash";

/** Where a goal stands, as the card says it: the judge's pauses apart from the user's. */
export type GoalState = "active" | "waiting" | "needs-you" | "blocked" | "paused" | "out-of-turns" | "done";

export interface GoalControl {
  title: string;
  state: GoalState;
  turnsUsed: number;
  maxTurns: number;
  subgoals: string[];
  /** Why it is paused, waiting or done, in Hermes' words, without the prefix its state already says. */
  reason: string | null;
  /** What it waits for: a moment (ms), or a session or process to end. */
  wait: { until: number } | { on: "session" | "process"; target: string } | null;
}

export interface LoopControl {
  prompt: string;
  paused: boolean;
  /** Seconds between its runs; `null` when self-paced. */
  everySeconds: number | null;
  /** When it runs next (ms), `null` when not known or paused. */
  nextAt: number | null;
  /** Its prompt's turn is running. */
  running: boolean;
  /** It holds back while a goal works. */
  deferred: boolean;
}

export interface HeartbeatControl {
  prompt: string;
  paused: boolean;
  everySeconds: number;
  fired: number;
}

export interface SessionControls {
  goal: GoalControl | null;
  loop: LoopControl | null;
  heartbeat: HeartbeatControl | null;
}

export const noControls: SessionControls = { goal: null, loop: null, heartbeat: null };

// hermes_cli/goals/manager.py: the pauses the judge and the budget leave.
const needsUserPrefix = "waiting on you:";
const blockedPrefix = "judged unachievable";
const budgetPrefix = "turn budget exhausted";

const seconds = (value: unknown) => {
  const at = finite(value);
  return at && at > 0 ? at * 1000 : null;
};

const capitalized = (line: string) => (line ? line[0].toUpperCase() + line.slice(1) : line);

const after = (reason: string, prefix: string) => capitalized(reason.slice(prefix.length).replace(/^[\s:\u2014-]+/, "").trim()) || null;

function waitOf(raw: unknown): GoalControl["wait"] {
  if (!isRecord(raw)) return null;
  if (raw.type === "until") {
    const until = seconds(raw.until_at);
    return until === null ? null : { until };
  }
  const target = typeof raw.target === "number" ? String(raw.target) : trimmed(raw.target);
  if ((raw.type === "session" || raw.type === "pid") && target) return { on: raw.type === "pid" ? "process" : "session", target };
  return null;
}

function goalOf(raw: unknown): GoalControl | null {
  if (!isRecord(raw) || !trimmed(raw.title)) return null;
  const paused = trimmed(raw.paused_reason);
  const lower = paused.toLowerCase();
  const wait = waitOf(raw.wait_barrier);
  const last = trimmed(raw.last_reason) || null;
  const [state, reason]: [GoalState, string | null] = wait
    ? ["waiting", trimmed(record(raw.wait_barrier).reason) || last]
    : raw.status === "done"
      ? ["done", last]
      : raw.status !== "paused"
        ? ["active", null]
        : lower.startsWith(needsUserPrefix)
          ? ["needs-you", after(paused, needsUserPrefix)]
          : lower.startsWith(blockedPrefix) && raw.last_verdict === "blocked"
            ? ["blocked", after(paused, blockedPrefix) ?? last]
            : lower.startsWith(budgetPrefix)
              ? ["out-of-turns", null]
              : ["paused", paused === "user-paused" ? null : capitalized(paused) || null];
  return {
    title: trimmed(raw.title),
    state,
    turnsUsed: integer(raw.turns_used) ?? 0,
    maxTurns: integer(raw.max_turns) ?? 0,
    subgoals: strings(raw.subgoals).map((line) => line.trim()).filter(Boolean),
    reason,
    wait,
  };
}

function loopOf(raw: unknown): LoopControl | null {
  if (!isRecord(raw) || !trimmed(raw.prompt) || (raw.status !== "active" && raw.status !== "paused")) return null;
  const paused = raw.status === "paused";
  const every = finite(raw.interval_seconds);
  return {
    prompt: trimmed(raw.prompt),
    paused,
    everySeconds: raw.mode === "self_paced" || !every || every <= 0 ? null : every,
    nextAt: paused ? null : seconds(raw.next_due_at),
    running: raw.awaiting_response === true,
    deferred: raw.deferred_by_goal === true,
  };
}

function heartbeatOf(raw: unknown): HeartbeatControl | null {
  if (!isRecord(raw) || !trimmed(raw.prompt) || (raw.status !== "active" && raw.status !== "paused")) return null;
  return { prompt: trimmed(raw.prompt), paused: raw.status === "paused", everySeconds: finite(raw.interval_seconds) ?? 0, fired: integer(raw.fire_count) ?? 0 };
}

/** A session's controls from Hermes' snapshot (`control` of a read, an action or an update); `null` if it is not one. */
export function controlsOf(raw: unknown): SessionControls | null {
  if (!isRecord(raw) || !("goal" in raw || "loop" in raw || "heartbeat" in raw)) return null;
  return { goal: goalOf(raw.goal), loop: loopOf(raw.loop), heartbeat: heartbeatOf(raw.heartbeat) };
}

export const hasControls = (controls: SessionControls) => !!(controls.goal || controls.loop || controls.heartbeat);

/** What `session.control` takes, of what Talari offers. */
export type ControlAction =
  | "goal.pause"
  | "goal.resume"
  | "goal.clear"
  | "goal.unwait"
  | "loop.pause"
  | "loop.resume"
  | "loop.stop"
  | "heartbeat.pause"
  | "heartbeat.resume"
  | "heartbeat.clear";

/** Each action's button, by the control it acts on. */
export const controlActionLabels: Record<ControlAction, string> = {
  "goal.pause": "Pause Goal",
  "goal.resume": "Resume Goal",
  "goal.clear": "Clear Goal",
  "goal.unwait": "Stop Waiting",
  "loop.pause": "Pause Loop",
  "loop.resume": "Resume Loop",
  "loop.stop": "Stop Loop",
  "heartbeat.pause": "Pause Heartbeat",
  "heartbeat.resume": "Resume Heartbeat",
  "heartbeat.clear": "Clear Heartbeat",
};

/** What an action answered: the controls after it, and what its command came to (a message to send, on a resume). */
export function controlResultOf(raw: unknown): { controls: SessionControls | null; outcome: SlashOutcome | null } {
  const row = record(raw);
  return { controls: controlsOf(row.control), outcome: slashOutcomeOf({ ...record(row.dispatch), goal_resume: row.goal_resume }, "goal") };
}

/** The actions a goal offers where it stands. */
export function goalActions(goal: GoalControl): ControlAction[] {
  const actions: Record<GoalState, ControlAction[]> = {
    "active": ["goal.pause", "goal.clear"],
    "waiting": ["goal.unwait", "goal.pause", "goal.clear"],
    "needs-you": ["goal.resume", "goal.clear"],
    "blocked": ["goal.resume", "goal.clear"],
    "paused": ["goal.resume", "goal.clear"],
    "out-of-turns": ["goal.resume", "goal.clear"],
    "done": ["goal.clear"],
  };
  return actions[goal.state];
}

const clock = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();

/** A moment near `now`: its time today, else its day too. */
export function momentOf(at: number, now: number, timeOf: (date: Date) => string = (date) => clock.format(date)): string {
  const date = new Date(at);
  return sameDay(at, now) ? timeOf(date) : `${date.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}, ${timeOf(date)}`;
}

/** "30 s", "5 min", "2 h", "1 h 30 min". */
export function intervalText(seconds: number): string {
  const s = Math.max(1, Math.round(seconds));
  if (s < 60) return `${s} s`;
  const minutes = Math.round(s / 60);
  const hours = Math.floor(minutes / 60);
  if (!hours) return `${minutes} min`;
  return minutes % 60 ? `${hours} h ${minutes % 60} min` : `${hours} h`;
}

/** "3 of 20 turns". */
export const turnsLine = (goal: GoalControl) => (goal.maxTurns ? `${goal.turnsUsed} of ${goal.maxTurns} turns` : `${goal.turnsUsed} turns`);

/** What the goal's line under its title says where it stands; `null` while it simply works. */
export function goalLine(goal: GoalControl, now: number, timeOf?: (date: Date) => string): string | null {
  const reason = (line: string) => (goal.reason ? `${line}: ${goal.reason}` : line);
  const wait = goal.wait;
  const waiting = !wait ? "Waiting" : "until" in wait ? `Waiting until ${momentOf(wait.until, now, timeOf)}` : `Waiting on ${wait.on} ${wait.target}`;
  const lines: Record<GoalState, string | null> = {
    "active": null,
    "waiting": reason(waiting),
    "needs-you": reason("Waiting on you"),
    "blocked": reason("Judged unachievable"),
    "paused": goal.reason ? `Paused: ${goal.reason}` : "Paused by you",
    "out-of-turns": `Out of turns: Resume gives it ${goal.maxTurns || "more"} more`,
    "done": reason("Done"),
  };
  return lines[goal.state];
}

/** The loop's line: how often, then what it is doing or when it runs next. */
export function loopLine(loop: LoopControl, now: number, timeOf?: (date: Date) => string): string {
  const cadence = loop.everySeconds === null ? "Self-paced" : `Every ${intervalText(loop.everySeconds)}`;
  const status = loop.paused
    ? "Paused"
    : loop.running
      ? "Running now"
      : loop.deferred
        ? "Waits for the goal"
        : loop.nextAt === null
          ? null
          : loop.nextAt <= now
            ? "Due now"
            : `Next at ${momentOf(loop.nextAt, now, timeOf)}`;
  return [cadence, status].filter(Boolean).join(" \u00b7 ");
}

/** The heartbeat's line: how often, and how many times it woke the agent. */
export function heartbeatLine(heartbeat: HeartbeatControl): string {
  const fired = heartbeat.fired === 1 ? "Sent once" : heartbeat.fired ? `Sent ${heartbeat.fired} times` : null;
  return [`Every ${intervalText(heartbeat.everySeconds)}`, heartbeat.paused ? "Paused" : fired].filter(Boolean).join(" \u00b7 ");
}
