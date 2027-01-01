import { expect, test } from "nsh/test";
import { GatewayClient } from "../gateway/client";
import { gatewayReady, ScriptedGateway, scriptedRest } from "../gateway/scripted";
import { openConversation } from "./chat";
import { adoptGateway, agentOf } from "./connection";
import { conversationProcesses, isProcessOpen, readProcesses, stopFailure, stopProcess, toggleProcess } from "./processes";

let running = true;
let kill: { result?: unknown; error?: unknown } = { result: { status: "killed" } };
const gateway = new ScriptedGateway((method) => {
  if (method === "session.resume") return { result: { session_id: "live-s1", stored_session_id: "s1", running: false, info: { title: "One" }, messages: [] } };
  if (method === "process.list")
    return {
      result: {
        processes: [{ session_id: "proc_a", command: "npm run dev", uptime_seconds: 5, ...(running ? { status: "running" } : { status: "exited", exit_code: -15, completion_reason: "killed" }) }],
      },
    };
  if (method === "process.kill") {
    running = false;
    return kill;
  }
  return { result: {} };
});
gateway.push(gatewayReady(true));
adoptGateway(await GatewayClient.over(gateway), "http://gw", scriptedRest(() => [404, { detail: "Not Found" }]).fetch);

test("the open conversation's processes are read for its live session; one stopped reads stopped, a stop refused says why", async () => {
  expect(conversationProcesses()).toBeNull();
  await openConversation({ id: "s1", agent: agentOf(null) });
  await readProcesses();
  const listed = conversationProcesses();
  expect(listed?.state === "ready" ? listed.processes.map((p) => [p.id, p.running]) : listed).toEqual([["proc_a", true]]);
  toggleProcess("proc_a");
  expect(isProcessOpen("proc_a")).toBe(true);

  await stopProcess("proc_a");
  expect(gateway.sent.filter((m) => m.method === "process.kill").map((m) => m.params)).toEqual([{ session_id: "live-s1", process_id: "proc_a", profile: "default" }]);
  const after = conversationProcesses();
  expect(after?.state === "ready" ? after.processes[0]?.stopped : after).toBe(true);
  expect(stopFailure("proc_a")).toBeNull();

  kill = { result: { status: "not_found", error: "No process with ID proc_a" } };
  await stopProcess("proc_a");
  expect(stopFailure("proc_a")).toBe("This process is not there anymore.");
});
