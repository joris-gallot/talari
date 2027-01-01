import { expect, test } from "nsh/test";
import { GatewayClient } from "../gateway/client";
import { gatewayReady, ScriptedGateway, scriptedRest } from "../gateway/scripted";
import { openConversation } from "./chat";
import { agentCheckpoints, conversationChanges, conversationChangesFailure, readConversationChanges } from "./checkpoints";
import { adoptGateway, agentOf } from "./connection";

let diff: { result?: unknown; error?: unknown } = { result: { enabled: false } };
const gateway = new ScriptedGateway((method) => {
  if (method === "session.resume") return { result: { session_id: "live-s1", stored_session_id: "s1", running: false, info: { title: "One" }, messages: [] } };
  if (method === "rollback.session_diff") return diff;
  return { result: {} };
});
gateway.push(gatewayReady(true));
const rest = scriptedRest((method, url) => {
  if (!url.includes("/api/config")) return [200, { sessions: [], total: 0 }];
  return method === "GET" ? [200, { checkpoints: { enabled: false, max_snapshots: 20 } }] : [200, { ok: true }];
});
adoptGateway(await GatewayClient.over(gateway), "http://127.0.0.1:9", rest.fetch);

const changes = () => {
  const read = conversationChanges();
  return read?.state === "ready" ? read.changes : read;
};

test("what the open conversation's agent changed is read for its live session: off, its files, and what shows stays when a read over it fails", async () => {
  expect(conversationChanges()).toBeNull();
  await openConversation({ id: "s1", agent: agentOf(null) });
  await readConversationChanges();
  expect(changes()).toEqual({ state: "off" });
  expect(gateway.sent.filter((m) => m.method === "rollback.session_diff").map((m) => m.params)).toEqual([{ session_id: "live-s1", profile: "default" }]);

  diff = { result: { enabled: true, success: true, diff: "diff --git a/a.md b/a.md\n--- a/a.md\n+++ b/a.md\n@@ -1 +1 @@\n-x\n+y", diff_lines: 6 } };
  await readConversationChanges(true);
  const read = changes();
  expect(read && "state" in read && read.state === "read" ? read.files.map((file) => [file.path, file.added, file.removed]) : read).toEqual([["a.md", 1, 1]]);

  diff = { error: { code: -32000, message: "session not found" } };
  await readConversationChanges(true);
  // What shows stays when a read over it fails, as in the other views.
  expect(changes()).toMatchObject({ state: "read" });
  expect(conversationChangesFailure()).toBeNull();
});

test("an agent's checkpoints switch reads its config and writes `checkpoints.enabled`", async () => {
  await agentCheckpoints.load(agentOf("work"));
  expect(agentCheckpoints.of(agentOf("work"))).toEqual({ state: "ready", on: false });
  expect(await agentCheckpoints.set(agentOf("work"), true)).toBeNull();
  expect(rest.sent.at(-1)).toMatchObject({ method: "PUT", url: "http://127.0.0.1:9/api/config?profile=work", body: { config: { checkpoints: { enabled: true } } } });
  expect(agentCheckpoints.of(agentOf("work"))).toEqual({ state: "ready", on: true });
});
