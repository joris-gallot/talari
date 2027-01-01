import { expect, test } from "nsh/test";
import { GatewayClient } from "../gateway/client";
import { gatewayReady, ScriptedGateway, scriptedRest } from "../gateway/scripted";
import { adoptGateway, agentOf } from "./connection";
import { agentUsage, loadUsage } from "./usage";

let down = true;
const rest = scriptedRest((_method, url) => {
  if (!url.includes("/api/analytics/")) return [200, { sessions: [], total: 0 }];
  return down ? [503, {}] : [200, { totals: { total_sessions: url.includes("days=7&") ? 2 : 9 } }];
});
const gateway = new ScriptedGateway(() => ({ result: {} }));
gateway.push(gatewayReady(false));
adoptGateway(await GatewayClient.over(gateway), "http://127.0.0.1:9", rest.fetch);

const reads = () => rest.sent.filter((r) => r.url.includes("/api/analytics/")).map((r) => r.url.replace("http://127.0.0.1:9", ""));

test("each period of an agent's usage is read once, a failed one again", async () => {
  await loadUsage(agentOf("work"), 30);
  expect(agentUsage(agentOf("work"), 30)?.state).toBe("failed");
  down = false;
  await loadUsage(agentOf("work"), 30);
  await loadUsage(agentOf("work"), 7);
  await loadUsage(agentOf("work"), 30);
  expect(agentUsage(agentOf("work"), 7)?.state).toBe("ready");
  expect(agentUsage(agentOf("work"), 30)?.state).toBe("ready");
  expect(reads()).toEqual(["/api/analytics/usage?days=30&profile=work", "/api/analytics/usage?days=30&profile=work", "/api/analytics/usage?days=7&profile=work"]);
});
