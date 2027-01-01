import { expect, test } from "nsh/test";
import { decodeEvent } from "./events";

test("the envelope keeps its session and generation, and drops what is not one", () => {
  expect(decodeEvent({ type: "message.delta", session_id: "s1", execution_generation: 4, payload: { text: "Hi", turn_id: "t1" } })).toEqual({
    sessionId: "s1",
    generation: 4,
    type: "message.delta",
    turnId: "t1",
    text: "Hi",
  });
  expect(decodeEvent({ type: "message.delta", session_id: "", execution_generation: "4", payload: "oops" })).toEqual({ type: "message.delta", turnId: "", text: "" });
});

test("fields of the wrong kind take their defaults", () => {
  expect(decodeEvent({ type: "tool.complete", payload: { tool_id: 7, summary: null, duration_s: "2" } })).toEqual({
    type: "tool.complete",
    toolId: "",
    summary: "",
    durationS: null,
    input: "",
    output: "",
    failure: null,
    diff: [],
    subagents: [],
    delegationId: "",
  });
  expect(decodeEvent({ type: "message.start", payload: { user_text: "Look", user_attachment_refs: ["a.png", 3, null] } })).toMatchObject({ attachmentRefs: ["a.png"] });
});

test("a call's progress is a percent when the server knows its total", () => {
  const progress = (payload: Record<string, unknown>) => decodeEvent({ type: "tool.progress", payload: { tool_id: "c1", ...payload } });
  expect(progress({ progress: 3, total: 12, percent: 25, message: " Indexing " })).toEqual({ type: "tool.progress", toolId: "c1", percent: 25, message: "Indexing" });
  expect(progress({ progress: 3, total: 4 })).toMatchObject({ percent: 75 });
  expect(progress({ progress: 3 })).toMatchObject({ percent: null, message: "" });
  expect(progress({ percent: 140 })).toMatchObject({ percent: 100 });
});

test("sessions.changed names the agents whose conversations moved, or none for all of them", () => {
  const changed = (payload: Record<string, unknown>) => decodeEvent({ type: "sessions.changed", payload });
  expect(changed({ profiles: ["work"], changes: [{ profile: "work", seq: 3 }, { profile: "research", seq: 1 }] })).toEqual({
    type: "sessions.changed",
    profiles: ["work", "research"],
  });
  expect(changed({ profiles: ["work"], full_refresh: true })).toEqual({ type: "sessions.changed", profiles: null });
  expect(changed({})).toEqual({ type: "sessions.changed", profiles: null });
  expect(decodeEvent({ type: "cron.changed", payload: {} })).toEqual({ type: "cron.changed" });
});

test("thinking deltas are not reasoning: Hermes' waiting faces say no wait, a wait it explains does", () => {
  expect(decodeEvent({ type: "thinking.delta", payload: { text: "(¬_¬) pondering..." } })).toEqual({ type: "thinking.delta", wait: null });
  expect(decodeEvent({ type: "thinking.delta", payload: { text: "\u2699 processing prompt" } })).toEqual({ type: "thinking.delta", wait: "Processing prompt" });
});

test("a turn's end reads its status and the row its answer was stored as", () => {
  expect(decodeEvent({ type: "message.complete", payload: { status: "weird", persisted_turn: { final_assistant_row_id: 12 } } })).toMatchObject({
    status: "complete",
    answerRow: 12,
  });
  expect(decodeEvent({ type: "message.complete", payload: { status: "interrupted", persisted_turn: { final_assistant_row_id: 1.5 } } })).toMatchObject({
    status: "interrupted",
    answerRow: null,
  });
});

test("a prompt waits in its own generation, or the envelope's", () => {
  expect(decodeEvent({ type: "approval.request", execution_generation: 2, payload: { prompt_id: "p", execution_generation: 5 } })).toMatchObject({ promptGeneration: 5 });
  expect(decodeEvent({ type: "clarify.request", execution_generation: 2, payload: { prompt_id: "p" } })).toMatchObject({ promptGeneration: 2 });
  expect("promptGeneration" in decodeEvent({ type: "clarify.request", payload: { prompt_id: "p" } })).toBe(false);
});

test("an approval offers the choices Talari knows, once and deny when none", () => {
  expect(decodeEvent({ type: "approval.request", payload: { choices: ["session", "forever", "deny"] } })).toMatchObject({ choices: ["session", "deny"] });
  expect(decodeEvent({ type: "approval.request", payload: { choices: "once" } })).toMatchObject({ choices: ["once", "deny"] });
});

