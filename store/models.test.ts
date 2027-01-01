import { expect, test } from "nsh/test";
import { GatewayClient } from "../gateway/client";
import { gatewayReady, ScriptedGateway, scriptedRest } from "../gateway/scripted";
import { adoptGateway, agentOf } from "./connection";
import { loadProfileModels, profileModelList, profileModelListState } from "./models";

let options: [number, unknown] = [200, { providers: [{ slug: "anthropic", name: "Anthropic", models: ["claude-opus"] }], model: "claude-opus", provider: "anthropic" }];
const rest = scriptedRest((_, url) => (url.includes("/api/model/options") ? options : [404, { detail: "Not Found" }]));
const gateway = new ScriptedGateway(() => ({ result: {} }));
gateway.push(gatewayReady(true));
adoptGateway(await GatewayClient.over(gateway), "http://gw", rest.fetch);

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

test("an agent's models are read once, on its profile, as they are first asked for", async () => {
  expect(profileModelListState(agentOf("work"))).toBe("idle");
  profileModelList(agentOf("work"));
  profileModelList(agentOf("work"));
  await settle();
  expect(profileModelListState(agentOf("work"))).toBe("ready");
  expect(profileModelList(agentOf("work")).map((choice) => choice.id)).toEqual(["anthropic/claude-opus"]);
  expect(rest.sent.filter((r) => r.url.includes("/api/model/options")).map((r) => r.url)).toEqual(["http://gw/api/model/options?explicit_only=1&profile=work"]);
});

test("a failed read again keeps the list shown, and a first one that fails says so", async () => {
  options = [500, { detail: "boom" }];
  await loadProfileModels(agentOf("work"));
  expect(profileModelListState(agentOf("work"))).toBe("ready");
  expect(profileModelList(agentOf("work"))).toHaveLength(1);
  profileModelList(agentOf("research"));
  await settle();
  expect(profileModelListState(agentOf("research"))).toBe("failed");
});
