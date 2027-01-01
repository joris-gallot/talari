import { expect, test } from "nsh/test";
import { GatewayClient } from "../gateway/client";
import { gatewayReady, ScriptedGateway, scriptedRest } from "../gateway/scripted";
import { adoptGateway, agentOf } from "./connection";
import { agentVoice, loadVoice, setEdgeVoice } from "./voice";

let refusal: string | null = null;
const rest = scriptedRest((method, url) => {
  if (!url.includes("/api/config")) return [200, { sessions: [], total: 0 }];
  if (method === "GET") return [200, { tts: { provider: "edge", edge: { voice: "fr-FR-DeniseNeural" } } }];
  return refusal ? [400, { detail: refusal }] : [200, { ok: true }];
});
const gateway = new ScriptedGateway(() => ({ result: {} }));
gateway.push(gatewayReady(false));
adoptGateway(await GatewayClient.over(gateway), "http://127.0.0.1:9", rest.fetch);

const edgeVoice = () => {
  const now = agentVoice(agentOf("work"));
  return now?.state === "ready" ? now.voice.edgeVoice : now?.state;
};

test("a voice picked shows at once and is merged into the agent's config", async () => {
  await loadVoice(agentOf("work"));
  expect(edgeVoice()).toBe("fr-FR-DeniseNeural");
  const saving = setEdgeVoice(agentOf("work"), "de-DE-KatjaNeural");
  expect(edgeVoice()).toBe("de-DE-KatjaNeural");
  expect(await saving).toBe(null);
  expect(rest.sent.at(-1)).toMatchObject({ method: "PUT", url: "http://127.0.0.1:9/api/config?profile=work", body: { config: { tts: { edge: { voice: "de-DE-KatjaNeural" } } } } });
});

test("a voice the gateway refuses goes back to the one it keeps, and says why", async () => {
  refusal = "Config is read-only.";
  expect(await setEdgeVoice(agentOf("work"), "en-GB-SoniaNeural")).toBe("The voice was not changed: config is read-only.");
  expect(edgeVoice()).toBe("de-DE-KatjaNeural");
});
