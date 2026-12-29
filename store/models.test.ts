import { expect, test } from "nsh/test";
import { GatewayClient } from "../gateway/client";
import { gatewayReady, ScriptedGateway, scriptedRest } from "../gateway/scripted";
import { adoptGateway } from "./connection";
import { loadProfileModels, profileModelList, profileModelListState } from "./models";

let options: [number, unknown] = [200, { providers: [{ slug: "anthropic", name: "Anthropic", models: ["claude-opus"] }], model: "claude-opus", provider: "anthropic" }];
const rest = scriptedRest((_, url) => (url.includes("/api/model/options") ? options : [404, { detail: "Not Found" }]));
const gateway = new ScriptedGateway(() => ({ result: {} }));
gateway.push(gatewayReady(true));
adoptGateway(await GatewayClient.over(gateway), "http://gw", rest.fetch);

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

test("an agent's models are read once, on its profile, as they are first asked for", async () => {
  expect(profileModelListState("work")).toBe("idle");
  profileModelList("work");
  profileModelList("work");
  await settle();
  expect(profileModelListState("work")).toBe("ready");
  expect(profileModelList("work").map((choice) => choice.id)).toEqual(["anthropic/claude-opus"]);
  expect(rest.sent.filter((r) => r.url.includes("/api/model/options")).map((r) => r.url)).toEqual(["http://gw/api/model/options?explicit_only=1&profile=work"]);
});

test("a failed read again keeps the list shown, and a first one that fails says so", async () => {
  options = [500, { detail: "boom" }];
  await loadProfileModels("work");
  expect(profileModelListState("work")).toBe("ready");
  expect(profileModelList("work")).toHaveLength(1);
  profileModelList("research");
  await settle();
  expect(profileModelListState("research")).toBe("failed");
});
