// Hermes' plan for a turn (the todo tool): `todo.updated` carries it whole, and a resume's `todo_state` the last one.
// Shapes: hermes-agent's tools/todo_tool.py (`{id, content, status, parent?}`), tui_gateway/contracts/events.py.

export type TaskStatus = "pending" | "in_progress" | "completed" | "cancelled";

export interface Task {
  id: string;
  content: string;
  status: TaskStatus;
  /** How deep it nests under its parents: 0 for a top-level task. */
  depth: number;
}

/** A plan as the gateway sent it, with the revision that orders its versions. */
export interface TaskPlan {
  tasks: Task[];
  revision: number;
}

const statuses: readonly TaskStatus[] = ["pending", "in_progress", "completed", "cancelled"];

/** The plan in a `todo.updated` payload or a resume's `todo_state`; `null` for anything else, or an unused store. */
export function parseTaskPlan(value: unknown): TaskPlan | null {
  if (!value || typeof value !== "object") return null;
  const { todos, revision } = value as { todos?: unknown; revision?: unknown };
  if (!Array.isArray(todos)) return null;
  const rows = todos.flatMap((todo) => {
    if (!todo || typeof todo !== "object") return [];
    const { id, content, status, parent } = todo as Record<string, unknown>;
    if (typeof id !== "string" || typeof content !== "string" || !content.trim()) return [];
    return [{
      id,
      content: content.trim(),
      status: statuses.includes(status as TaskStatus) ? (status as TaskStatus) : "pending",
      parent: typeof parent === "string" && parent ? parent : null,
    }];
  });
  const at = typeof revision === "number" ? revision : 0;
  // An agent that never planned reports `{todos: [], revision: 0}`.
  if (!rows.length && at === 0) return null;
  const parents = new Map(rows.map((row) => [row.id, row.parent]));
  const depth = (id: string) => {
    let level = 0;
    const seen = new Set([id]);
    for (let up = parents.get(id); up && parents.has(up) && !seen.has(up); up = parents.get(up)) {
      seen.add(up);
      level++;
    }
    return level;
  };
  return { tasks: rows.map((row) => ({ id: row.id, content: row.content, status: row.status, depth: depth(row.id) })), revision: at };
}

/** Some task is still to do or in progress. */
export const planActive = (tasks: readonly Task[]) => tasks.some((task) => task.status === "pending" || task.status === "in_progress");

/** Done out of the tasks that count: cancelled ones count on neither side. */
export function planProgress(tasks: readonly Task[]): { done: number; total: number } {
  const counted = tasks.filter((task) => task.status !== "cancelled");
  return { done: counted.filter((task) => task.status === "completed").length, total: counted.length };
}

/** The task Hermes works on, else the next one to do. */
export const currentTask = (tasks: readonly Task[]) =>
  tasks.find((task) => task.status === "in_progress") ?? tasks.find((task) => task.status === "pending") ?? null;

/**
 * What a new version of the plan does to the one shown (`null`: nothing). It shows while it has work left; a finished
 * one replaces a plan that shows, for a moment (`linger`), and opens none.
 */
export function planStep(shown: readonly Task[], revision: number, next: TaskPlan): { tasks: Task[]; revision: number; linger: boolean } | null {
  // An older version arriving late; with nothing shown, a rebuilt agent may count from zero again.
  if (shown.length && next.revision < revision) return null;
  if (planActive(next.tasks)) return { tasks: next.tasks, revision: next.revision, linger: false };
  if (!shown.length) return { tasks: [], revision: next.revision, linger: false };
  return { tasks: next.tasks, revision: next.revision, linger: next.tasks.length > 0 };
}
