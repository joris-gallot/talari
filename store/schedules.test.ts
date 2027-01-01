import { expect, test } from "nsh/test";
import { GatewayClient } from "../gateway/client";
import { gatewayReady, ScriptedGateway, scriptedRest } from "../gateway/scripted";
import { adoptGateway, agentOf } from "./connection";
import { agentSchedules, deleteSchedule, loadSchedules, runScheduleNow, schedulesNote, setScheduleEnabled } from "./schedules";

const job = (id: string, name: string, more: Record<string, unknown> = {}) => ({
  id,
  name,
  prompt: name,
  schedule: { kind: "cron", expr: "0 7 * * *", display: "every day at 7am" },
  enabled: true,
  state: "scheduled",
  ...more,
});

let jobs = [job("brief", "Morning brief"), job("backup", "Backup check")];
let refusal: string | null = null;
const rest = scriptedRest((method, url) => {
  if (!url.includes("/api/cron/")) return [200, { sessions: [], total: 0 }];
  if (method === "GET") return [200, jobs];
  return refusal ? [400, { detail: refusal }] : [200, { ok: true }];
});
const gateway = new ScriptedGateway(() => ({ result: {} }));
gateway.push(gatewayReady(false));
adoptGateway(await GatewayClient.over(gateway), "http://127.0.0.1:9", rest.fetch);

const lists = () => rest.sent.filter((r) => r.method === "GET" && r.url.includes("/api/cron/jobs")).length;
const names = () => {
  const now = agentSchedules(agentOf("work"));
  return now?.state === "ready" ? now.schedules.map((s) => `${s.name} ${s.state}`) : now?.state;
};
const schedule = (id: string) => {
  const now = agentSchedules(agentOf("work"));
  const found = now?.state === "ready" ? now.schedules.find((s) => s.id === id) : null;
  if (!found) throw new Error(`no ${id}`);
  return found;
};

async function waitFor(condition: () => boolean) {
  for (let waited = 0; !condition(); waited += 5) {
    if (waited > 2_000) throw new Error("timed out");
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

test("an agent's tasks are read once, and again whenever Hermes' list moves", async () => {
  await loadSchedules(agentOf("work"));
  await loadSchedules(agentOf("work"));
  expect(names()).toEqual(["Morning brief scheduled", "Backup check scheduled"]);
  expect(lists()).toBe(1);
  jobs = [...jobs, job("digest", "Inbox digest")];
  gateway.event("cron.changed", "");
  await waitFor(() => lists() === 2 && names()?.length === 3);
});

test("a run started here says where it went; a pause the gateway refuses comes back as it was, with why", async () => {
  await runScheduleNow(agentOf("work"), schedule("brief"));
  expect(schedulesNote(agentOf("work"))).toEqual({ text: "“Morning brief” ran: its run is in the Inbox.", tone: "muted" });
  refusal = "Job is locked.";
  await setScheduleEnabled(agentOf("work"), schedule("backup"), false);
  expect(schedule("backup").state).toBe("scheduled");
  expect(schedulesNote(agentOf("work"))).toEqual({ text: "Job is locked.", tone: "destructive" });
});

test("a removal leaves at once and clears the line; refused, the task comes back", async () => {
  refusal = null;
  const digest = schedule("digest");
  jobs = jobs.filter((j) => j.id !== "digest");
  await deleteSchedule(agentOf("work"), digest);
  expect(schedulesNote(agentOf("work"))).toBe(null);
  refusal = "Job is running.";
  const removing = deleteSchedule(agentOf("work"), schedule("brief"));
  expect(names()).toEqual(["Backup check scheduled"]);
  await removing;
  expect(names()).toEqual(["Morning brief scheduled", "Backup check scheduled"]);
  expect(schedulesNote(agentOf("work"))).toEqual({ text: "Job is running.", tone: "destructive" });
});
