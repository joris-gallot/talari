import { expect, test } from "nsh/test";
import { GatewayClient } from "../gateway/client";
import { gatewayReady, ScriptedGateway, scriptedRest } from "../gateway/scripted";
import { openConversation } from "./chat";
import { adoptGateway, agentOf } from "./connection";
import { compareVersion, fileVersions, readFileVersions, restoreNotice, restoreVersion, versionComparison } from "./versions";

const path = "/work/notes.md";
let disk = "h-now";
let restored: { ok: boolean; error?: string } = { ok: true };
const gateway = new ScriptedGateway((method, params) => {
  if (method === "session.resume") return { result: { session_id: "live-s1", stored_session_id: "s1", running: false, info: { title: "One" }, messages: [] } };
  if (method === "rollback.file_history") {
    const history = { enabled: true, current_hash: disk, versions: [{ hash: "v2", timestamp: 1_700_000_000, reason: "before patch" }, { hash: "v1", timestamp: 1_699_999_000, reason: "before terminal: sed -i s/a/b/ notes.md" }] };
    return { result: (params as { hash?: string }).hash ? { ...history, preview: { text: "old\n", diff: "--- a/notes.md\n+++ b/notes.md\n@@ -1 +1 @@\n-new\n+old\n" } } : history };
  }
  if (method === "rollback.file_restore") return { result: restored };
  return { result: {} };
});
gateway.push(gatewayReady(true));
adoptGateway(await GatewayClient.over(gateway), "http://127.0.0.1:9", scriptedRest(() => [200, { sessions: [], total: 0 }]).fetch);
await openConversation({ id: "s1", agent: agentOf(null) });

const history = () => {
  const read = fileVersions(path);
  return read?.state === "ready" ? read.history : read;
};

test("a file's versions are read for the conversation's live session, in words, and one compared with the file", async () => {
  await readFileVersions(path);
  expect(history()).toEqual({
    state: "read",
    currentHash: "h-now",
    current: null,
    preview: null,
    versions: [
      { hash: "v2", at: 1_700_000_000_000, reason: "Before an edit" },
      { hash: "v1", at: 1_699_999_000_000, reason: "Before the command sed -i s/a/b/ notes.md" },
    ],
  });
  await compareVersion(path, "v1");
  const compared = versionComparison(path, "v1");
  expect(compared?.state === "ready" && compared.history.state === "read" ? compared.history.preview : compared).toMatchObject({ kind: "diff" });
  expect(gateway.sent.filter((m) => m.method === "rollback.file_history").map((m) => m.params)).toEqual([
    { session_id: "live-s1", path, profile: "default" },
    { session_id: "live-s1", path, hash: "v1", profile: "default" },
  ]);
});

test("a restore sends the digest compared, and says whether the file was restored, changed since, or refused", async () => {
  await restoreVersion(path, "v1", "h-now", "Today at 9:00:00 AM");
  expect(gateway.sent.filter((m) => m.method === "rollback.file_restore").at(-1)?.params).toEqual({ session_id: "live-s1", path, hash: "v1", current_hash: "h-now", profile: "default" });
  expect(restoreNotice(path)?.kind).toBe("restored");
  // Its comparisons are read again: a restore can rename every version.
  expect(versionComparison(path, "v1")).toBeNull();

  restored = { ok: false, error: "The file changed on disk since you opened this version. Compare it again." };
  disk = "h-later";
  await restoreVersion(path, "v1", "h-now", "Today at 9:00:00 AM");
  expect(restoreNotice(path)?.kind).toBe("conflict");

  restored = { ok: false, error: "Checkpoints are off for this session." };
  await restoreVersion(path, "v1", "h-later", "Today at 9:00:00 AM");
  expect(restoreNotice(path)).toEqual({ kind: "failed", text: "The file was not restored: Checkpoints are off for this session." });
});
