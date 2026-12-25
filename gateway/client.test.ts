import { expect, test } from "nsh/test";
import { closeCause, GatewayClient, RpcError, type Transport } from "./client";
import type { GatewayEvent } from "./protocol";

/** A gateway on the other end of the socket, answering requests with `answer`. */
class ScriptedGateway implements Transport {
  sent: Record<string, unknown>[] = [];
  closeCode: number | null = null;
  private inbox: (string | null)[] = [];
  private waiting: ((frame: string | null) => void) | null = null;

  constructor(private answer: (method: string, params: unknown) => { result?: unknown; error?: unknown }) {}

  push(message: unknown) {
    this.deliver(JSON.stringify(message));
  }

  end(code: number) {
    this.closeCode = code;
    this.deliver(null);
  }

  async write(data: string) {
    const message = JSON.parse(data) as { id: string; method: string; params: unknown };
    this.sent.push(message);
    const reply = this.answer(message.method, message.params);
    queueMicrotask(() => this.push({ jsonrpc: "2.0", id: message.id, ...reply }));
  }

  read(): Promise<string | null> {
    const next = this.inbox.shift();
    if (next !== undefined) return Promise.resolve(next);
    return new Promise((resolve) => (this.waiting = resolve));
  }

  async close() {
    this.end(1000);
  }

  private deliver(frame: string | null) {
    const waiting = this.waiting;
    this.waiting = null;
    if (waiting) waiting(frame);
    else this.inbox.push(frame);
  }
}

const ready = (resumed: boolean) => ({
  jsonrpc: "2.0",
  method: "event",
  params: { type: "gateway.ready", payload: { heartbeat: false, resumed_handshake: resumed } },
});

test("the handshake waits for gateway.ready, then says hello with Talari's identity", async () => {
  const gateway = new ScriptedGateway(() => ({ result: {} }));
  gateway.push(ready(true));
  const client = await GatewayClient.over(gateway);
  expect(gateway.sent[0]).toMatchObject({
    method: "client.hello",
    params: { capabilities: { server_requests: true, client: { name: "talari", kind: "desktop" } } },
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

test("requests resolve with their result and reject with the gateway's reason", async () => {
  const gateway = new ScriptedGateway((method) =>
    method === "session.list"
      ? { result: { sessions: [{ session_id: "s1" }] } }
      : method === "session.interrupt"
        ? { error: { code: 4001, message: "stale", data: { reason: "stale_generation" } } }
        : { result: {} },
  );
  gateway.push(ready(true));
  const client = await GatewayClient.over(gateway);
  expect(await client.request("session.list")).toEqual({ sessions: [{ session_id: "s1" }] });
  const refused = await client.request("session.interrupt").catch((error: unknown) => error);
  expect(refused instanceof RpcError).toBe(true);
  expect((refused as RpcError).reason).toBe("stale_generation");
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
  await expect(client.request("session.list")).rejects.toThrow("Not connected.");
});

test("the handshake keeps the profile the gateway says the socket serves", async () => {
  const named = new ScriptedGateway(() => ({ result: {} }));
  named.push({ jsonrpc: "2.0", method: "event", params: { type: "gateway.ready", payload: { resumed_handshake: true, skin_profile: "work" } } });
  expect((await GatewayClient.over(named)).profile).toBe("work");
  const unnamed = new ScriptedGateway(() => ({ result: {} }));
  unnamed.push(ready(true));
  expect((await GatewayClient.over(unnamed)).profile).toBe(null);
});

test("close codes map to what the UI says", () => {
  expect(closeCause(4401)).toBe("unauthorized");
  expect(closeCause(4403)).toBe("refused");
  expect(closeCause(1013)).toBe("not-ready");
  expect(closeCause(1006)).toBe("lost");
  expect(closeCause(null)).toBe("lost");
  expect(closeCause(4513, "gateway_unavailable: profile_unknown")).toBe("profile-unknown");
  expect(closeCause(4513, "gateway_unavailable: attach_only_remote")).toBe("lost");
});

test("on a picked profile, session requests name it and the socket's own verbs do not", async () => {
  const gateway = new ScriptedGateway(() => ({ result: {} }));
  gateway.push(ready(true));
  const client = await GatewayClient.over(gateway, "sandbox");
  await client.request("session.create", { source: "gui" });
  await client.request("prompt.submit", { session_id: "s1", text: "Hi" });
  await client.request("profiles.list", {});
  expect(gateway.sent.map((frame) => [frame.method, (frame.params as { profile?: string }).profile])).toEqual([
    ["client.hello", undefined],
    ["session.create", "sandbox"],
    ["prompt.submit", "sandbox"],
    ["profiles.list", undefined],
  ]);
  await client.close();
});

test("on the gateway's own profile, requests go as they are", async () => {
  const gateway = new ScriptedGateway(() => ({ result: {} }));
  gateway.push(ready(true));
  const client = await GatewayClient.over(gateway);
  await client.request("session.create", { source: "gui" });
  expect(gateway.sent[1]).toMatchObject({ method: "session.create", params: { source: "gui" } });
  expect("profile" in (gateway.sent[1].params as object)).toBe(false);
  await client.close();
});
