import { expect, test } from "nsh/test";
import { GatewayClient } from "../gateway/client";
import { gatewayReady, ScriptedGateway } from "../gateway/scripted";
import { openConversation } from "./chat";
import { adoptGateway, agentOf } from "./connection";
import { controlFailure, openControls, runControl, watchControls } from "./controls";

const snapshot = (status: string) => ({ goal: { title: "Ship the release", status, turns_used: 1, max_turns: 20, subgoals: [], gates: [], contract: {} }, loop: null, heartbeat: null, revision: status, updated_at: 0 });
let release: () => void = () => {};
let readAnswer: Record<string, unknown> = snapshot("active");
const gateway = new ScriptedGateway(async (method, params) => {
  if (method === "session.resume") return { result: { session_id: "live-c1", stored_session_id: "c1", running: false, info: { title: "Goal" }, messages: [] } };
  if (method === "session.control.read") {
    const answer = readAnswer;
    await new Promise<void>((resolve) => (release = resolve));
    return { result: { control: answer } };
  }
  if (method === "session.control") {
    const action = (params as { action: string }).action;
    if (action === "goal.clear") return { error: { code: 4004, message: "Goal could not be cleared" } };
    if (action === "goal.resume") return { result: { control: snapshot("active"), dispatch: { type: "send", output: null, notice: null, message: "Ship the release", display: null }, goal_resume: "tok" } };
    return { result: { control: snapshot("paused"), dispatch: { type: "exec", output: "Goal paused", notice: null, message: null, display: null } } };
  }
  if (method === "session.create") return { result: { session_id: "live-c1" } };
  if (method === "prompt.submit") return { result: { status: "accepted", admission_id: "a1" } };
  return { result: {} };
});
gateway.push(gatewayReady(true));
adoptGateway(await GatewayClient.over(gateway), "http://127.0.0.1:9");
watchControls();
await openConversation({ id: "c1", agent: agentOf(null) });

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

test("the open conversation's controls are read as it runs live, and an update sent meanwhile wins over the read", async () => {
  await settle();
  gateway.event("session.control.update", "live-c1", { control: snapshot("paused") });
  await settle();
  release();
  await settle();
  expect(openControls().goal?.state).toBe("paused");
  gateway.event("session.control.update", "live-c1", { control: { ...snapshot("active"), goal: null } });
  await settle();
  expect(openControls().goal).toBe(null);
});

test("an action takes the controls it answers; a goal resumed sends its prompt with its token; a refusal says why", async () => {
  gateway.event("session.control.update", "live-c1", { control: snapshot("active") });
  await runControl("goal.pause");
  expect(openControls().goal?.state).toBe("paused");
  await runControl("goal.resume");
  await settle();
  const submit = gateway.sent.find((m) => m.method === "prompt.submit")?.params as Record<string, unknown> | undefined;
  expect([submit?.text, submit?.goal_resume]).toEqual(["Ship the release", "tok"]);
  await runControl("goal.clear");
  expect(controlFailure()).toBe("Goal could not be cleared");
});

test("another gateway's update for a session id it shares leaves the open conversation's controls alone", async () => {
  gateway.event("session.control.update", "live-c1", { control: snapshot("active") });
  const other = new ScriptedGateway(() => ({ result: {} }));
  other.push(gatewayReady(true));
  adoptGateway(await GatewayClient.over(other), "http://127.0.0.1:8");
  other.event("session.control.update", "live-c1", { control: snapshot("paused") });
  await settle();
  expect(openControls().goal?.state).toBe("active");
});
