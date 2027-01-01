import { expect, test } from "nsh/test";
import { GatewayClient } from "../gateway/client";
import { gatewayReady, ScriptedGateway, scriptedRest } from "../gateway/scripted";
import { adoptGateway, agentOf } from "./connection";
import { hubJob, hubShelf, installHubSkill, loadHub } from "./hub";

const docker = "official/devops/docker";
let installed: Record<string, { name: string }> = {};
let installs = 0;
const rest = scriptedRest((method, url) => {
  if (url.includes("/hub/sources")) return [200, { featured: [], installed }];
  if (url.includes("/hub/official")) return [200, { skills: [] }];
  if (method === "POST" && url.includes("/hub/install")) return [200, { name: `skills-install-docker-${++installs}` }];
  // The gateway restarted: it keeps its actions in memory.
  if (url.includes("/api/actions/")) return [404, { detail: "Unknown action" }];
  return [200, { sessions: [], total: 0 }];
});
const gateway = new ScriptedGateway(() => ({ result: {} }));
gateway.push(gatewayReady(false));
adoptGateway(await GatewayClient.over(gateway), "http://127.0.0.1:9", rest.fetch);

test("an install the gateway lost is judged by what the agent has now", async () => {
  await loadHub(agentOf("work"));
  expect(hubShelf(agentOf("work"))?.state).toBe("ready");
  await installHubSkill(agentOf("work"), docker, "docker");
  expect(hubJob(agentOf("work"), docker)).toMatchObject({ running: false, error: "The gateway restarted meanwhile. Hermes did not install it." });

  installed = { [docker]: { name: "docker" } };
  await installHubSkill(agentOf("work"), docker, "docker");
  expect(hubJob(agentOf("work"), docker)).toBe(null);
  expect(hubShelf(agentOf("work"))?.installed).toEqual({ [docker]: "docker" });
});
