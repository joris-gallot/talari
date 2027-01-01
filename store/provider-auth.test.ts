import { expect, test } from "nsh/test";
import { GatewayClient } from "../gateway/client";
import { gatewayReady, ScriptedGateway } from "../gateway/scripted";
import { openConversation } from "./chat";
import { adoptGateway, agentOf } from "./connection";
import { checkSignIn, dismissSignIn, openSignIns, signInFailure, watchSignIns } from "./provider-auth";

const stale = { provider: "openai-codex", provider_label: "ChatGPT or Codex Subscription", status: "stale", reason: "refresh_rejected", cli_command: "hermes auth add openai-codex --type oauth", checked_at: 1 };
let listed: unknown[] = [];
let refresh: { result?: unknown; error?: unknown } = { result: { health: { ...stale, status: "absent" } } };
const gateway = new ScriptedGateway((method) => {
  if (method === "session.resume") return { result: { session_id: "live-p1", stored_session_id: "p1", running: false, info: { title: "Auth" }, messages: [] } };
  if (method === "provider.auth.status") return { result: { providers: listed } };
  if (method === "provider.auth.refresh") return refresh;
  return { result: {} };
});
gateway.push(gatewayReady(true));
adoptGateway(await GatewayClient.over(gateway), "http://127.0.0.1:9");
watchSignIns();
await openConversation({ id: "p1", agent: agentOf(null) });

const settle = (ms = 20) => new Promise((resolve) => setTimeout(resolve, ms));
const shown = () => openSignIns().map((signIn) => `${signIn.provider} ${signIn.status}`);

test("a sign-in Hermes says expired shows for its agent, goes once back, and stays closed once dismissed until it changes", async () => {
  await settle();
  expect(shown()).toEqual([]);
  listed = [stale];
  gateway.event("provider.auth.changed", "", stale);
  await settle();
  expect(shown()).toEqual(["openai-codex stale"]);
  // Another agent's does not show here.
  gateway.event("provider.auth.changed", "", { ...stale, provider: "nous", profile: "work" });
  await settle(400);
  expect(shown()).toEqual(["openai-codex stale"]);
  dismissSignIn(openSignIns()[0]!);
  expect(shown()).toEqual([]);
  gateway.event("provider.auth.changed", "", { ...stale, reason: "api_rejected_401" });
  await settle();
  expect(shown()).toEqual(["openai-codex stale"]);
});

test("Check Again takes what Hermes found; a refusal says why", async () => {
  refresh = { error: { code: 5410, message: "Auth store is locked" } };
  await checkSignIn("openai-codex");
  expect(signInFailure()).toBe("Auth store is locked");
  refresh = { result: { health: { ...stale, status: "absent" } } };
  listed = [];
  await checkSignIn("openai-codex");
  expect(shown()).toEqual([]);
  expect(signInFailure()).toBe(null);
});
