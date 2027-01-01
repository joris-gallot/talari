import { Storage } from "nsh";
import { expect, test } from "nsh/test";
import { agentAt } from "../gateway/agent";
import { GatewayClient } from "../gateway/client";
import { GatewayError } from "../gateway/errors";
import { gatewayReady, ScriptedGateway } from "../gateway/scripted";
import {
  adoptGateway,
  agentOf,
  agentOn,
  clientAt,
  connectionStateOf,
  connectFailure,
  connectionStatus,
  connectWith,
  currentGateway,
  gateway,
  onGatewayEvent,
  onGatewayForgotten,
  onGatewayReady,
  onGatewayShown,
  removeGateway,
  renameGateway,
  restoreConnection,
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

test("each gateway kept stays connected, the window showing one, each token in the keychain under its address", async () => {
  const secrets: Record<string, string> = {};
  const opened: string[] = [];
  scriptConnections(
    async (origin, token) => {
      opened.push(`${origin} ${token}`);
      const gateway = new ScriptedGateway(() => ({ result: {} }));
      gateway.push(gatewayReady(true));
      return GatewayClient.over(gateway);
    },
    keychainIn(secrets),
  );
  // The gateways the tests above adopted go first.
  for (const origin of ["http://127.0.0.1:9", "http://127.0.0.1:8"]) await removeGateway(origin);
  const forgotten: string[] = [];
  const shownTo: (string | null)[] = [];
  onGatewayForgotten((id) => forgotten.push(id));
  onGatewayShown((id) => shownTo.push(id));
  const home = "http://127.0.0.1:9120";
  const lab = "https://lab.example";

  await connectWith({ origin: home, token: "home-token" });
  expect(savedGateways().map(({ name, origin }) => ({ name, origin }))).toEqual([{ name: "127.0.0.1:9120", origin: home }]);
  expect(currentGateway()?.origin).toBe(home);

  // Another gateway: the window shows it, and the first stays connected.
  await connectWith({ origin: lab, token: "lab-token" }, " Lab ");
  const [homeId, labId] = savedGateways().map((gateway) => gateway.id);
  expect(savedGateways().map((gateway) => gateway.name)).toEqual(["127.0.0.1:9120", "Lab"]);
  expect(currentGateway()?.name).toBe("Lab");
  expect(shownTo.at(-1)).toBe(labId);
  expect(clientAt(homeId!)).not.toBe(null);
  expect(connectionStateOf(homeId!).kind).toBe("ready");
  expect(forgotten).toEqual([]);
  expect(secrets).toEqual({ [home]: "home-token", [lab]: "lab-token" });

  // Back to the first: nothing is opened again.
  const count = opened.length;
  await switchGateway(homeId!);
  expect(opened.length).toBe(count);
  expect(currentGateway()?.id).toBe(homeId);
  expect(shownTo.at(-1)).toBe(homeId);

  // The same address again takes the new token, and keeps the one gateway.
  await connectWith({ origin: lab, token: "new-lab-token" });
  expect(savedGateways().map((gateway) => gateway.id)).toEqual([homeId, labId]);
  expect(secrets[lab]).toBe("new-lab-token");
  expect(currentGateway()?.id).toBe(labId);

  await renameGateway(homeId!, "Home");
  expect(savedGateways()[0]!.name).toBe("Home");
  await renameGateway(homeId!, "  ");
  expect(savedGateways()[0]!.name).toBe("127.0.0.1:9120");

  // Removing one not shown forgets it and its token, and the window stays; the shown one, the window shows none.
  await removeGateway(homeId!);
  expect(savedGateways().map((gateway) => gateway.id)).toEqual([labId]);
  expect(secrets[home]).toBe(undefined);
  expect(clientAt(homeId!)).toBe(null);
  expect(forgotten).toEqual([homeId]);
  expect(currentGateway()?.id).toBe(labId);
  await removeGateway(labId!);
  expect(savedGateways()).toEqual([]);
  expect(gateway()).toBe(null);
  expect(currentGateway()).toBe(null);
  expect(forgotten).toEqual([homeId, labId]);
  expect(shownTo.at(-1)).toBe(null);
});

test("at launch each kept gateway whose token the keychain has is connected, the one shown last shown, and its events say which", async () => {
  const origins = { a: "http://127.0.0.1:9131", b: "http://127.0.0.1:9132", c: "http://127.0.0.1:9133" };
  const secrets: Record<string, string> = { [origins.a]: "a-token", [origins.b]: "b-token" };
  const refused = new Set<string>();
  const sockets = new Map<string, ScriptedGateway>();
  scriptConnections(async (origin) => {
    if (refused.has(origin)) throw new GatewayError("no", "unauthorized");
    const gateway = new ScriptedGateway(() => ({ result: {} }));
    gateway.push(gatewayReady(true));
    sockets.set(origin, gateway);
    return GatewayClient.over(gateway);
  }, keychainIn(secrets));
  await Storage.setItem("talari.gateways", JSON.stringify(Object.entries(origins).map(([id, origin]) => ({ id, name: id.toUpperCase(), origin }))));
  await Storage.setItem("talari.connection", JSON.stringify({ origin: origins.b }));
  const ready: string[] = [];
  onGatewayReady((id) => ready.push(id));

  await restoreConnection();
  await waitUntil(() => ready.includes("a") && ready.includes("b"));
  expect(currentGateway()?.id).toBe("b");
  expect(connectionStateOf("c").kind).toBe("setup");

  const heard: string[] = [];
  onGatewayEvent((event, id) => heard.push(`${id} ${event.type}`));
  sockets.get(origins.a)!.event("message.start", "s1");
  await waitUntil(() => heard.length > 0);
  expect(heard).toEqual(["a message.start"]);
  expect(agentOn("a", null)).toBe(agentAt("a", "default"));

  // A kept gateway without a token is asked for one; refused, the window stays where it was.
  await expect(switchGateway("c")).rejects.toThrow(TokenMissing);
  secrets[origins.c] = "c-token";
  refused.add(origins.c);
  await expect(switchGateway("c")).rejects.toThrow("no");
  expect(currentGateway()?.id).toBe("b");
  refused.clear();
  await switchGateway("c");
  expect(currentGateway()?.id).toBe("c");
  expect(clientAt("c")).not.toBe(null);
});

async function waitUntil(condition: () => boolean) {
  for (let waited = 0; !condition(); waited += 5) {
    if (waited > 2_000) throw new Error("timed out");
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

function keychainIn(secrets: Record<string, string>) {
  return {
    get: async (_: string, account: string) => secrets[account] ?? null,
    set: async (_: string, account: string, secret: string) => void (secrets[account] = secret),
    remove: async (_: string, account: string) => void delete secrets[account],
  };
}
