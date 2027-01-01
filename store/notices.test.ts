import { expect, test } from "nsh/test";
import { GatewayClient } from "../gateway/client";
import { gatewayReady, ScriptedGateway } from "../gateway/scripted";
import { openConversation } from "./chat";
import { adoptGateway, agentOf } from "./connection";
import { dismissNotice, openNotices } from "./notices";

const gateway = new ScriptedGateway((method) => {
  if (method === "session.resume") return { result: { session_id: "live-n1", stored_session_id: "n1", running: false, info: { title: "Notices" }, messages: [] } };
  return { result: {} };
});
gateway.push(gatewayReady(true));
adoptGateway(await GatewayClient.over(gateway), "http://127.0.0.1:9");
await openConversation({ id: "n1", agent: agentOf(null) });

const shown = () => openNotices().map((notice) => notice.text);
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

test("the open conversation's notices show, replaced by key, and another conversation's do not", async () => {
  gateway.event("notification.show", "live-n1", { text: "Memory provider down", level: "warn", kind: "sticky", key: "mem" });
  gateway.event("notification.show", "live-other", { text: "Elsewhere", level: "info", kind: "sticky", key: "x" });
  gateway.event("notification.show", "live-n1", { text: "Credits low", level: "warn", kind: "sticky", key: "credits" });
  gateway.event("notification.show", "live-n1", { text: "Memory provider back", level: "success", kind: "sticky", key: "mem" });
  await settle();
  expect(shown()).toEqual(["Credits low", "Memory provider back"]);
  dismissNotice("credits");
  expect(shown()).toEqual(["Memory provider back"]);
});

test("a notice goes after its time, or as Hermes withdraws it, for its session or everywhere", async () => {
  gateway.event("notification.show", "live-n1", { text: "Brief", kind: "ttl", ttl_ms: 30, key: "brief" });
  gateway.event("notification.show", "live-n1", { text: "Account", kind: "sticky", key: "account" });
  await settle();
  expect(shown()).toContain("Brief");
  await new Promise((resolve) => setTimeout(resolve, 60));
  expect(shown()).not.toContain("Brief");
  gateway.event("notification.clear", "live-other", { key: "account", scope: "session" });
  await settle();
  expect(shown()).toContain("Account");
  gateway.event("notification.clear", "live-other", { key: "account", scope: "account" });
  await settle();
  expect(shown()).not.toContain("Account");
});

test("another gateway's notices stay its own: not shown for a session id it shares, nor withdrawn by its account-wide clear", async () => {
  const other = new ScriptedGateway(() => ({ result: {} }));
  other.push(gatewayReady(true));
  adoptGateway(await GatewayClient.over(other), "http://127.0.0.1:8");
  gateway.event("notification.show", "live-n1", { text: "Here", kind: "sticky", key: "here" });
  other.event("notification.show", "live-n1", { text: "On the other gateway", kind: "sticky", key: "there" });
  await settle();
  expect(shown()).toContain("Here");
  expect(shown()).not.toContain("On the other gateway");
  other.event("notification.clear", "live-n1", { key: "here", scope: "account" });
  await settle();
  expect(shown()).toContain("Here");
});
