// An agent's scheduled tasks (Hermes' cron jobs) as Agent Settings shows them, and what a new or edited one sends.
// Shapes: hermes-agent's cron/jobs.py (`create_job`) and hermes_cli/web_routers/cron.py.

/** What a scheduled task is doing: waiting for its next run, running now, paused, or done (a one-off, or its runs used up). */
export type ScheduleState = "scheduled" | "running" | "paused" | "done";

export interface Schedule {
  id: string;
  name: string;
  prompt: string;
  /** When it runs, as Hermes says it ("every 30m", "0 9 * * *"). */
  when: string;
  /** When it runs, as the editor offers it back: a form Hermes parses again. */
  whenText: string;
  state: ScheduleState;
  /** The next run, in ms; `null` when none is due. */
  nextRunAt: number | null;
  lastRunAt: number | null;
  /** Why its last run failed, `null` when it did not. */
  lastFailure: string | null;
}

/** A task as the editor sends it: what Hermes does, and when. */
export interface ScheduleDraft {
  name: string;
  prompt: string;
  when: string;
}

/** Where a task made in Talari delivers its runs: the Inbox, which reads them back. */
export const scheduleDelivery = "inbox";

const record = (value: unknown): Record<string, unknown> => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {});
const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

function time(value: unknown): number | null {
  const at = typeof value === "string" ? Date.parse(value) : Number.NaN;
  return Number.isNaN(at) ? null : at;
}

function stateOf(job: Record<string, unknown>): ScheduleState {
  const live = text(record(job.live_execution).status) || text(record(job.latest_execution).status);
  if (live === "running" || live === "claimed") return "running";
  const state = text(job.state);
  if (state === "completed") return "done";
  if (state === "paused" || job.enabled === false) return "paused";
  return "scheduled";
}

function failureOf(job: Record<string, unknown>): string | null {
  const execution = record(job.latest_execution);
  const failed = execution.status ? execution.status === "failed" : job.last_status === "error" || !!text(job.last_error);
  if (!failed) return null;
  return (text(execution.error) || text(job.last_error)).split("\n")[0] || "It failed.";
}

/** A job as Hermes stores it; `null` for one without an id. */
export function scheduleOf(raw: unknown): Schedule | null {
  const job = record(raw);
  const id = text(job.id);
  if (!id) return null;
  const schedule = record(job.schedule);
  const kind = text(schedule.kind);
  const when = text(job.schedule_display) || text(schedule.display) || text(schedule.expr);
  // Hermes displays what it was given, which parses again, except a one-off's "once at ...": its time does.
  const whenText = kind === "once" ? text(schedule.run_at).slice(0, 16) : when;
  const state = stateOf(job);
  const prompt = text(job.prompt);
  return {
    id,
    name: text(job.name) || prompt.split("\n")[0].slice(0, 60) || text(job.script) || id,
    prompt,
    when,
    whenText,
    state,
    nextRunAt: state === "scheduled" || state === "running" ? time(job.next_run_at) : null,
    lastRunAt: time(job.last_run_at),
    lastFailure: failureOf(job),
  };
}

/** `GET /api/cron/jobs`: a list of jobs, or `{ jobs }` on some gateways. */
export function schedulesOf(raw: unknown): Schedule[] {
  const jobs = Array.isArray(raw) ? raw : record(raw).jobs;
  return (Array.isArray(jobs) ? jobs : []).flatMap((job) => scheduleOf(job) ?? []);
}

/** What a draft lacks before it can be sent, by field; empty when nothing does. */
export function draftProblems(draft: ScheduleDraft): Partial<Record<"prompt" | "when", string>> {
  return {
    ...(draft.prompt.trim() ? {} : { prompt: "Say what the agent should do." }),
    ...(draft.when.trim() ? {} : { when: "Say when it should run." }),
  };
}

/** `POST /api/cron/jobs`'s body for a new task, delivered to the Inbox. */
export function createBody(draft: ScheduleDraft): Record<string, unknown> {
  return { name: draft.name.trim(), prompt: draft.prompt.trim(), schedule: draft.when.trim(), deliver: scheduleDelivery };
}

/** `PUT /api/cron/jobs/{id}`'s body: only what changed, and the schedule only when its text did. */
export function updateBody(before: Schedule, draft: ScheduleDraft): Record<string, unknown> {
  const updates: Record<string, unknown> = {};
  if (draft.name.trim() !== before.name) updates.name = draft.name.trim();
  if (draft.prompt.trim() !== before.prompt) updates.prompt = draft.prompt.trim();
  if (draft.when.trim() !== before.whenText) updates.schedule = draft.when.trim();
  return { updates };
}

/** Hermes' refusal, whose lines after the first list the forms a schedule takes: its first line, without "Use:". */
export function refusalLine(message: string): string {
  return message
    .replace(/\s*\(HTTP \d+\)$/, "")
    .split("\n")[0]
    .replace(/\s*Use:$/, "")
    .trim();
}

/** Whether a refusal is about the schedule's text, to show under When. */
export const refusesWhen = (message: string) => /schedule|timestamp|duration|cron expression/i.test(message);

const day = 86_400_000;
const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const clock = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });

/** A moment near `now`, as a task's next run reads: "Today at 9:00 AM", "Tomorrow at…", "Monday at…", "Jan 5 at…". */
export function momentLabel(at: number, now: number, timeOf: (date: Date) => string = (date) => clock.format(date)): string {
  const date = new Date(at);
  const startOf = (ms: number) => {
    const d = new Date(ms);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  };
  const days = Math.round((startOf(at) - startOf(now)) / day);
  const dayPart =
    days === 0 ? "Today" : days === 1 ? "Tomorrow" : days === -1 ? "Yesterday" : days > 1 && days < 7 ? weekdays[date.getDay()] : `${months[date.getMonth()]} ${date.getDate()}`;
  return `${dayPart} at ${timeOf(date)}`;
}

/** When Hermes runs it, with a capital: "Every 30m", "0 9 * * *". */
export const whenLabel = (schedule: Schedule) => (schedule.when ? schedule.when[0].toUpperCase() + schedule.when.slice(1) : "No schedule");

/** The task's line under its name: when it runs, then what it is doing or when it runs next. */
export function scheduleLine(schedule: Schedule, now: number, timeOf?: (date: Date) => string): string {
  const status: Record<ScheduleState, string | null> = {
    running: "Running now",
    paused: "Paused",
    done: "Done",
    scheduled: schedule.nextRunAt === null ? null : schedule.nextRunAt < now ? "Due now" : `Next: ${momentLabel(schedule.nextRunAt, now, timeOf)}`,
  };
  return [whenLabel(schedule), status[schedule.state]].filter(Boolean).join(" · ");
}
