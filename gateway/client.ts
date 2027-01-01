// JSON-RPC 2.0 over one WebSocket to a Hermes gateway: requests, events, the handshake and the heartbeat.
import type { Profile } from "./agent";
import { appInfo } from "nsh";
import { connect } from "websocket";
import { record } from "./decode";
import { codeOf, GatewayError } from "./errors";
import { decodeEvent, type GatewayEvent, type RawEvent } from "./events";
import { resultOf } from "./results";
import type { RequestRecord } from "./requestlog";
import { clientIdentity, type HermesSkin, type ReadyPayload, routedParams, type RpcMethod, type RpcParams, type RpcResult, socketUrl } from "./protocol";
import { defaultProfileId } from "./profiles";

/** What the client reads and writes frames through; the websocket module's connection is one. */
export interface Transport {
  write(data: string): Promise<void>;
  read(): Promise<string | Uint8Array | null>;
  close(code?: number | null, reason?: string | null): Promise<void>;
  readonly closeCode?: number | null;
}

/** Why a connection ended, in the words the UI shows. */
export const closeCauses = ["unauthorized", "refused", "not-ready", "timeout", "lost", "closed"] as const;
export type CloseCause = (typeof closeCauses)[number];

// The close codes that say more than a lost connection.
const causeOfCode: Record<number, CloseCause> = { 4401: "unauthorized", 4403: "refused", 1013: "not-ready", 1000: "closed" };

export function closeCause(code: number | null | undefined): CloseCause {
  return (code != null && causeOfCode[code]) || "lost";
}

/** The cause a failed connection's error names, `lost` when it names none. */
export function causeOf(code: unknown): CloseCause {
  return closeCauses.includes(code as CloseCause) ? (code as CloseCause) : "lost";
}

interface Pending {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: number;
  /** The answer's size, once it came. */
  answerBytes?: number;
}

// Hermes' own clients wait as long (`json-rpc-gateway.ts`): a busy agent answers late, not never.
const requestTimeoutMs = 120_000;
const readyTimeoutMs = 10_000;
const connectTimeoutMs = 15_000;
const pingIntervalMs = 15_000;
// A request this long carries a file: the socket takes a while to send it, and a ping waits behind it.
const uploadChars = 64 * 1024;

/** A request the gateway sends the client (`sudo`, `secret`...), its params as they come. */
export interface ServerRequest {
  id: string;
  method: string;
  params: Record<string, unknown>;
}

/** Answers a server request: the result to send once known, or `null` to decline it (another window may answer). */
export type ServerRequestHandler = (request: ServerRequest) => Promise<unknown> | null;

/** Requests on one profile's conversations: each names the profile, as the gateway routes it. */
export interface ProfileRequests {
  request<M extends RpcMethod>(method: M, params: RpcParams<M>, timeoutMs?: number): Promise<RpcResult<M>>;
}

export class GatewayClient {
  private nextId = 1;
  private pending = new Map<string, Pending>();
  private listeners = new Set<(event: GatewayEvent) => void>();
  private rawListeners = new Set<(raw: RawEvent) => void>();
  private closeListeners = new Set<(cause: CloseCause) => void>();
  private requestListeners = new Set<(record: RequestRecord) => void>();
  private ready: { resolve: (payload: ReadyPayload) => void; reject: (error: Error) => void } | null = null;
  private ping: number | undefined;
  private uploads = 0;
  private ended = false;
  private served: string | null = null;
  private readySkins: Record<string, HermesSkin> = {};
  private epoch: string | null = null;
  private requestHandlers = new Set<ServerRequestHandler>();
  // The gateway's requests being answered here: one asked again (a resume's `open_requests`) is not asked twice.
  private answering = new Set<string>();

  private constructor(private readonly transport: Transport) {}

  /** The profile the socket serves, as the gateway named it in its handshake; `null` when it did not. */
  get profile(): string | null {
    return this.served;
  }

  /** Which Hermes process answers, as its handshake's replay epoch says: two sockets to one Hermes share it. `null` when it did not say. */
  get instance(): string | null {
    return this.epoch;
  }

  /** Each profile's skin as the handshake gave it, by profile (the socket's own as `default` when it named none). */
  get skins(): Record<string, HermesSkin> {
    return this.readySkins;
  }

