import { appInfo } from "nsh";
import { expect, test } from "nsh/test";
import { closeCause, GatewayClient } from "./client";
import { GatewayError } from "./errors";
import type { RequestRecord } from "./requestlog";
import type { GatewayEvent } from "./events";
import { gatewayReady as ready, ScriptedGateway } from "./scripted";

test("the handshake waits for gateway.ready, then says hello with Talari's identity and version", async () => {
  const gateway = new ScriptedGateway(() => ({ result: {} }));
  gateway.push(ready(true));
  const client = await GatewayClient.over(gateway);
  expect(gateway.sent[0]).toMatchObject({
    method: "client.hello",
    params: { capabilities: { server_requests: true, client: { name: "talari", version: appInfo().version, kind: "desktop" } } },
  });
  await client.close();
});

test("an older gateway gets client.capabilities instead", async () => {
  const gateway = new ScriptedGateway(() => ({ result: {} }));
  gateway.push(ready(false));
  const client = await GatewayClient.over(gateway);
  expect(gateway.sent[0]).toMatchObject({ method: "client.capabilities" });
  await client.close();
});

test("a gateway that refuses the hello gets the capabilities, and one that refuses those is still used", async () => {
  const gateway = new ScriptedGateway(() => ({ error: { code: -32601, message: "Method not found" } }));
  gateway.push(ready(true));
  const client = await GatewayClient.over(gateway);
  expect(gateway.sent.map((m) => m.method)).toEqual(["client.hello", "client.capabilities"]);
  await client.close();
});

test("requests resolve with their result and reject with the gateway's reason", async () => {
  const gateway = new ScriptedGateway((method) =>
    method === "session.detach"
      ? { result: { detached: true } }
      : method === "session.interrupt"
        ? { error: { code: 4001, message: "stale", data: { reason: "stale_generation" } } }
        : { result: {} },
  );
  gateway.push(ready(true));
  const client = await GatewayClient.over(gateway);
  expect(await client.request("session.detach", { session_id: "s1", subscription_id: "sub-1" })).toEqual({ detached: true });
  const refused = await client.request("session.interrupt", { session_id: "s1", execution_generation: 1 }).catch((error: unknown) => error);
  expect(refused instanceof GatewayError).toBe(true);
  expect((refused as GatewayError).reason).toBe("stale_generation");
  await client.close();
});

test("events reach listeners, and the end of the socket rejects what is pending with its cause", async () => {
  const gateway = new ScriptedGateway((method) => (method === "slow" ? { result: undefined } : { result: {} }));
  gateway.push(ready(true));
  const client = await GatewayClient.over(gateway);
  const events: GatewayEvent[] = [];
  client.onEvent((e) => events.push(e));
  let cause: string | null = null;
  client.onClose((c) => (cause = c));
  gateway.push({ jsonrpc: "2.0", method: "event", params: { type: "message.delta", session_id: "s1", payload: { text: "Hi" } } });
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(events.map((e) => e.type)).toEqual(["message.delta"]);
  gateway.end(4401);
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(cause).toBe("unauthorized");
  await expect(client.request("gateway.ping", {})).rejects.toThrow("Not connected.");
});

test("the handshake keeps the profile the gateway says the socket serves", async () => {
  const named = new ScriptedGateway(() => ({ result: {} }));
  named.push({ jsonrpc: "2.0", method: "event", params: { type: "gateway.ready", payload: { resumed_handshake: true, skin_profile: "work" } } });
  expect((await GatewayClient.over(named)).profile).toBe("work");
  const unnamed = new ScriptedGateway(() => ({ result: {} }));
  unnamed.push(ready(true));
  expect((await GatewayClient.over(unnamed)).profile).toBe(null);
});

test("the handshake keeps each profile's skin, the socket's own under its profile", async () => {
  const slate = { name: "slate", colors: { status_bar_bg: "#151C2F" } };
  const ares = { name: "ares", colors: { status_bar_bg: "#2A1212" }, profile: "work" };
  const named = new ScriptedGateway(() => ({ result: {} }));
  named.push({ jsonrpc: "2.0", method: "event", params: { type: "gateway.ready", payload: { skin_profile: "default", skin: slate, profile_skins: { work: ares } } } });
  expect((await GatewayClient.over(named)).skins).toEqual({ default: slate, work: ares });
  const broken = new ScriptedGateway(() => ({ result: {} }));
  broken.push({ jsonrpc: "2.0", method: "event", params: { type: "gateway.ready", payload: { skin: {} } } });
  expect((await GatewayClient.over(broken)).skins).toEqual({});
});

test("close codes map to what the UI says", () => {
  expect(closeCause(4401)).toBe("unauthorized");
  expect(closeCause(4403)).toBe("refused");
  expect(closeCause(1013)).toBe("not-ready");
  expect(closeCause(1006)).toBe("lost");
  expect(closeCause(null)).toBe("lost");
  expect(closeCause(4513)).toBe("lost");
});

