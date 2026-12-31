import { expect, test } from "nsh/test";
import { GatewayClient } from "../gateway/client";
import { GatewayError } from "../gateway/errors";
import { gatewayReady, ScriptedGateway } from "../gateway/scripted";
import { adoptGateway, agentOf, connectFailure, connectionStatus, TokenNotSaved } from "./connection";

test("the status says what the connection is, and what helps", async () => {
  const gateway = new ScriptedGateway(() => ({ result: {} }));
  gateway.push(gatewayReady(true));
  adoptGateway(await GatewayClient.over(gateway), "http://127.0.0.1:9");
  expect(connectionStatus()).toEqual({ tone: "ok", label: "Connected", remedy: null });
  gateway.end(4401);
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(connectionStatus()).toEqual({ tone: "error", label: "Token refused", remedy: "token" });
});

test("a failed connection names the field to fix", () => {
  expect(connectFailure(new TokenNotSaved()).field).toBe("token");
  expect(connectFailure(new GatewayError("no", "unauthorized"))).toEqual({ field: "token", message: "The gateway refused this token. Copy it again from the server." });
  expect(connectFailure(new GatewayError("no", "not-ready"))).toEqual({ field: "address", message: "The gateway is starting. Try again in a moment." });
  expect(connectFailure(new Error("socket")).message).toBe("Could not reach the gateway. Check the address and your tunnel or network.");
});

test("an agent is named by its profile, else by the profile the socket serves, else as Hermes names its default", async () => {
  expect(agentOf("work")).toBe("work");
  const gateway = new ScriptedGateway(() => ({ result: {} }));
  gateway.push({ jsonrpc: "2.0", method: "event", params: { type: "gateway.ready", payload: { heartbeat: false, skin_profile: "atlas" } } });
  adoptGateway(await GatewayClient.over(gateway), "http://127.0.0.1:9");
  expect(agentOf(null)).toBe("atlas");
  expect(agentOf("")).toBe("atlas");
  const plain = new ScriptedGateway(() => ({ result: {} }));
  plain.push(gatewayReady(false));
  adoptGateway(await GatewayClient.over(plain), "http://127.0.0.1:9");
  expect(agentOf(null)).toBe("default");
});
