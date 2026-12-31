import { expect, test } from "nsh/test";
import { GatewayClient } from "../gateway/client";
import type { SessionSnapshot } from "../gateway/protocol";
import { gatewayReady, ScriptedGateway, scriptedRest } from "../gateway/scripted";
import { branchConversation, chatError, chatItems, chatPolicy, currentSessionId, onDraftReturned, openConversation, setChatEffort, setChatModel, undoLastTurn } from "./chat";
import { adoptGateway } from "./connection";

type Mutate = { operation: string; expected_revision: number; expected_generation: number; payload: Record<string, unknown> };

// What each mutation answers, by operation; a function sees how many times that operation was sent.
let answers: Record<string, (count: number) => { result?: unknown; error?: unknown }> = {};
let rows: SessionSnapshot["messages"] = [];
const counts = new Map<string, number>();

const snapshot = (id: string): SessionSnapshot => ({
  session_id: `live-${id}`,
  stored_session_id: id,
  running: false,
  info: { title: `Conversation ${id}`, model: "sonnet", provider: "anthropic" },
  messages: rows,
});

const gateway = new ScriptedGateway((method, params) => {
  if (method === "session.resume") return { result: snapshot((params as { session_id: string }).session_id) };
  if (method === "session.mutate") {
    const { operation } = params as Mutate;
    const count = (counts.get(operation) ?? 0) + 1;
    counts.set(operation, count);
    return answers[operation]?.(count) ?? { result: {} };
  }
  return { result: {} };
});
gateway.push(gatewayReady(true));
const rest = scriptedRest((_, url) =>
  url.includes("/mutation-snapshot") ? [200, { exists: true, runtime_revision: 4, runtime_generation: 2 }] : [404, { detail: "Not Found" }],
);
adoptGateway(await GatewayClient.over(gateway), "http://gw", rest.fetch);

const mutations = () => gateway.sent.filter((m) => m.method === "session.mutate").map((m) => m.params as Mutate);

function reset() {
  answers = {};
  rows = [];
  counts.clear();
  gateway.sent.length = 0;
}

test("a model pick is fenced on the revision read, shown at once, and kept as picked while the gateway defers it", async () => {
  reset();
  await openConversation({ id: "s1", profile: null });
  answers.model = () => ({ result: { status: "deferred" } });
  expect(await setChatModel("opus", "anthropic")).toEqual({ kind: "applied" });
  expect(mutations()[0]).toMatchObject({ operation: "model", expected_revision: 4, expected_generation: 2, payload: { model: "opus", provider: "anthropic" } });
  expect(chatPolicy()).toMatchObject({ model: "opus", provider: "anthropic" });
});

test("a pick the gateway asks to confirm goes back to what was shown, with its token", async () => {
  reset();
  await openConversation({ id: "s1", profile: null });
  answers.model = () => ({ result: { status: "confirmation_required", confirm: "tok", confirm_message: "It costs more." } });
  expect(await setChatModel("opus", "anthropic")).toEqual({ kind: "confirm", token: "tok", message: "It costs more." });
  expect(chatPolicy().model).toBe("sonnet");
});

test("a change refused for a moved revision is sent again once on the revision the refusal names", async () => {
  reset();
  await openConversation({ id: "s1", profile: null });
  answers.reasoning = (count) =>
    count === 1
      ? { error: { code: 4009, message: "revision conflict", data: { reason: "revision_conflict", revision: 9, execution_generation: 3 } } }
      : { result: { status: "applied" } };
  expect(await setChatEffort("high")).toEqual({ kind: "applied" });
  expect(mutations().map((m) => [m.expected_revision, m.expected_generation])).toEqual([
    [4, 2],
    [9, 3],
  ]);
  expect(chatPolicy().effort).toBe("high");
});

test("a refused pick says why and leaves the policy as it was", async () => {
  reset();
  await openConversation({ id: "s1", profile: null });
  answers.reasoning = () => ({ error: { code: 4000, message: "unknown effort" } });
  expect(await setChatEffort("extreme")).toEqual({ kind: "failed" });
  expect(chatError()).toBe("The reasoning effort was not changed: unknown effort");
  expect(chatPolicy().effort).toBe(null);
});

test("undoing the last turn rewinds to its stored row and gives its text back to the composer", async () => {
  reset();
  rows = [
    { role: "user", text: "First", row_id: 1 },
    { role: "assistant", text: "One", row_id: 2 },
    { role: "user", text: "Second", row_id: 3 },
    { role: "assistant", text: "Two", row_id: 4 },
  ];
  await openConversation({ id: "s1", profile: null });
  const returned: string[] = [];
  const stop = onDraftReturned((text) => returned.push(text));
  answers.rewind = () => {
    rows = rows!.slice(0, 2);
    return { result: { rewound_count: 2, target_message: { content: "Second" } } };
  };
  expect(await undoLastTurn()).toBe(true);
  stop();
  expect(mutations()[0]).toMatchObject({ operation: "rewind", payload: { target_message_id: 3 } });
  expect(returned).toEqual(["Second"]);
  expect(chatItems().filter((item) => item.kind === "user").map((item) => (item.kind === "user" ? item.text : ""))).toEqual(["First"]);
});

test("a branch opens the conversation the gateway made, and a busy one says to wait for the turn", async () => {
  reset();
  await openConversation({ id: "s1", profile: null });
  answers.branch = () => ({ result: { branched_session_id: "s2" } });
  expect(await branchConversation(null)).toBe(true);
  expect(currentSessionId()).toBe("s2");
  expect(mutations()[0]).toMatchObject({ operation: "branch", payload: {} });

  answers.branch = () => ({ error: { code: 4009, message: "session busy", data: { reason: "session_busy" } } });
  expect(await branchConversation(2)).toBe(false);
  expect(chatError()).toMatch(/is still on this turn: branch from it once it ends\.$/);
});
