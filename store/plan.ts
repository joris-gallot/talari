// Hermes' plan for the open conversation's running turn, from its todo tool, and whether it shows folded.
import { LayoutAnimation, reduceMotion, signal } from "nsh";
import { planActive, planStep, type Task, type TaskPlan } from "../gateway/tasks";
import { layoutFade } from "../ui/motion";

// A finished plan stays this long for its last check.
const finishedPlanMs = 4_000;

const plan = signal<Task[]>([]);
const planOpen = signal(true);
let revision = -1;
let timer: ReturnType<typeof setTimeout> | null = null;

/** Hermes' plan for the running turn, empty when there is none to show (tracked where it is read). */
export const chatPlan = () => plan();

/** Whether the plan shows its tasks or folds to one line (tracked where it is read). */
export const chatPlanOpen = () => planOpen();

/** Folds or opens the plan, for the rest of the conversation. */
export function setChatPlanOpen(open: boolean) {
  if (!reduceMotion()) LayoutAnimation.configureNext(layoutFade);
  planOpen.set(open);
}

/** No plan, and the next one shows open: another conversation shows, or this one was read again. */
export function resetPlan() {
  show([]);
  revision = -1;
  planOpen.set(true);
}

/** Takes the plan the todo tool reported, unless it is older than the one shown; a finished one lingers a moment. */
export function takePlan(next: TaskPlan) {
  const step = planStep(plan(), revision, next);
  if (!step) return;
  revision = step.revision;
  if (!step.tasks.length && !plan().length) return;
  show(step.tasks);
  if (step.linger) timer = setTimeout(() => show([]), finishedPlanMs);
}

/** The turn ended: a plan not done goes with it, a finished one keeps its moment. */
export function endPlan() {
  if (planActive(plan())) show([]);
}

function show(tasks: Task[]) {
  if (timer) clearTimeout(timer);
  timer = null;
  const ids = (list: readonly Task[]) => list.map((task) => task.id).join("\n");
  if (ids(tasks) !== ids(plan()) && !reduceMotion()) LayoutAnimation.configureNext(layoutFade);
  plan.set(tasks);
}
