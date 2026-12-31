// The subagents a delegate_task call runs, as its card lists them: from the call (its goals, and its result once in)
// and from the subagent.* events relayed while they work. Shapes: hermes-agent's agent/subagents (batch.py's results,
// child_run.py's entries, progress.py's relay) and tui_gateway/tool_progress.py's payload.
import { finite, record, text } from "./decode";
import { resultData } from "./tool-output";

/** The tool that hands work to subagents. */
export const delegateTool = "delegate_task";

/** Not started, working, done, failed, stopped, or left running past its turn (a background delegation). */
export type SubagentStatus = "queued" | "running" | "completed" | "failed" | "interrupted" | "waiting";

export interface Subagent {
  /** Its task's place in the call. */
  index: number;
  /** Hermes' id for it, which its controls name (`subagent.interrupt`, `.steer`, `.tail`); empty until an event says it. */
  id: string;
  goal: string;
  status: SubagentStatus;
  /** What it is doing: its last tool and what that acted on, or its last thought. */
  activity: string;
  toolCount: number;
  /** Its reply once done, or why it stopped. */
  summary: string;
  /** A message handed to it that it ended before reading; empty for none. */
  missedSteer: string;
  model: string;
  durationS: number | null;
}

/** A subagent.* event, as its card reads it. */
export interface SubagentUpdate {
  phase: "queued" | "start" | "thinking" | "tool" | "complete";
  index: number;
  id: string;
  count: number;
  goal: string;
  /** A subagent's own child: its card is its parent's, which Talari does not show. */
  nested: boolean;
  /** The delegation it belongs to, as the call's result names it (a background unit's adds `-n`). */
  delegationId: string;
  model: string;
  /** Its thought, or what its tool acted on. */
  text: string;
  toolName: string;
  toolCount: number | null;
  status: SubagentStatus | null;
  summary: string;
  missedSteer: string;
  durationS: number | null;
}

const phases: Record<string, SubagentUpdate["phase"]> = {
  "subagent.spawn_requested": "queued",
  "subagent.start": "start",
  "subagent.thinking": "thinking",
  "subagent.tool": "tool",
  "subagent.complete": "complete",
};

/** The update a subagent.* event carries; `null` for one its card does not read (`subagent.progress`, `subagent.text`). */
export function subagentUpdate(type: string, payload: Record<string, unknown>): SubagentUpdate | null {
  const phase = phases[type];
  if (!phase) return null;
  return {
    phase,
    index: Math.max(0, Math.trunc(finite(payload.task_index) ?? 0)),
    id: text(payload.subagent_id),
    count: Math.max(1, Math.trunc(finite(payload.task_count) ?? 1)),
    goal: text(payload.goal).trim(),
    nested: (finite(payload.depth) ?? 0) > 0 || !!text(payload.parent_id),
    delegationId: text(payload.delegation_id),
    model: text(payload.model),
    text: oneLine(text(payload.tool_preview) || text(payload.text)),
    toolName: text(payload.tool_name),
    toolCount: finite(payload.tool_count),
    status: phase === "complete" ? settledStatus(text(payload.status)) : null,
    ...withoutSteerNote(text(payload.summary), text(payload.missed_steer)),
    durationS: finite(payload.duration_seconds),
  };
}

// The line Hermes adds after a subagent's text for a message it ended before reading
// (agent/subagents/steer_notice.py's `missed_steer_note`), and spliced into its summary before the typed field.
const steerNote = /\s*\[steer did not land \u2014 the subagent finished before it could be delivered: ([\s\S]*)\]\s*$/;

/** A subagent's text without Hermes' note of a message it missed, and that message: the typed field's, else the note's. */
function withoutSteerNote(said: string, typed: string): { summary: string; missedSteer: string } {
  const note = said.match(steerNote);
  return { summary: (note ? said.slice(0, note.index) : said).trim(), missedSteer: typed.trim() || note?.[1]?.trim() || "" };
}

const oneLine = (value: string) => value.split(/\s+/).filter(Boolean).join(" ");

/**
 * A settled task's status word as its card shows it: Hermes' results say ok or completed, interrupted or cancelled
 * for one stopped (or never started), and a failure otherwise (failed, error, timeout).
 */
export function settledStatus(word: string): SubagentStatus {
  switch (word) {
    case "":
    case "ok":
    case "completed":
      return "completed";
    case "interrupted":
    case "cancelled":
      return "interrupted";
    case "queued":
      return "queued";
    case "running":
      return "running";
    case "waiting_to_resume":
      return "waiting";
    default:
      return "failed";
  }
}

/** The goals a call handed out, in task order: its `tasks`, else its one `goal`. */
function delegateGoals(args: unknown): string[] {
  const data = record(args);
  if (Array.isArray(data.tasks) && data.tasks.length) return data.tasks.map((task) => text(record(task).goal).trim());
  const goal = text(data.goal).trim();
  return goal ? [goal] : [];
}

const blank = (index: number, goal = ""): Subagent => ({ index, id: "", goal, status: "queued", activity: "", toolCount: 0, summary: "", missedSteer: "", model: "", durationS: null });

/**
 * The subagents a call describes on its own: its goals, and how each went once its result is in (`results`, one entry
 * per task); a background call's (`status: "dispatched"`) are still at work, past the turn. `delegationId` names the
 * delegation the result reports, which its subagents' events carry.
 */
