import { expect, test } from "nsh/test";
import { GatewayClient } from "../gateway/client";
import { gatewayReady, ScriptedGateway, scriptedRest } from "../gateway/scripted";
import { changesFailure, changesOf, diffOf, panelRepository, readChanges, readDiff, readPanelRepository } from "./changes";
import { adoptGateway } from "./connection";
import { panelFolder, readPanelFolder } from "./files";

let listDown = true;
const rest = scriptedRest((_method, url) => {
  if (url.includes("/api/fs/default-cwd")) return [200, { cwd: "/opt/data/project/src", branch: "main" }];
  if (url.includes("/api/fs/git-root")) return [200, { root: "/opt/data/project" }];
  if (url.includes("/api/git/review/list"))
    return listDown ? [400, { detail: "git operation failed" }] : [200, { files: [{ path: "src/app.py", added: 2, removed: 1, status: "M" }], base: null }];
  if (url.includes("/api/git/file-diff")) return [200, { diff: "diff --git a/src/app.py b/src/app.py\n" }];
  return [200, { sessions: [], total: 0 }];
});
const gateway = new ScriptedGateway(() => ({ result: {} }));
gateway.push(gatewayReady(false));
adoptGateway(await GatewayClient.over(gateway), "http://127.0.0.1:9", rest.fetch);

const until = async (done: () => boolean) => {
  for (let i = 0; i < 50 && !done(); i++) await new Promise((resolve) => setTimeout(resolve, 0));
};

test("the conversation's folder leads to its repository, whose changes and a file's diff are read, a failure with why", async () => {
  readPanelFolder();
  await until(() => panelFolder()?.state === "ready");
  readPanelRepository();
  await until(() => panelRepository()?.state === "ready");
  expect(panelRepository()).toEqual({ state: "ready", root: "/opt/data/project" });

  await readChanges("/opt/data/project");
  expect(changesOf("/opt/data/project")?.state).toBe("failed");
  expect(changesFailure("/opt/data/project")).toBe("git operation failed");
  listDown = false;
  await readChanges("/opt/data/project");
  expect(changesOf("/opt/data/project")).toEqual({ state: "ready", files: [{ path: "src/app.py", kind: "modified", added: 2, removed: 1 }] });
  expect(changesFailure("/opt/data/project")).toBeNull();

  await readDiff("/opt/data/project", "src/app.py");
  expect(diffOf("/opt/data/project", "src/app.py")).toEqual({ state: "ready", patch: "diff --git a/src/app.py b/src/app.py\n" });
  expect(rest.sent.filter((r) => r.url.includes("/api/git/file-diff")).map((r) => r.url.replace("http://127.0.0.1:9", ""))).toEqual([
    "/api/git/file-diff?path=%2Fopt%2Fdata%2Fproject&file=%2Fopt%2Fdata%2Fproject%2Fsrc%2Fapp.py&profile=default",
  ]);
});
