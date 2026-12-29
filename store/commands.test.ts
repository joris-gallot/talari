import { expect, test } from "nsh/test";
import { GatewayClient } from "../gateway/client";
import { gatewayReady, ScriptedGateway } from "../gateway/scripted";
import { slashChoices } from "./commands";
import { adoptGateway } from "./connection";

const gateway = new ScriptedGateway((method) => (method === "complete.slash" ? { result: { items: [] } } : { result: {} }));
gateway.push(gatewayReady(true));
adoptGateway(await GatewayClient.over(gateway), "http://127.0.0.1:9");

const catalogReads = () => gateway.sent.filter((m) => m.method === "commands.catalog").length;

test("the commands a window cannot run are read once, and again once a skill moved elsewhere", async () => {
  await slashChoices("/re");
  await slashChoices("/rev");
  expect(catalogReads()).toBe(1);
  gateway.push({ jsonrpc: "2.0", method: "event", params: { type: "skills.changed", payload: {} } });
  await new Promise((resolve) => setTimeout(resolve, 20));
  await slashChoices("/rev");
  expect(catalogReads()).toBe(2);
});
