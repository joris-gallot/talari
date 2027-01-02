import { expect, test } from "nsh/test";
import { GatewayClient } from "../gateway/client";
import { gatewayReady, ScriptedGateway, scriptedRest } from "../gateway/scripted";
import { sessionPageSize } from "../gateway/rest";
import { adoptGateway } from "./connection";
import { allSessions, archiveSession, findSession, pinnedSessions, refreshSessions, sessionActionError, setSessionPinned } from "./sessions";

// A full first page, then what Hermes adds past it: every pinned row, however old.
const pins = new Set(["old"]);
let patched: [number, unknown] = [200, { ok: true }];
const rest = scriptedRest((method, url) => {
  if (url.includes("/mutation-snapshot")) return [200, { session_id: "x", exists: true, runtime_revision: 1, runtime_generation: 1 }];
  if (method === "PATCH") return patched;
  if (url.includes("archived=only")) return [200, { sessions: [], total: 0 }];
  const recent = Array.from({ length: sessionPageSize }, (_, i) => ({ id: `r${i}`, profile: "work", title: `Recent ${i}`, last_active: 1000 - i, pinned: pins.has(`r${i}`) }));
  const backFilled = [...pins].filter((id) => !id.startsWith("r")).map((id) => ({ id, profile: "work", title: "Old", last_active: 1, pinned: true }));
  return [200, { sessions: [...recent, ...backFilled], total: sessionPageSize + 1 }];
});

const gateway = new ScriptedGateway(() => ({ result: {} }));
gateway.push(gatewayReady(true));
adoptGateway(await GatewayClient.over(gateway), "http://127.0.0.1:9", rest.fetch);

test("a pinned conversation past the first page is listed with the pins, not as a row of the page", async () => {
  await refreshSessions();
  expect(pinnedSessions().map((session) => session.id)).toEqual(["old"]);
  expect(allSessions()).toHaveLength(sessionPageSize);
  expect(findSession("old")?.pinned).toBe(true);
});

test("a conversation pinned shows so at once, its gateway told, and stays pinned as the list is read again", async () => {
  await refreshSessions();
  const pinning = setSessionPinned(findSession("r5")!, true);
  expect(pinnedSessions().map((session) => session.id)).toEqual(["r5", "old"]);
  await pinning;
  expect(rest.sent.filter((request) => request.method === "PATCH").at(-1)?.body).toMatchObject({ pinned: true, profile: "work" });
  pins.add("r5");
  await refreshSessions();
  expect(pinnedSessions().map((session) => session.id)).toEqual(["r5", "old"]);
  await setSessionPinned(findSession("r5")!, false);
  pins.delete("r5");
  expect(pinnedSessions().map((session) => session.id)).toEqual(["old"]);
  expect(findSession("r5")?.pinned).toBe(false);
});

test("a pin refused goes back and says why", async () => {
  await refreshSessions();
  patched = [409, { detail: "revision_conflict" }];
  await setSessionPinned(findSession("r7")!, true);
  expect(pinnedSessions().map((session) => session.id)).toEqual(["old"]);
  expect(findSession("r7")?.pinned).toBe(false);
  expect(sessionActionError()).toBe("Could not pin “Recent 7”: it changed elsewhere, try again");
  patched = [200, { ok: true }];
});

test("archiving a pinned conversation takes it out of the pins", async () => {
  await refreshSessions();
  await archiveSession(findSession("old")!);
  expect(pinnedSessions()).toEqual([]);
  expect(rest.sent.filter((request) => request.method === "PATCH").at(-1)?.body).toMatchObject({ archived: true, pinned: false });
});