export function subagentsOfCall(args: unknown, result?: unknown): { subagents: Subagent[]; delegationId: string } {
  const goals = delegateGoals(args);
  const data = result === undefined ? null : resultData(result);
  const settled = Array.isArray(data?.results) ? data.results.map(record) : [];
  const dispatched = data?.status === "dispatched";
  const refused = new Map((Array.isArray(data?.refused) ? data.refused.map(record) : []).map((entry) => [finite(entry.task_index), entry]));
  const handedOut = goals.length ? goals : dispatched && Array.isArray(data?.goals) ? data.goals.map(text) : settled.map(() => "");
  // A call refused whole (`{"error": …}`) ran no subagent.
  const callError = data && !dispatched && !Array.isArray(data.results) ? text(data.error) : "";
  const indexed = settled.some((e) => finite(e.task_index) !== null);
  const subagents = handedOut.map((goal, index): Subagent => {
    const entry = (indexed ? settled.find((e) => finite(e.task_index) === index) : settled[index]) ?? refused.get(index);
    const row = blank(index, goal);
    if (callError || refused.has(index)) return { ...row, status: "failed", summary: callError || text(entry?.error) };
    if (!entry) return result === undefined ? row : { ...row, status: dispatched ? "waiting" : "failed" };
    return {
      ...row,
      status: settledStatus(text(entry.status)),
      ...withoutSteerNote(text(entry.summary) || text(entry.error), text(entry.missed_steer)),
      model: text(entry.model),
      durationS: finite(entry.duration_seconds),
    };
  });
  return { subagents, delegationId: text(data?.delegation_id) };
}

const finished = (status: SubagentStatus) => status === "completed" || status === "failed" || status === "interrupted";

/** The subagents after one of their events. */
export function withSubagentUpdate(list: readonly Subagent[], update: SubagentUpdate): Subagent[] {
  const next = list.slice();
  for (let index = next.length; index < Math.max(update.count, update.index + 1); index++) next.push(blank(index));
  const was = next[update.index];
  const known = { id: update.id || was.id, goal: was.goal || update.goal, model: update.model || was.model, toolCount: update.toolCount ?? was.toolCount };
  switch (update.phase) {
    case "queued":
      next[update.index] = { ...was, ...known };
      break;
    case "start":
      next[update.index] = { ...was, ...known, status: finished(was.status) ? was.status : "running" };
      break;
    case "thinking":
    case "tool": {
      const activity = update.phase === "tool" ? [update.toolName, update.text].filter(Boolean).join(" ") : update.text;
      next[update.index] = { ...was, ...known, status: finished(was.status) ? was.status : "running", activity: activity || was.activity };
      break;
    }
    case "complete":
      next[update.index] = {
        ...was,
        ...known,
        status: update.status ?? "completed",
        summary: update.summary || was.summary,
        missedSteer: update.missedSteer || was.missedSteer,
        durationS: update.durationS ?? was.durationS,
      };
      break;
  }
  return next;
}

/**
 * The subagents once their call's result is in, over what their events said: a settled result wins, a background one
 * leaves those already at work (or done) as they are.
 */
export function settleSubagents(live: readonly Subagent[], fromResult: readonly Subagent[]): Subagent[] {
  const length = Math.max(live.length, fromResult.length);
  return Array.from({ length }, (_, index) => {
    const was = live[index];
    const now = fromResult[index];
    if (!was) return now;
    if (!now) return was;
    // A result that says nothing of it (none, or a background one) leaves what its events told.
    if (now.status === "queued" || (now.status === "waiting" && was.status !== "queued")) return was;
    return {
      ...was,
      goal: was.goal || now.goal,
      status: now.status,
      summary: now.summary || was.summary,
      missedSteer: now.missedSteer || was.missedSteer,
      model: now.model || was.model,
      durationS: now.durationS ?? was.durationS,
    };
  });
}

/** Whether an event's delegation is the call's: the same, or one of its background units (`<id>-1`, `<id>-2`). */
export const sameDelegation = (event: string, call: string) => event === call || event.startsWith(`${call}-`);

/** How far the subagents are, for their call's line: `2 of 3 done` while they work, else how many there were. */
export function subagentsProgress(list: readonly Subagent[]): string {
  const done = list.filter((s) => finished(s.status)).length;
  if (list.length > 1 && done < list.length) return `${done} of ${list.length} done`;
  return list.length === 1 ? "1 subagent" : `${list.length} subagents`;
}

/** The line under a subagent's goal: what it does, its reply, or why it waits. */
export function subagentLine(subagent: Subagent): string {
  switch (subagent.status) {
    case "queued":
      return "Waiting to start";
    case "running":
      return subagent.activity || "Starting";
    case "waiting":
      return "Still at work in the background";
    default:
      return subagent.summary || (subagent.status === "interrupted" ? "Stopped" : "");
  }
}

/** The end of a subagent's live transcript (agent/subagents/live_log.py): its last `count` event lines, past its header. */
export function transcriptLines(transcript: string, truncated: boolean, count = 8): string[] {
  let lines = transcript.split("\n");
  const header = lines.findIndex((line) => /^={20,}$/.test(line));
  // A cut read starts mid-line; a whole one opens on its header.
  if (header >= 0) lines = lines.slice(header + 1);
  else if (truncated) lines = lines.slice(1);
  return lines.map((line) => line.trimEnd()).filter(Boolean).slice(-count);
}

/** What `subagent.steer` answers: read at its next step, or not taken (it ended, or takes no more). */
export const steerTaken = (result: unknown) => record(result).status === "queued";
