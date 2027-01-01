import { expect, test } from "nsh/test";
import { GatewayClient } from "../gateway/client";
import { gatewayReady, ScriptedGateway, scriptedRest } from "../gateway/scripted";
import { openConversation } from "./chat";
import { adoptGateway, agentOf } from "./connection";
import {
  changeSubagentDraft,
  steerSubagent,
  stopSubagent,
  subagentDraft,
  subagentNote,
  subagentStopFailure,
  subagentStopping,
  subagentTranscript,
  watchSubagents,
} from "./subagents";
import { setOpen } from "./thread";

const transcript = ["=== Hermes subagent live transcript ===", "goal: Audit host1", "=".repeat(40), "10:00:01 user     | kickoff: Audit host1", "10:00:02 tool     | -> terminal(df -h)", ""].join("\n");

// What the gateway answers each control, as a test sets it.
let interrupt: { result?: unknown; error?: unknown } = { result: { found: true, subagent_id: "sa-1" } };
let steer: { result?: unknown; error?: unknown } = { result: { status: "queued" } };

const gateway = new ScriptedGateway((method, params) => {
  switch (method) {
    case "session.resume":
      return { result: { session_id: "live-s1", stored_session_id: "s1", running: true, info: { title: "Audit", model: "sonnet" }, messages: [] } };
    case "subagent.tail":
      return { result: { subagent_id: (params as { subagent_id: string }).subagent_id, available: true, text: transcript, truncated: false } };
    case "subagent.interrupt":
      return interrupt;
    case "subagent.steer":
      return steer;
    default:
      return { result: {} };
  }
});
gateway.push(gatewayReady(true));
adoptGateway(await GatewayClient.over(gateway), "http://gw", scriptedRest(() => [404, { detail: "Not Found" }]).fetch);
watchSubagents();

const sent = (method: string) => gateway.sent.filter((message) => message.method === method).map((message) => message.params as Record<string, unknown>);
const settle = () => new Promise((resolve) => setTimeout(resolve, 30));
const subagent = (type: string, payload: Record<string, unknown> = {}) =>
  gateway.event(type, "live-s1", { goal: "Audit host1", task_index: 0, task_count: 1, depth: 0, subagent_id: "sa-1", ...payload });

await openConversation({ id: "s1", agent: agentOf(null) });
gateway.event("message.start", "live-s1", { turn_id: "t1" });
gateway.event("tool.start", "live-s1", { tool_id: "d1", name: "delegate_task", args: { goal: "Audit host1" } });
subagent("subagent.start");
await settle();

test("a subagent's transcript is read only while its card is open", async () => {
  expect(sent("subagent.tail")).toEqual([]);
  setOpen("tool:d1", true);
  await settle();
  expect(sent("subagent.tail")).toEqual([{ session_id: "live-s1", subagent_id: "sa-1", profile: "default" }]);
  expect(subagentTranscript("sa-1")?.lines).toEqual(["10:00:01 user     | kickoff: Audit host1", "10:00:02 tool     | -> terminal(df -h)"]);
  setOpen("tool:d1", false);
});

test("a message is handed to the subagent; one refused stays in the field", async () => {
  changeSubagentDraft("sa-1", " Check /var too ");
  await steerSubagent("sa-1");
  expect(sent("subagent.steer")).toEqual([{ session_id: "live-s1", subagent_id: "sa-1", text: "Check /var too", profile: "default" }]);
  expect(subagentNote("sa-1")).toEqual({ text: "It reads it after its current step.", tone: "muted" });
  expect(subagentDraft("sa-1")).toBe("");

  steer = { result: { status: "rejected" } };
  changeSubagentDraft("sa-1", "Stop at /var");
  await steerSubagent("sa-1");
  expect(subagentNote("sa-1")).toEqual({ text: "It no longer takes messages.", tone: "destructive" });
  expect(subagentDraft("sa-1")).toBe("Stop at /var");

  steer = { error: { code: -32601, message: "Method not found" } };
  await steerSubagent("sa-1");
  expect(subagentNote("sa-1")?.text).toBe("Not sent: this gateway cannot message subagents.");
});

test("a stop holds until the subagent ends, and one that found nothing says so", async () => {
  interrupt = { result: { found: false, subagent_id: "sa-1" } };
  await stopSubagent("sa-1");
  expect(subagentStopping("sa-1")).toBe(false);
  expect(subagentStopFailure("sa-1")).toBe("Did not stop: it had already ended.");

  interrupt = { result: { found: true, subagent_id: "sa-1" } };
  await stopSubagent("sa-1");
  expect(sent("subagent.interrupt").at(-1)).toEqual({ session_id: "live-s1", subagent_id: "sa-1", profile: "default" });
  expect(subagentStopping("sa-1")).toBe(true);
  expect(subagentStopFailure("sa-1")).toBe("");
  subagent("subagent.complete", { status: "interrupted" });
  await settle();
  expect(subagentStopping("sa-1")).toBe(false);
});
