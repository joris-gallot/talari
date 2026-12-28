// Hermes' inbox: the runs of its scheduled tasks (cron jobs), each delivered as a conversation of its own.
// Shapes: hermes-agent's gateway/session_inbox.py (`inbox.list`, `inbox.read`).

/** A scheduled task's run, as the sidebar's Inbox lists it. */
export interface InboxRun {
  sessionId: string;
  /** The agent it ran on; `null` on a gateway without profiles. */
  profile: string | null;
  jobId: string;
  jobName: string;
  /** When the run was delivered, in ms. */
  deliveredAt: number;
  preview: string;
  unread: boolean;
  /** Still going: its conversation is read-only until it ends. */
  running: boolean;
}

/** How many runs each agent's list asks for (the gateway's most). */
export const inboxLimit = 200;

/** How many runs the Inbox shows before its "Show more" row. */
export const inboxShown = 5;

const record = (value: unknown): Record<string, unknown> => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {});
const text = (value: unknown) => (typeof value === "string" ? value : "");

/** An `inbox.list` answer's runs, on `profile`; an item without a session is left out. */
export function inboxRunsOf(raw: unknown, profile: string | null): InboxRun[] {
  const items = record(raw).items;
  if (!Array.isArray(items)) return [];
  return items.flatMap((value) => {
    const item = record(value);
    const sessionId = text(item.session_id);
    if (!sessionId) return [];
    const jobId = text(item.job_id);
    const delivered = typeof item.delivered_at === "number" && Number.isFinite(item.delivered_at) ? item.delivered_at : 0;
    return [
      {
        sessionId,
        profile,
        jobId,
        jobName: text(item.job_name).trim() || jobId || "Scheduled task",
        deliveredAt: delivered * 1000,
        preview: text(item.preview).replace(/\s+/g, " ").trim(),
        unread: item.unread === true,
        running: item.running === true,
      },
    ];
  });
}

/** Every agent's runs together, newest first. */
export function mergeInbox(byProfile: Readonly<Record<string, readonly InboxRun[]>>): InboxRun[] {
  return Object.values(byProfile)
    .flat()
    .sort((a, b) => b.deliveredAt - a.deliveredAt);
}

/** The runs in `after` that ended since `before`: new ones already done, and those that were running. */
export function endedRuns(before: readonly InboxRun[], after: readonly InboxRun[]): InboxRun[] {
  const known = new Map(before.map((run) => [run.sessionId, run]));
  return after.filter((run) => {
    if (run.running) return false;
    const was = known.get(run.sessionId);
    return !was || was.running;
  });
}

/** `runs` with the run `sessionId` read or unread. */
export function withRead(runs: readonly InboxRun[], sessionId: string, read: boolean): InboxRun[] {
  return runs.map((run) => (run.sessionId === sessionId && run.unread === read ? { ...run, unread: !read } : run));
}
