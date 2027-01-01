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
  connectKept,
  connectionReason,
  connectionStatus,
  connectSsh,
  connectWith,
  gatewayIds,
  onDisconnected,
  onGatewayEvent,
  onGatewayForgotten,
  onGatewayReady,
  removeGateway,
  renameGateway,
  restoreConnection,
  SameGateway,
  savedGateways,
  scriptConnections,
  TokenMissing,
  TokenNotSaved,
} from "./connection";
import { scriptTunnels, SshFailed } from "./tunnels";

test("the status says what the connection is, and what helps", async () => {
  const gateway = new ScriptedGateway(() => ({ result: {} }));
  gateway.push(gatewayReady(true));
  adoptGateway(await GatewayClient.over(gateway), "http://127.0.0.1:9");
  expect(connectionStatus()).toEqual({ tone: "ok", label: "Connected", remedy: null, gateway: "http://127.0.0.1:9" });
  gateway.end(4401);
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(connectionStatus()).toEqual({ tone: "error", label: "Token refused", remedy: "token", gateway: "http://127.0.0.1:9" });
});

test("a failed connection names the field to fix", () => {
  expect(connectFailure(new TokenNotSaved()).field).toBe("token");
  expect(connectFailure(new GatewayError("no", "unauthorized"))).toEqual({ field: "token", message: "The gateway refused this token. Copy it again from the server." });
  expect(connectFailure(new GatewayError("no", "not-ready"))).toEqual({ field: "address", message: "The gateway is starting. Try again in a moment." });
  expect(connectFailure(new Error("socket")).message).toBe("Could not reach the gateway. Check the address and your tunnel or network.");
});

test("an agent is a profile of a connected gateway: its own, else the one the socket serves, else Hermes' default", async () => {
  const gateway = new ScriptedGateway(() => ({ result: {} }));
  gateway.push({ jsonrpc: "2.0", method: "event", params: { type: "gateway.ready", payload: { heartbeat: false, skin_profile: "atlas" } } });
  adoptGateway(await GatewayClient.over(gateway), "http://127.0.0.1:9");
  expect(agentOf("work")).toBe(agentAt("http://127.0.0.1:9", "work"));
  expect(agentOf(null)).toBe(agentAt("http://127.0.0.1:9", "atlas"));
  expect(agentOf("")).toBe(agentAt("http://127.0.0.1:9", "atlas"));
  const plain = new ScriptedGateway(() => ({ result: {} }));
  plain.push(gatewayReady(false));
  adoptGateway(await GatewayClient.over(plain), "http://127.0.0.1:8");
  expect(agentOn("http://127.0.0.1:8", null)).toBe(agentAt("http://127.0.0.1:8", "default"));
});

test("each gateway kept stays connected, each token in the keychain under its address", async () => {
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
  let disconnected = 0;
  onGatewayForgotten((id) => forgotten.push(id));
  onDisconnected(() => disconnected++);
  const home = "http://127.0.0.1:9120";
  const lab = "https://lab.example";

  await connectWith({ origin: home, token: "home-token" });
  expect(savedGateways().map(({ name, origin }) => ({ name, origin }))).toEqual([{ name: "127.0.0.1:9120", origin: home }]);

  // Another gateway: both stay connected.
  await connectWith({ origin: lab, token: "lab-token" }, " Lab ");
  const [homeId, labId] = savedGateways().map((gateway) => gateway.id);
  expect(savedGateways().map((gateway) => gateway.name)).toEqual(["127.0.0.1:9120", "Lab"]);
  expect(gatewayIds()).toEqual([homeId, labId]);
  expect(connectionStateOf(homeId!).kind).toBe("ready");
  expect(connectionStateOf(labId!).kind).toBe("ready");
  expect(forgotten).toEqual([]);
  expect(secrets).toEqual({ [home]: "home-token", [lab]: "lab-token" });

  // The same address again takes the new token, and keeps the one gateway.
  const count = opened.length;
  await connectWith({ origin: lab, token: "new-lab-token" });
  expect(opened.length).toBe(count + 1);
  expect(savedGateways().map((gateway) => gateway.id)).toEqual([homeId, labId]);
  expect(secrets[lab]).toBe("new-lab-token");
  expect(clientAt(labId!)).not.toBe(null);

  await renameGateway(homeId!, "Home");
  expect(savedGateways()[0]!.name).toBe("Home");
  await renameGateway(homeId!, "  ");
  expect(savedGateways()[0]!.name).toBe("127.0.0.1:9120");

  // Removing one forgets it and its token, the other stays; the last one gone, Talari has none.
  await removeGateway(homeId!);
  expect(savedGateways().map((gateway) => gateway.id)).toEqual([labId]);
  expect(secrets[home]).toBe(undefined);
  expect(clientAt(homeId!)).toBe(null);
  expect(forgotten).toEqual([homeId]);
  expect(disconnected).toBe(0);
  await removeGateway(labId!);
  expect(savedGateways()).toEqual([]);
  expect(gatewayIds()).toEqual([]);
  expect(forgotten).toEqual([homeId, labId]);
  expect(disconnected).toBe(1);
});