test("a profile's requests name it and the socket's own verbs do not", async () => {
  const gateway = new ScriptedGateway(() => ({ result: { session_id: "live-1" } }));
  gateway.push(ready(true));
  const client = await GatewayClient.over(gateway);
  const sandbox = client.forProfile("sandbox");
  await sandbox.request("session.create", { request_id: "r1", source: "gui" });
  await sandbox.request("prompt.submit", { session_id: "s1", text: "Hi", submission_id: "p1" });
  await sandbox.request("profiles.list", { include_sessions: false });
  expect(gateway.sent.map((frame) => [frame.method, (frame.params as { profile?: string }).profile])).toEqual([
    ["client.hello", undefined],
    ["session.create", "sandbox"],
    ["prompt.submit", "sandbox"],
    ["profiles.list", undefined],
  ]);
  await client.close();
});

test("without a profile, requests go as they are", async () => {
  const gateway = new ScriptedGateway(() => ({ result: { session_id: "live-1" } }));
  gateway.push(ready(true));
  const client = await GatewayClient.over(gateway);
  await client.forProfile(null).request("session.create", { request_id: "r1", source: "gui" });
  expect(gateway.sent[1]).toMatchObject({ method: "session.create", params: { request_id: "r1", source: "gui" } });
  expect("profile" in (gateway.sent[1].params as object)).toBe(false);
  await client.close();
});

test("a server request is answered by the handler, or declined without one", async () => {
  const gateway = new ScriptedGateway(() => ({ result: {} }));
  gateway.push(ready(true));
  const client = await GatewayClient.over(gateway);
  const replies = () => gateway.sent.filter((m) => m.method === undefined);
  gateway.push({ jsonrpc: "2.0", id: "r1", method: "sudo", params: { session_id: "live-1", command: "ls" } });
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(replies().at(-1)).toMatchObject({ id: "r1", error: { code: -32601 } });
  let answer: (value: unknown) => void = () => {};
  const stop = client.onServerRequest(({ method }) => (method === "sudo" ? new Promise((resolve) => (answer = resolve)) : null));
  gateway.push({ jsonrpc: "2.0", id: "r2", method: "sudo", params: { session_id: "live-1", command: "ls" } });
  gateway.push({ jsonrpc: "2.0", id: "r3", method: "setup_beat", params: { session_id: "live-1" } });
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(replies().at(-1)).toMatchObject({ id: "r3", error: { code: -32601 } });
  answer({ value: "hunter2" });
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(replies().at(-1)).toEqual({ jsonrpc: "2.0", id: "r2", result: { value: "hunter2" } });
  // A second handler answers what the first declines.
  const stopTheme = client.onServerRequest(({ method }) => (method === "theme.apply" ? Promise.resolve({ value: "{}" }) : null));
  gateway.push({ jsonrpc: "2.0", id: "r4", method: "theme.apply", params: { session_id: "live-1", mode: "dark" } });
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(replies().at(-1)).toEqual({ jsonrpc: "2.0", id: "r4", result: { value: "{}" } });
  stop();
  stopTheme();
  gateway.push({ jsonrpc: "2.0", id: "r5", method: "theme.apply", params: { session_id: "live-1", mode: "dark" } });
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(replies().at(-1)).toMatchObject({ id: "r5", error: { code: -32601 } });
});

test("a silent gateway is let go at its heartbeat, unless a file is still on its way to it", async () => {
  // Pings go unanswered; a file's request is answered once the test lets it through.
  let delivered: (() => void) | null = null;
  const gateway = new ScriptedGateway((method) =>
    method === "gateway.ping" ? new Promise<never>(() => {}) : method === "file.attach" ? new Promise((resolve) => (delivered = () => resolve({ result: { attached: true } }))) : { result: {} },
  );
  gateway.push({ jsonrpc: "2.0", method: "event", params: { type: "gateway.ready", payload: { heartbeat: true, resumed_handshake: true } } });
  const client = await GatewayClient.over(gateway, 20);
  let closed = false;
  client.onClose(() => (closed = true));
  const upload = client.request("file.attach", { session_id: "s1", name: "scan.pdf", data_url: `data:application/pdf;base64,${"A".repeat(100_000)}` });
  await new Promise((resolve) => setTimeout(resolve, 200));
  expect(closed).toBe(false);
  delivered!();
  await upload;
  await new Promise((resolve) => setTimeout(resolve, 200));
  expect(closed).toBe(true);
});

test("each request is described as it ends, its sizes, its wait and its outcome, never its words", async () => {
  const gateway = new ScriptedGateway((method) => (method === "session.interrupt" ? { error: { code: 4001, message: "stale" } } : { result: { session_id: "live-1" } }));
  gateway.push(ready(true));
  const client = await GatewayClient.over(gateway);
  const records: RequestRecord[] = [];
  client.onRequest((record) => records.push(record));
  const work = client.forProfile("work");
  await Promise.all([
    work.request("session.resume", { session_id: "s1" }),
    work.request("session.interrupt", { session_id: "s1", execution_generation: 1 }).catch(() => null),
  ]);
  expect(records.map(({ method, profile, outcome, waiting }) => ({ method, profile, outcome, waiting }))).toEqual([
    { method: "session.resume", profile: "work", outcome: "ok", waiting: 0 },
    { method: "session.interrupt", profile: "work", outcome: "4001", waiting: 1 },
  ]);
  expect(records[0].via).toBe("socket");
  expect(records[0].bytes).toBeGreaterThan(40);
  expect(records[0].answerBytes).toBeGreaterThan(10);
  expect(JSON.stringify(records)).not.toContain("s1");
  await client.close();
});
