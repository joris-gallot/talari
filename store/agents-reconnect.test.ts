import { expect, test } from "nsh/test";
import { GatewayClient } from "../gateway/client";
import { gatewayReady, ScriptedGateway, scriptedRest } from "../gateway/scripted";
import { agentSoul, editSoul, loadSoul } from "./agents";
import { adoptGateway, agentOf } from "./connection";
import { hubDetail, loadHubDetail } from "./hub";
import { agentTools, loadTools } from "./tools";

const docker = { name: "docker", description: "Run containers.", source: "official", identifier: "official/devops/docker", trust_level: "builtin", tags: [] };
let soul = "Be brief.";
let describes = 0;
let previews = 0;
const rest = scriptedRest((_method, url) => {
  if (url.includes("/hub/preview")) {
    previews++;
    return [200, { ...docker, skill_md: "# Docker" }];
  }
  return [200, {}];
});

/** Connects a new socket to the same gateway, as a reconnection does. */
async function connect() {
  const gateway = new ScriptedGateway((method) => {
    if (method === "profiles.describe") {
      describes++;
      return { result: { name: "work", soul, skills: [{ name: "pdf", enabled: true }], toolsets: [], mcp_servers: [] } };
    }
    return { result: {} };
  });
  gateway.push(gatewayReady(true));
  adoptGateway(await GatewayClient.over(gateway), "http://127.0.0.1:9", rest.fetch);
  // The handshake's end, which the stores hear as a reconnection.
  await new Promise((resolve) => setTimeout(resolve, 10));
}

await connect();

test("Agent Settings keeps what it shows through a reconnection, and reads it again when next shown", async () => {
  await loadTools(agentOf("work"));
  await loadSoul(agentOf("work"));
  await loadHubDetail(agentOf("work"), docker.identifier);
  expect([agentTools(agentOf("work"))?.state, agentSoul(agentOf("work"))?.state, hubDetail(agentOf("work"), docker.identifier)?.preview.state]).toEqual(["ready", "ready", "ready"]);

  soul = "Be thorough.";
  await connect();
  // Still on screen: the views read once, as they open, and would show their placeholder until opened again.
  expect([agentTools(agentOf("work"))?.state, agentSoul(agentOf("work"))?.state, hubDetail(agentOf("work"), docker.identifier)?.preview.state]).toEqual(["ready", "ready", "ready"]);
  expect(agentSoul(agentOf("work"))?.draft).toBe("Be brief.");

  const [reads, shown] = [describes, previews];
  await loadTools(agentOf("work"));
  await loadSoul(agentOf("work"));
  await loadHubDetail(agentOf("work"), docker.identifier);
  expect([describes - reads, previews - shown]).toEqual([2, 1]);
  expect(agentSoul(agentOf("work"))?.draft).toBe("Be thorough.");
});

test("a personality typed into as it is read again keeps the edit, and offers the gateway's text", async () => {
  await loadSoul(agentOf("work"));
  soul = "Be curious.";
  await connect();
  const reading = loadSoul(agentOf("work"));
  editSoul(agentOf("work"), "Be kind.");
  await reading;
  expect(agentSoul(agentOf("work"))).toMatchObject({ draft: "Be kind.", theirs: "Be curious." });
});