test("at launch each kept gateway whose token the keychain has is connected, and its events say which", async () => {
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
  const ready: string[] = [];
  onGatewayReady((id) => ready.push(id));

  await restoreConnection();
  await waitUntil(() => ready.includes("a") && ready.includes("b"));
  expect(connectionStateOf("c").kind).toBe("setup");
  expect(connectionStatus("c").label).toBe("Not connected");

  const heard: string[] = [];
  onGatewayEvent((event, id) => heard.push(`${id} ${event.type}`));
  sockets.get(origins.a)!.event("message.start", "s1");
  await waitUntil(() => heard.length > 0);
  expect(heard).toEqual(["a message.start"]);
  expect(agentOn("a", null)).toBe(agentAt("a", "default"));

  // A kept gateway without a token is asked for one; refused, it stays unconnected.
  await expect(connectKept("c")).rejects.toThrow(TokenMissing);
  secrets[origins.c] = "c-token";
  refused.add(origins.c);
  await expect(connectKept("c")).rejects.toThrow("no");
  expect(clientAt("c")).toBe(null);
  refused.clear();
  await connectKept("c");
  await waitUntil(() => ready.includes("c"));
  expect(clientAt("c")).not.toBe(null);
});

test("a token kept before several gateways moves to the keychain, and the gateway is kept", async () => {
  const secrets: Record<string, string> = {};
  scriptConnections(async () => {
    const gateway = new ScriptedGateway(() => ({ result: {} }));
    gateway.push(gatewayReady(true));
    return GatewayClient.over(gateway);
  }, keychainIn(secrets));
  for (const id of gatewayIds()) await removeGateway(id);
  await Storage.setItem("talari.gateways", "[]");
  await Storage.setItem("talari.connection", JSON.stringify({ origin: "http://127.0.0.1:9140", token: "old-token" }));

  await restoreConnection();
  await waitUntil(() => gatewayIds().length === 1);
  expect(savedGateways().map((gateway) => gateway.origin)).toEqual(["http://127.0.0.1:9140"]);
  expect(secrets["http://127.0.0.1:9140"]).toBe("old-token");
  expect(await Storage.getItem("talari.connection")).toBe(null);
});

test("a gateway that is a kept one's Hermes at another address is refused, and nothing of it kept", async () => {
  const secrets: Record<string, string> = {};
  // Each origin's Hermes process, by the epoch its handshake names: the two first are one Hermes.
  const epochs: Record<string, string> = { "http://127.0.0.1:9150": "hermes-a", "http://10.0.0.7:9120": "hermes-a", "http://127.0.0.1:9151": "hermes-b" };
  scriptConnections(async (origin) => {
    const gateway = new ScriptedGateway(() => ({ result: {} }));
    gateway.push({ jsonrpc: "2.0", method: "event", params: { type: "gateway.ready", payload: { heartbeat: false, replay_epoch: epochs[origin] } } });
    return GatewayClient.over(gateway);
  }, keychainIn(secrets));
  for (const id of gatewayIds()) await removeGateway(id);
  await Storage.setItem("talari.gateways", "[]");

  await connectWith({ origin: "http://127.0.0.1:9150", token: "a-token" }, "Home");
  const twice = connectWith({ origin: "http://10.0.0.7:9120", token: "a-token" });
  await expect(twice).rejects.toThrow(SameGateway);
  expect(connectFailure(await twice.catch((error: unknown) => error))).toEqual({
    field: "address",
    message: "This is the Hermes of “Home”, which Talari already keeps.",
  });
  expect(savedGateways().map((gateway) => gateway.origin)).toEqual(["http://127.0.0.1:9150"]);
  expect(Object.keys(secrets)).toEqual(["http://127.0.0.1:9150"]);

  // Another Hermes, and the same address with a new token, are kept as before.
  await connectWith({ origin: "http://127.0.0.1:9151", token: "b-token" });
  await connectWith({ origin: "http://127.0.0.1:9150", token: "new-a-token" });
  expect(savedGateways().map((gateway) => gateway.origin)).toEqual(["http://127.0.0.1:9150", "http://127.0.0.1:9151"]);
  expect(secrets["http://127.0.0.1:9150"]).toBe("new-a-token");
  for (const id of gatewayIds()) await removeGateway(id);
});