test("a question drops blank choices, and is multiple choice only with some", () => {
  expect(decodeEvent({ type: "clarify.request", payload: { question: "Which?", choices: ["a", " ", 2], multi_select: true } })).toMatchObject({ choices: ["a"], multiSelect: true });
  expect(decodeEvent({ type: "clarify.request", payload: { question: "Which?", multi_select: true } })).toMatchObject({ choices: [], multiSelect: false });
});

test("a plan, a title and usage are read or left null", () => {
  expect(decodeEvent({ type: "todo.updated", payload: { todos: [{ id: "1", content: "Ship", status: "pending" }], revision: 1 } })).toMatchObject({
    plan: { revision: 1, tasks: [{ id: "1", content: "Ship", status: "pending", depth: 0 }] },
  });
  expect(decodeEvent({ type: "todo.updated", payload: { todos: [], revision: 0 } })).toMatchObject({ plan: null });
  expect(decodeEvent({ type: "session.title", payload: { title: 3 } })).toMatchObject({ title: null });
  expect(decodeEvent({ type: "session.usage", payload: {} })).toMatchObject({ usage: null });
});

test("other types keep only their name", () => {
  expect(decodeEvent({ type: "subagent.spawned", session_id: "s1", payload: { id: "x" } })).toEqual({ sessionId: "s1", type: "other", name: "subagent.spawned" });
  expect(decodeEvent({ type: "subagent.progress", payload: { goal: "x" } })).toEqual({ type: "other", name: "subagent.progress" });
  expect(decodeEvent({})).toEqual({ type: "other", name: "" });
});

test("a skin change names its profile when the gateway tags one", () => {
  const skin = { name: "slate", colors: { ui_accent: "#7eb8f6" } };
  expect(decodeEvent({ type: "skin.changed", payload: { ...skin, profile: "work" } })).toMatchObject({ type: "skin.changed", profile: "work", skin: { name: "slate" } });
  expect(decodeEvent({ type: "skin.changed", payload: skin })).toMatchObject({ profile: null, skin });
});

test("a queued message cancelled before its turn ends no turn, and a replay gap is its own event", () => {
  expect(decodeEvent({ type: "message.complete", session_id: "s1", payload: { text: "", admission_id: "a1", outcome: "cancelled" } })).toEqual({
    sessionId: "s1",
    type: "message.cancelled",
    admissionId: "a1",
    outcome: "cancelled",
  });
  expect(decodeEvent({ type: "message.complete", payload: { turn_id: "t1", status: "complete" } }).type).toBe("message.complete");
  // A turn the session authority ran ends with its admission and outcome, and no turn id.
  const ended = { text: "Which one?", admission_id: "a2", outcome: "completed", status: "complete" };
  expect(decodeEvent({ type: "message.complete", session_id: "s1", payload: ended })).toMatchObject({ type: "message.complete", status: "complete", text: "Which one?" });
  expect(decodeEvent({ type: "session.replay_gap", session_id: "s1", payload: { latest_seq: 9 } })).toEqual({ sessionId: "s1", type: "session.replay_gap" });
});

test("a schedule card names what it asks and its tasks", () => {
  const event = decodeEvent({
    type: "approval.request",
    payload: { prompt_id: "p1", choices: ["once", "deny"], approval_kind: "schedule", jobs: [{ index: 1, name: "Brief", summary: "Every day at 7am" }, { index: "x" }] },
  });
  expect(event).toMatchObject({ approvalKind: "schedule", jobs: [{ index: 1, name: "Brief", summary: "Every day at 7am" }] });
  expect(decodeEvent({ type: "approval.request", payload: { prompt_id: "p2" } })).toMatchObject({ approvalKind: null, jobs: [] });
});

test("Hermes Desktop's pane and preview events name a pane Talari knows, and the preview's address", () => {
  expect(decodeEvent({ type: "pane.reveal", session_id: "s1", payload: { pane: "Review" } })).toEqual({ sessionId: "s1", type: "pane.reveal", pane: "review" });
  expect(decodeEvent({ type: "pane.reveal", payload: { pane: "inspector" } })).toEqual({ type: "other", name: "pane.reveal" });
  expect(decodeEvent({ type: "preview.open", payload: { url: "/srv/app/index.html", label: "App" } })).toEqual({ type: "preview.open", url: "/srv/app/index.html" });
  expect(decodeEvent({ type: "preview.close", payload: {} })).toEqual({ type: "preview.close", url: "" });
});
