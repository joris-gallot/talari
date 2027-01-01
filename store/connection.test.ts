import { expect, test } from "nsh/test";
import { agentAt } from "../gateway/agent";
import { GatewayClient } from "../gateway/client";
import { GatewayError } from "../gateway/errors";
import { gatewayReady, ScriptedGateway } from "../gateway/scripted";
import {
  adoptGateway,
  agentOf,
  connectFailure,
  connectionStatus,
  connectWith,
  currentGateway,
  gateway,
  onGatewayForgotten,
  removeGateway,
  renameGateway,
  savedGateways,
  scriptConnections,
  switchGateway,
  TokenMissing,
  TokenNotSaved,
} from "./connection";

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

test("an agent is a profile of the connected gateway: its own, else the one the socket serves, else Hermes' default", async () => {
  const gateway = new ScriptedGateway(() => ({ result: {} }));
  gateway.push({ jsonrpc: "2.0", method: "event", params: { type: "gateway.ready", payload: { heartbeat: false, skin_profile: "atlas" } } });
  adoptGateway(await GatewayClient.over(gateway), "http://127.0.0.1:9");
  expect(agentOf("work")).toBe(agentAt("http://127.0.0.1:9", "work"));
  expect(agentOf(null)).toBe(agentAt("http://127.0.0.1:9", "atlas"));
  expect(agentOf("")).toBe(agentAt("http://127.0.0.1:9", "atlas"));
  const plain = new ScriptedGateway(() => ({ result: {} }));
  plain.push(gatewayReady(false));
  adoptGateway(await GatewayClient.over(plain), "http://127.0.0.1:8");
  expect(agentOf(null)).toBe(agentAt("http://127.0.0.1:8", "default"));
});

test("gateways connected to are kept, one connected at a time, each token in the keychain under its address", async () => {
  const secrets: Record<string, string> = {};
  const refused = new Set<string>();
  const opened: string[] = [];
  scriptConnections(
    async (origin, token) => {
      if (refused.has(origin)) throw new GatewayError("no", "unauthorized");
      opened.push(`${origin} ${token}`);
      const gateway = new ScriptedGateway(() => ({ result: {} }));
      gateway.push(gatewayReady(true));
      return GatewayClient.over(gateway);
    },
    {
      get: async (_, account) => secrets[account] ?? null,
      set: async (_, account, secret) => void (secrets[account] = secret),
      remove: async (_, account) => void delete secrets[account],
    },
  );
  let forgotten = 0;
  onGatewayForgotten(() => forgotten++);
  const home = "http://127.0.0.1:9120";
  const lab = "https://lab.example";

  await connectWith({ origin: home, token: "home-token" });
  const first = forgotten;
  expect(savedGateways().map(({ name, origin }) => ({ name, origin }))).toEqual([{ name: "127.0.0.1:9120", origin: home }]);
  expect(currentGateway()?.origin).toBe(home);

  // Another gateway: the first stays kept, and what the stores kept of it goes.
  await connectWith({ origin: lab, token: "lab-token" }, " Lab ");
  expect(savedGateways().map((gateway) => gateway.name)).toEqual(["127.0.0.1:9120", "Lab"]);
  expect(currentGateway()?.name).toBe("Lab");
  expect(forgotten).toBe(first + 1);
  expect(secrets).toEqual({ [home]: "home-token", [lab]: "lab-token" });

  // Back to the first, with the token the keychain kept for it.
  const homeId = savedGateways()[0]!.id;
  await switchGateway(homeId);
  expect(opened.at(-1)).toBe(`${home} home-token`);
  expect(currentGateway()?.id).toBe(homeId);
  expect(forgotten).toBe(first + 2);

  // A refusal leaves the connection where it was.
  const client = gateway();
  refused.add(lab);
  const labId = savedGateways()[1]!.id;
  await expect(switchGateway(labId)).rejects.toThrow("no");
  expect(gateway()).toBe(client);
  expect(currentGateway()?.id).toBe(homeId);
  expect(forgotten).toBe(first + 2);

  // A token the keychain lost is asked for again.
  refused.clear();
  delete secrets[lab];
  await expect(switchGateway(labId)).rejects.toThrow(TokenMissing);
  expect(connectFailure(new TokenMissing()).field).toBe("token");

  // The same address again takes the new token, and keeps the one gateway.
  await connectWith({ origin: lab, token: "new-lab-token" });
  expect(savedGateways().map((gateway) => gateway.id)).toEqual([homeId, labId]);
  expect(secrets[lab]).toBe("new-lab-token");

  await renameGateway(homeId, "Home");
  expect(savedGateways()[0]!.name).toBe("Home");
  await renameGateway(homeId, "  ");
  expect(savedGateways()[0]!.name).toBe("127.0.0.1:9120");

  // Removing one not connected forgets it and its token; the connected one, disconnects.
  await removeGateway(homeId);
  expect(savedGateways().map((gateway) => gateway.id)).toEqual([labId]);
  expect(secrets[home]).toBe(undefined);
  expect(gateway()).not.toBe(null);
  await removeGateway(labId);
  expect(savedGateways()).toEqual([]);
  expect(gateway()).toBe(null);
  expect(currentGateway()).toBe(null);
});