  /** Opens the gateway's socket and completes the handshake. */
  static async connect(origin: string, token: string): Promise<GatewayClient> {
    const opening = connect(socketUrl(origin, token));
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        // A socket that opens after all is closed at once.
        void opening.then((socket) => socket.close(1000, "late")).catch(() => {});
        reject(new GatewayError("The gateway did not answer.", "timeout"));
      }, connectTimeoutMs);
    });
    try {
      return GatewayClient.over(await Promise.race([opening, late]));
    } finally {
      clearTimeout(timer);
    }
  }

  /** Runs the handshake over an open transport (tests give a scripted one, and a quicker heartbeat). */
  static async over(transport: Transport, pingMs = pingIntervalMs): Promise<GatewayClient> {
    const client = new GatewayClient(transport);
    const ready = new Promise<ReadyPayload>((resolve, reject) => (client.ready = { resolve, reject }));
    void client.readLoop();
    const timer = setTimeout(() => client.ready?.reject(new GatewayError("The gateway did not answer.", "timeout")), readyTimeoutMs);
    try {
      const payload = await ready;
      client.served = typeof payload.skin_profile === "string" && payload.skin_profile ? payload.skin_profile : null;
      client.epoch = typeof payload.replay_epoch === "string" && payload.replay_epoch ? payload.replay_epoch : null;
      client.readySkins = { ...(payload.skin?.name ? { [client.served ?? defaultProfileId]: payload.skin } : {}), ...payload.profile_skins };
      await client.hello(payload);
      if (payload.heartbeat) client.startHeartbeat(pingMs);
      return client;
    } catch (error) {
      void client.close();
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  /** The requests of `profile`'s conversations (`null`: a gateway without profiles, sent as they are). */
  forProfile(profile: Profile | null): ProfileRequests {
    return { request: (method, params, timeoutMs) => this.send(method, routedParams(method, params, profile), timeoutMs) };
  }

  /** Calls `method` as it is, on the socket's own profile; rejects with a `GatewayError` when the gateway refuses it. */
  request<M extends RpcMethod>(method: M, params: RpcParams<M>, timeoutMs?: number): Promise<RpcResult<M>> {
    return this.send(method, params, timeoutMs);
  }

  private send<M extends RpcMethod>(method: M, params: object, timeoutMs = requestTimeoutMs): Promise<RpcResult<M>> {
    if (this.ended) return Promise.reject(new GatewayError("Not connected.", "closed"));
    const id = `t${this.nextId++}`;
    const frame = JSON.stringify({ jsonrpc: "2.0", id, method, params });
    const upload = frame.length > uploadChars;
    if (upload) this.uploads++;
    const started = Date.now();
    const waiting = this.pending.size;
    let writtenMs: number | null = null;
    let entry: Pending | undefined;
    const answered = new Promise<RpcResult<M>>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new GatewayError(`${method} timed out.`, "timeout"));
      }, timeoutMs);
      const decoded = (raw: unknown) => {
        try {
          resolve(resultOf(method, raw));
        } catch (error) {
          reject(error);
        }
      };
      entry = { resolve: decoded, reject, timer };
      this.pending.set(id, entry);
      this.transport.write(frame).then(
        () => (writtenMs = Date.now() - started),
        (error: Error) => {
          clearTimeout(timer);
          this.pending.delete(id);
          reject(error);
        },
      );
    });
    if (upload) void answered.catch(() => {}).finally(() => this.uploads--);
    if (this.requestListeners.size) {
      const profile = "profile" in params && typeof params.profile === "string" ? params.profile : null;
      const ended = (outcome: string) => {
        const record: RequestRecord = { via: "socket", method, profile, bytes: byteLength(frame), answerBytes: entry?.answerBytes ?? null, writtenMs, ms: Date.now() - started, outcome, waiting };
        for (const listener of this.requestListeners) listener(record);
      };
      answered.then(() => ended("ok"), (error: unknown) => ended(String(codeOf(error) ?? "failed")));
    }
    return answered;
  }

  /** Hears each request as it ends, what it was and how long it took (`RequestRecord`); returns a function that stops listening. */
  onRequest(listener: (record: RequestRecord) => void): () => void {
    this.requestListeners.add(listener);
    return () => this.requestListeners.delete(listener);
  }

  /** Listens to the gateway's events as they came, before they are decoded; returns a function that stops listening. */
  onRawEvent(listener: (raw: RawEvent) => void): () => void {
    this.rawListeners.add(listener);
    return () => this.rawListeners.delete(listener);
  }

  /** Listens to the gateway's events; returns a function that stops listening. */
  onEvent(listener: (event: GatewayEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Answers the gateway's requests with `handler`, the first that does not decline one answering it; with none, each is declined. */
  onServerRequest(handler: ServerRequestHandler): () => void {
    this.requestHandlers.add(handler);
    return () => this.requestHandlers.delete(handler);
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

  /** Announces the client; a gateway that refuses the hello gets the capabilities alone, and one that refuses those is still used. */
  private async hello(ready: ReadyPayload) {
    const capabilities = { server_requests: true, client: clientIdentity(appInfo().version) };
    const gone = (error: unknown) => typeof codeOf(error) === "string";
    if (ready.resumed_handshake) {
      try {
        await this.request("client.hello", { capabilities, watermarks: {} });
        return;
      } catch (error) {
        if (gone(error)) throw error;
      }
    }
    await this.request("client.capabilities", { server_requests: true }).catch((error: unknown) => {
      if (gone(error)) throw error;
    });
  }

  private startHeartbeat(every: number) {
    this.ping = setInterval(() => {
      this.request("gateway.ping", {}, every * 3).catch((error: unknown) => {
        // A refusal (`-32601` from a gateway without the method) is an answer: only silence means the socket is gone.
        if (typeof codeOf(error) !== "string") return;
        // A file still on its way explains the silence on a slow link: its own request times out if the socket is gone.
        if (this.uploads > 0) return;
        void this.transport.close(4000, "heartbeat").catch(() => {});
        this.end(null);
      });
    }, every);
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
    this.end(this.transport.closeCode ?? null);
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
      const raw = (message.params ?? {}) as RawEvent;
      for (const listener of this.rawListeners) listener(raw);
      const event = decodeEvent(raw);
      if (event.type === "gateway.ready") this.ready?.resolve(event.ready);
      for (const listener of this.listeners) listener(event);
      return;
    }
    if (typeof message.method === "string" && typeof id === "string") {
      this.deliverRequest({ id, method: message.method, params: record(message.params) });
      return;
    }
    if (typeof id !== "string") return;
    const pending = this.pending.get(id);
    if (!pending) return;
    this.pending.delete(id);
    clearTimeout(pending.timer);
    if (this.requestListeners.size) pending.answerBytes = byteLength(frame);
    const error = message.error as { code: number; message: string; data?: { reason?: string } & Record<string, unknown> } | undefined;
    if (error) pending.reject(new GatewayError(error.message, error.code, error.data?.reason ?? null, error.data ?? null));
    else pending.resolve(message.result);
  }

  /** Hands a request of the gateway to the handler, as it came or as a resume lists it still open; answered once. */
  deliverRequest(request: ServerRequest) {
    const { id } = request;
    if (this.answering.has(id)) return;
    this.answering.add(id);
    let answer: Promise<unknown> | null = null;
    for (const handler of this.requestHandlers) if ((answer = handler(request))) break;
    const reply = (frame: Record<string, unknown>) => {
      this.answering.delete(id);
      this.reply({ id, ...frame });
    };
    // A decline (method not found) lets the gateway settle it once no window answers.
    const decline = () => reply({ error: { code: -32601, message: "Not answered by this client." } });
    if (!answer) decline();
    else answer.then((result) => reply({ result }), decline);
  }

  private reply(frame: Record<string, unknown>) {
    if (this.ended) return;
    void this.transport.write(JSON.stringify({ jsonrpc: "2.0", ...frame })).catch(() => {});
  }

  private end(code: number | null) {
    if (this.ended) return;
    this.ended = true;
    clearInterval(this.ping);
    const cause = closeCause(code);
    this.ready?.reject(new GatewayError("The connection closed.", cause));
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(new GatewayError("The connection closed.", cause));
    }
    this.pending.clear();
    for (const listener of this.closeListeners) listener(cause);
    this.closeListeners.clear();
    this.listeners.clear();
  }
}

// A frame's size in bytes as it travels, UTF-8 encoded.
const encoder = new TextEncoder();
const byteLength = (text: string) => encoder.encode(text).byteLength;
