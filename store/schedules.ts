// Each agent's scheduled tasks, as Agent Settings edits them: read from the gateway, paused, run, made, changed and
// removed there, and read again whenever Hermes' list of them moves.
import { codeOf, refusalText } from "../gateway/errors";
import { createBody, refusesWhen, type Schedule, type ScheduleDraft, schedulesOf, updateBody } from "../gateway/schedules";
import { gatewayApi, offlineLine, onGatewayEvent, onGatewayForgotten } from "./connection";
import { refreshInbox } from "./inbox";
import { agentKey, keyed, keyOfAgent, load, type Loaded, type Note } from "./keyed";
import { onAgentDeleted } from "./profiles";

export type SchedulesRead = Loaded<{ schedules: Schedule[] }>;

/** How a task being made or changed ended; a refusal names the field it is about when it is When. */
export type ScheduleSave = { kind: "saved" } | { kind: "failed"; message: string; field: "when" | null };

const reads = keyed<SchedulesRead>();
// The line under an agent's tasks: what was just done, or what was refused.
const notes = keyed<Note>();
// The tasks being run now from here, by agent and id, until the gateway answers.
const starting = keyed<true>();

/** An agent's tasks, `null` before they were asked for (tracked where it is read). */
export const agentSchedules = (agent: string) => reads.get(agent);

/** Whether a task is being started from here (tracked where it is read). */
export const scheduleStarting = (agent: string, id: string) => !!starting.get(agentKey(agent, id));

/** The line under an agent's tasks, `null` for none (tracked where it is read). */
export const schedulesNote = (agent: string) => notes.get(agent);

/** Reads an agent's tasks, unless they are known; `again` reads them over what is shown, without a spinner. */
export function loadSchedules(agent: string, again = false) {
  const api = gatewayApi(agent);
  return load(reads, agent, api && (async () => ({ schedules: schedulesOf(await api.schedules()) })), again);
}


function change(agent: string, id: string, edit: (schedule: Schedule) => Schedule) {
  reads.update(agent, (now) => (now.state === "ready" ? { ...now, schedules: now.schedules.map((s) => (s.id === id ? edit(s) : s)) } : now));
}

const refused = (error: unknown, fallback: string): Note => ({ text: refusalText(error, fallback), tone: "destructive" });

/** Pauses a task, or lets it run on its schedule again: at once here, then on the gateway. */
export async function setScheduleEnabled(agent: string, schedule: Schedule, on: boolean) {
  const api = gatewayApi(agent);
  if (!api) return;
  change(agent, schedule.id, (s) => ({ ...s, state: on ? "scheduled" : "paused" }));
  notes.set(agent, null);
  try {
    await api.setScheduleEnabled(schedule.id, on);
  } catch (error) {
    change(agent, schedule.id, () => schedule);
    notes.set(agent, refused(error, on ? "The task did not resume." : "The task did not pause."));
  }
  await loadSchedules(agent, true);
}

/** Runs a task now, outside its schedule; its run lands in the Inbox. */
export async function runScheduleNow(agent: string, schedule: Schedule) {
  const api = gatewayApi(agent);
  const key = agentKey(agent, schedule.id);
  if (!api || starting.get(key)) return;
  starting.put(key, true);
  notes.set(agent, null);
  try {
    await api.runSchedule(schedule.id);
    notes.set(agent, { text: `“${schedule.name}” ran: its run is in the Inbox.`, tone: "muted" });
    refreshInbox([agent]);
  } catch (error) {
    // Without a relay Hermes runs the task inside the request: one that outlasts the wait has started.
    notes.set(agent, codeOf(error) === "timeout" ? { text: `“${schedule.name}” is running: its run will be in the Inbox.`, tone: "muted" } : refused(error, "The task did not start."));
  } finally {
    starting.remove(key);
  }
  await loadSchedules(agent, true);
}

/** Makes a task (`before` `null`) or changes one. */
export async function saveSchedule(agent: string, before: Schedule | null, draft: ScheduleDraft): Promise<ScheduleSave> {
  const api = gatewayApi(agent);
  if (!api) return { kind: "failed", message: offlineLine, field: null };
  try {
    if (before) await api.updateSchedule(before.id, updateBody(before, draft));
    else await api.createSchedule(createBody(draft));
  } catch (error) {
    const message = refusalText(error, "The gateway did not save the task.");
    return { kind: "failed", message, field: refusesWhen(message) ? "when" : null };
  }
  notes.set(agent, null);
  await loadSchedules(agent, true);
  return { kind: "saved" };
}

/** Removes a task: it leaves at once, and comes back with the refusal when the gateway keeps it. */
export async function deleteSchedule(agent: string, schedule: Schedule) {
  const api = gatewayApi(agent);
  if (!api) return;
  reads.update(agent, (now) => (now.state === "ready" ? { ...now, schedules: now.schedules.filter((s) => s.id !== schedule.id) } : now));
  notes.set(agent, null);
  try {
    await api.removeSchedule(schedule.id);
  } catch (error) {
    await loadSchedules(agent, true);
    notes.set(agent, refused(error, "The task was not removed."));
    return;
  }
  await loadSchedules(agent, true);
}

/** Forgets what was read of an agent's tasks (it was deleted: another may take its name). */
onAgentDeleted((agent) => {
  reads.drop(keyOfAgent(agent));
  notes.drop(keyOfAgent(agent));
  starting.drop(keyOfAgent(agent));
});

// Hermes' list moved (the agent made one in a conversation, a run ended): the agents shown read theirs again.
onGatewayEvent((event) => {
  if (event.type !== "cron.changed") return;
  for (const [agent, read] of Object.entries(reads.all())) if (read.state === "ready") void loadSchedules(agent, true);
});

onGatewayForgotten(() => {
  reads.clear();
  notes.clear();
  starting.clear();
});
