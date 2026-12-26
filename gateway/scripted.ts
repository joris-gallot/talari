// A gateway on the other end of a socket, for tests: it answers each request as the test scripts it.
import type { Transport } from "./client";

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
