import { expect, test } from "nsh/test";
import { GatewayClient } from "../gateway/client";
import type { InboxRun } from "../gateway/inbox";
import { gatewayReady, ScriptedGateway } from "../gateway/scripted";
import { adoptGateway } from "./connection";
import { inboxRun, inboxRunGoing, inboxRuns, onInboxRunEnded, refreshInbox, setInboxRead } from "./inbox";

type Reply = { result?: unknown; error?: unknown };

const item = (session_id: string, delivered_at: number, more: Record<string, unknown> = {}) => ({
  session_id,
  job_id: "brief",
  job_name: "Morning brief",
  delivered_at,
  preview: "",
  unread: false,
  running: false,
  ...more,
});

let items = [item("c1", 100, { unread: true }), item("c3", 300, { running: true }), item("c2", 200)];
let answer: (method: string, params: unknown) => Reply = (method) => (method === "inbox.list" ? { result: { items, unread_count: 1 } } : { result: {} });
const gateway = new ScriptedGateway((method, params) => answer(method, params));
gateway.push(gatewayReady(true));
adoptGateway(await GatewayClient.over(gateway), "http://127.0.0.1:9");

const ended: InboxRun[] = [];
onInboxRunEnded((run) => ended.push(run));
const lists = () => gateway.sent.filter((m) => m.method === "inbox.list").length;

async function waitFor(condition: () => boolean) {
  for (let waited = 0; !condition(); waited += 5) {
    if (waited > 2_000) throw new Error("timed out");
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

test("the first list shows the runs, newest first, and tells of none ending", async () => {
  refreshInbox();
  await waitFor(() => inboxRuns().length === 3);
  expect(inboxRuns().map((run) => run.sessionId)).toEqual(["c3", "c2", "c1"]);
  expect(inboxRunGoing("c3")).toBe(true);
  expect(inboxRunGoing("c1")).toBe(false);
  expect(ended).toEqual([]);
});

test("a run that ends, or lands already done, is told once", async () => {
  items = [item("c4", 400, { unread: true }), item("c1", 100, { unread: true }), item("c3", 300, { unread: true }), item("c2", 200)];
  refreshInbox();
  await waitFor(() => inboxRuns().length === 4);
  expect(ended.map((run) => run.sessionId).sort()).toEqual(["c3", "c4"]);
  const before = lists();
  refreshInbox();
  await waitFor(() => lists() === before + 1);
  await new Promise((resolve) => setTimeout(resolve, 10));
  expect(ended.length).toBe(2);
});

test("marking a run read shows at once, and comes back when the gateway refuses", async () => {
  const run = inboxRun("c1")!;
  await setInboxRead(run, true);
  expect(inboxRun("c1")?.unread).toBe(false);
  expect(gateway.sent.at(-1)).toMatchObject({ method: "inbox.read", params: { session_id: "c1", read: true } });
  answer = (method) => (method === "inbox.read" ? { error: { code: 5000, message: "nope" } } : { result: { items, unread_count: 1 } });
  const marking = setInboxRead(inboxRun("c4")!, true);
  expect(inboxRun("c4")?.unread).toBe(false);
  await marking;
  expect(inboxRun("c4")?.unread).toBe(true);
});

test("a gateway without an inbox is asked once", async () => {
  answer = () => ({ error: { code: -32601, message: "Method not found" } });
  const before = lists();
  refreshInbox();
  await waitFor(() => lists() === before + 1);
  await new Promise((resolve) => setTimeout(resolve, 10));
  refreshInbox();
  await new Promise((resolve) => setTimeout(resolve, 10));
  expect(lists()).toBe(before + 1);
  expect(inboxRuns().length).toBe(4);
});

test("a gateway without an inbox is asked again once it reconnects: its Hermes may have been updated", async () => {
  answer = (method) => (method === "inbox.list" ? { result: { items, unread_count: 1 } } : { result: {} });
  const again = new ScriptedGateway((method, params) => answer(method, params));
  again.push(gatewayReady(true));
  adoptGateway(await GatewayClient.over(again), "http://127.0.0.1:9");
  refreshInbox();
  await waitFor(() => again.sent.some((m) => m.method === "inbox.list"));
});
