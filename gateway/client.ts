// JSON-RPC 2.0 over one WebSocket to a Hermes gateway: requests, events, the handshake and the heartbeat.
import { connect } from "websocket";
import { clientIdentity, type GatewayEvent, type ReadyPayload, routedParams, socketUrl } from "./protocol";

/** What the client reads and writes frames through; the websocket module's connection is one. */
export interface Transport {
  write(data: string): Promise<void>;
  read(): Promise<string | Uint8Array | null>;
  close(code?: number | null, reason?: string | null): Promise<void>;
  readonly closeCode?: number | null;
  readonly closeReason?: string | null;
}

/** A refused request, with the gateway's code and, for authority refusals, its reason. */
export class RpcError extends Error {
  constructor(
    message: string,
    readonly code: number | string,
    readonly reason: string | null = null,
    /** The refusal's details (a fenced write's fresh `revision` and `execution_generation`). */
    readonly data: Record<string, unknown> | null = null,
  ) {
    super(message);
  }
}

/** Why a connection ended, in the words the UI shows. */
export type CloseCause = "unauthorized" | "refused" | "not-ready" | "lost" | "closed" | "profile-unknown";

// The Webapp's relay closes with it when it has no gateway for the socket's profile, its reason saying why.
const gatewayUnavailable = 4513;

export function closeCause(code: number | null | undefined, reason?: string | null): CloseCause {
  if (code === gatewayUnavailable && reason?.includes("profile_unknown")) return "profile-unknown";
  switch (code) {
    case 4401:
      return "unauthorized";
    case 4403:
      return "refused";
    case 1013:
      return "not-ready";
    case 1000:
      return "closed";
    default:
      return "lost";
  }
}

interface Pending {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: number;
}

const requestTimeoutMs = 30_000;
const readyTimeoutMs = 10_000;
const pingIntervalMs = 15_000;

export class GatewayClient {
  private nextId = 1;
  private pending = new Map<string, Pending>();
  private listeners = new Set<(event: GatewayEvent) => void>();
  private closeListeners = new Set<(cause: CloseCause) => void>();
  private ready: { resolve: (payload: ReadyPayload) => void; reject: (error: Error) => void } | null = null;
  private ping: number | undefined;
  private ended = false;
  private served: string | null = null;

  private constructor(
    private readonly transport: Transport,
    /** The profile picked; `null` for the gateway's own. */
    private readonly route: string | null,
  ) {}

  /** The profile the socket serves, as the gateway named it in its handshake; `null` when it did not. */
  get profile(): string | null {
    return this.served;
  }

  /** Opens the gateway's socket on `profile` (`null`: the one it was started with) and completes the handshake. */
  static async connect(origin: string, token: string, profile: string | null = null): Promise<GatewayClient> {
    const connection = await connect(socketUrl(origin, token, profile));
    return GatewayClient.over(connection, profile);
  }

  /** Runs the handshake over an open transport (tests give a scripted one), its requests routed to `profile`. */
  static async over(transport: Transport, profile: string | null = null): Promise<GatewayClient> {
    const client = new GatewayClient(transport, profile);
    const ready = new Promise<ReadyPayload>((resolve, reject) => (client.ready = { resolve, reject }));
    void client.readLoop();
    const timer = setTimeout(() => client.ready?.reject(new RpcError("The gateway did not answer.", "timeout")), readyTimeoutMs);
    try {
      const payload = await ready;
      client.served = typeof payload.skin_profile === "string" && payload.skin_profile ? payload.skin_profile : null;
      await client.hello(payload);
      if (payload.heartbeat) client.startHeartbeat();
      return client;
    } catch (error) {
      void client.close();
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  /** Calls `method`; rejects with an `RpcError` when the gateway refuses it. */
  request<T>(method: string, params: Record<string, unknown> = {}, timeoutMs = requestTimeoutMs): Promise<T> {
    if (this.ended) return Promise.reject(new RpcError("Not connected.", "closed"));
    const id = `t${this.nextId++}`;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new RpcError(`${method} timed out.`, "timeout"));
      }, timeoutMs);
      this.pending.set(id, { resolve: resolve as (value: unknown) => void, reject, timer });
      this.transport.write(JSON.stringify({ jsonrpc: "2.0", id, method, params: routedParams(method, params, this.route) })).catch((error: Error) => {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(error);
      });
    });
  }

  /** Listens to the gateway's events; returns a function that stops listening. */
  onEvent(listener: (event: GatewayEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Listens for the connection's end, once. */
  onClose(listener: (cause: CloseCause) => void): () => void {
    this.closeListeners.add(listener);
    return () => this.closeListeners.delete(listener);
  }

  async close(): Promise<void> {
    if (this.ended) return;
    try {
      await this.transport.close(1000, "bye");
    } catch {
      // Already gone: the read loop reports it.
    }
    this.end(1000);
  }

  private async hello(ready: ReadyPayload) {
    const capabilities = { server_requests: true, client: clientIdentity };
    if (ready.resumed_handshake) await this.request("client.hello", { capabilities, watermarks: {} });
    else await this.request("client.capabilities", { server_requests: true });
  }

  private startHeartbeat() {
    this.ping = setInterval(() => {
      this.request("gateway.ping", {}, pingIntervalMs * 3).catch(() => {
        // A missed ping means the socket is gone even if no close frame came.
        void this.transport.close(4000, "heartbeat").catch(() => {});
        this.end(null);
      });
    }, pingIntervalMs);
  }

  private async readLoop() {
    try {
      for (;;) {
        const frame = await this.transport.read();
        if (frame === null) break;
        if (typeof frame === "string") this.dispatch(frame);
      }
    } catch {
      // A failed connection ends the same way as a closed one.
    }
    this.end(this.transport.closeCode ?? null, this.transport.closeReason);
  }

  private dispatch(frame: string) {
    let message: Record<string, unknown>;
    try {
      message = JSON.parse(frame) as Record<string, unknown>;
    } catch {
      return;
    }
    const id = message.id;
    if (message.method === "event") {
      const event = message.params as GatewayEvent;
      if (event.type === "gateway.ready") this.ready?.resolve((event.payload ?? {}) as ReadyPayload);
      for (const listener of this.listeners) listener(event);
      return;
    }
    if (typeof message.method === "string" && typeof id === "string") {
      // Server-to-client requests (sudo, secret prompts): Talari answers none of them yet.
      void this.transport
        .write(JSON.stringify({ jsonrpc: "2.0", id, error: { code: -32601, message: "Not supported by this client." } }))
        .catch(() => {});
      return;
    }
    if (typeof id !== "string") return;
    const pending = this.pending.get(id);
    if (!pending) return;
    this.pending.delete(id);
    clearTimeout(pending.timer);
    const error = message.error as { code: number; message: string; data?: { reason?: string } & Record<string, unknown> } | undefined;
    if (error) pending.reject(new RpcError(error.message, error.code, error.data?.reason ?? null, error.data ?? null));
    else pending.resolve(message.result);
  }

  private end(code: number | null, reason?: string | null) {
    if (this.ended) return;
    this.ended = true;
    clearInterval(this.ping);
    const cause = closeCause(code, reason);
    this.ready?.reject(new RpcError("The connection closed.", cause));
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(new RpcError("The connection closed.", cause));
    }
    this.pending.clear();
    for (const listener of this.closeListeners) listener(cause);
    this.closeListeners.clear();
    this.listeners.clear();
  }
}