test("a gateway reached over SSH opens its tunnel, reads its token there, and never keeps it in the keychain", async () => {
  const secrets: Record<string, string> = {};
  const sockets: ScriptedGateway[] = [];
  const reached: string[] = [];
  const closed: string[] = [];
  let token = "first";
  let failure: string | null = null;
  scriptConnections(async (origin, given) => {
    if (given !== token) throw new GatewayError("no", "unauthorized");
    const gateway = new ScriptedGateway(() => ({ result: {} }));
    gateway.push(gatewayReady(true));
    sockets.push(gateway);
    expect(origin).toBe("http://127.0.0.1:19200");
    return GatewayClient.over(gateway);
  }, keychainIn(secrets));
  scriptTunnels(
    async (_, origin, fresh) => {
      reached.push(`${origin}${fresh ? " fresh" : ""}`);
      if (failure) throw new SshFailed(failure);
      return { address: "http://127.0.0.1:19200", token };
    },
    (id) => closed.push(id),
  );
  for (const id of gatewayIds()) await removeGateway(id);
  closed.length = 0;

  // Refused at once, nothing is kept and its tunnel goes.
  failure = "The server refused your SSH key.";
  await expect(connectSsh("ssh://you@lab", "Lab")).rejects.toThrow("The server refused your SSH key.");
  expect(connectFailure(new SshFailed("The server refused your SSH key."))).toEqual({ field: "address", message: "The server refused your SSH key." });
  expect(savedGateways()).toEqual([]);
  expect(closed.length).toBe(1);

  failure = null;
  await connectSsh("ssh://you@lab", "Lab");
  const [lab] = savedGateways();
  expect(lab).toMatchObject({ name: "Lab", origin: "ssh://you@lab" });
  expect(connectionStateOf(lab!.id).kind).toBe("ready");
  expect(secrets).toEqual({});

  // The token changed on the server: refused, it is read there again through a new tunnel.
  token = "second";
  reached.length = 0;
  sockets[0]!.end(4401);
  await waitUntil(() => connectionStateOf(lab!.id).kind === "ready" && sockets.length === 2);
  expect(reached).toEqual(["ssh://you@lab fresh"]);

  // The server out of reach, the connection says why and tries again.
  failure = "Could not reach the server over SSH.";
  sockets[1]!.end(1006);
  await waitUntil(() => connectionReason(lab!.id) !== null);
  expect(connectionReason(lab!.id)).toBe("Could not reach the server over SSH.");
  expect(connectionStateOf(lab!.id)).toMatchObject({ kind: "offline" });

  // At launch it is connected without a token from the keychain.
  failure = null;
  await removeGateway(lab!.id);
  expect(closed).toContain(lab!.id);
  await Storage.setItem("talari.gateways", JSON.stringify([{ id: "lab", name: "Lab", origin: "ssh://you@lab" }]));
  await restoreConnection();
  await waitUntil(() => connectionStateOf("lab").kind === "ready");
  expect(connectionReason("lab")).toBe(null);
  await removeGateway("lab");

  // Pressed twice while its connection is under way: one tunnel, one gateway kept.
  reached.length = 0;
  await Promise.all([connectSsh("ssh://you@edge", "Edge"), connectSsh("ssh://you@edge")]);
  expect(reached).toEqual(["ssh://you@edge fresh"]);
  expect(savedGateways().map((gateway) => gateway.origin)).toEqual(["ssh://you@edge"]);
  expect(gatewayIds()).toEqual([savedGateways()[0]!.id]);
  await removeGateway(savedGateways()[0]!.id);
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
