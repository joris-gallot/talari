// A gateway on the other end of a socket, and its REST routes, for tests: each request answered as the test scripts it.
import type { Transport } from "./client";
import type { Fetch } from "./rest";

type Reply = { result?: unknown; error?: unknown };

/** Answers requests with `answer`, at once or once its promise settles (a test holds a reply back that way). */
export class ScriptedGateway implements Transport {
  sent: Record<string, unknown>[] = [];
  closeCode: number | null = null;
  private inbox: (string | null)[] = [];
  private waiting: ((frame: string | null) => void) | null = null;

  constructor(private answer: (method: string, params: unknown) => Reply | Promise<Reply>) {}

  push(message: unknown) {
    this.deliver(JSON.stringify(message));
  }

  /** Sends an event of the session `sessionId`, as the gateway does. */
  event(type: string, sessionId: string, payload: Record<string, unknown> = {}) {
    this.push({ jsonrpc: "2.0", method: "event", params: { type, session_id: sessionId, payload } });
  }

  end(code: number) {
    this.closeCode = code;
    this.deliver(null);
  }

  async write(data: string) {
    const message = JSON.parse(data) as { id: string; method: string; params: unknown };
    this.sent.push(message);
    void Promise.resolve(this.answer(message.method, message.params)).then((reply) => this.push({ jsonrpc: "2.0", id: message.id, ...reply }));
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

/** The event that opens the handshake. */
export const gatewayReady = (resumed: boolean) => ({
  jsonrpc: "2.0",
  method: "event",
  params: { type: "gateway.ready", payload: { heartbeat: false, resumed_handshake: resumed } },
});

export interface SentRequest {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: unknown;
}

/** The Webapp's REST routes, for tests: each answered by `route` with a status and a JSON body (bytes for a file), and kept in `sent`. */
export function scriptedRest(route: (method: string, url: string) => [number, unknown] | Promise<[number, unknown]>): { fetch: Fetch; sent: SentRequest[] } {
  const sent: SentRequest[] = [];
  const fetch: Fetch = async (url, init) => {
    const method = init?.method ?? "GET";
    sent.push({ method, url, headers: init?.headers ?? {}, body: typeof init?.body === "string" ? JSON.parse(init.body) : init?.body });
    const [status, payload] = await route(method, url);
    return {
      ok: status < 400,
      status,
      json: async () => payload,
      arrayBuffer: async () => {
        const bytes = payload instanceof Uint8Array ? payload : new TextEncoder().encode(JSON.stringify(payload));
        const copy = new ArrayBuffer(bytes.byteLength);
        new Uint8Array(copy).set(bytes);
        return copy;
      },
    };
  };
  return { fetch, sent };
}
