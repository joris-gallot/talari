import { expect, test } from "nsh/test";
import { GatewayClient } from "../gateway/client";
import { gatewayReady, ScriptedGateway, scriptedRest } from "../gateway/scripted";
import { adoptGateway } from "./connection";
import { findSession, refreshSessions, sessionActionError, setSessionRead } from "./sessions";

let unread = true;
// A list read held back until the test lets it answer.
let holdList: Promise<void> | null = null;
let patched: [number, unknown] = [200, { ok: true }];
const rest = scriptedRest(async (method, url) => {
  if (url.includes("/mutation-snapshot")) return [200, { session_id: "s1", exists: true, runtime_revision: 1, runtime_generation: 1 }];
  if (method === "PATCH") return patched;
  if (url.includes("archived=only")) return [200, { sessions: [], total: 0 }];
  const row = { id: "s1", profile: "work", title: "One", last_active: 1, unread, last_read_at: unread ? 0 : 5 };
  if (holdList) await holdList;
  return [200, { sessions: [row], total: 1 }];
});

const gateway = new ScriptedGateway(() => ({ result: {} }));
gateway.push(gatewayReady(true));
adoptGateway(await GatewayClient.over(gateway), "http://127.0.0.1:9", rest.fetch);

test("a conversation marked read shows so at once, its agent's gateway told, and a list read before the mark does not undo it", async () => {
  await refreshSessions();
  expect(findSession("s1")?.unread).toBe(true);
  let answer = () => {};
  holdList = new Promise((resolve) => (answer = resolve));
  const stale = refreshSessions();
  await setSessionRead("s1", true);
  expect(findSession("s1")?.unread).toBe(false);
  expect(rest.sent.find((request) => request.method === "PATCH")?.body).toMatchObject({ unread: false, profile: "work", expected_revision: 1 });
  answer();
  holdList = null;
  await stale;
  expect(findSession("s1")?.unread).toBe(false);
  // A list read after it says what the gateway holds.
  unread = true;
  await refreshSessions();
  expect(findSession("s1")?.unread).toBe(true);
});

test("a mark the user asked for, refused, goes back and says why", async () => {
  unread = true;
  await refreshSessions();
  patched = [409, { detail: "revision_conflict" }];
  await setSessionRead("s1", true, true);
  expect(findSession("s1")?.unread).toBe(true);
  expect(sessionActionError()).toBe("Could not mark as read “One”: it changed elsewhere, try again");
  patched = [200, { ok: true }];
});
