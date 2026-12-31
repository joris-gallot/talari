// The gateway connection: its saved settings, its state, and reconnecting after a loss.
import { appInfo, platform, signal, Storage } from "nsh";
import { Secrets, type SecretsModule } from "talari-native";
import { causeOf, type CloseCause, GatewayClient } from "../gateway/client";
import { codeOf, messageOf } from "../gateway/errors";
import type { GatewayEvent, RawEvent } from "../gateway/events";
import type { RequestRecord } from "../gateway/requestlog";
import { defaultProfileId } from "../gateway/profiles";
import { type Fetch, GatewayRest } from "../gateway/rest";
import { emitter } from "./emitter";

// A browser has no credential store: the web demo's gateway takes no token, and none is kept.
const keychain: SecretsModule =
  platform.os === "web"
    ? {
        get: async () => null,
        set: async () => {
          throw new Error("The web demo keeps no token.");
        },
        remove: async () => {},
      }
    : Secrets;

export interface ConnectionSettings {
  /** The gateway's origin, as `parseAddress` gives it. */
  origin: string;
  token: string;
}

export type ConnectionState =
  | { kind: "loading" }
  | { kind: "setup" }
  | { kind: "connecting"; attempt: number }
  | { kind: "ready" }
  | { kind: "offline"; cause: CloseCause; retryAt: number | null };

/** The gateway took the token, but the system's credential store would not keep it. */
export class TokenNotSaved extends Error {}

/** The connection as the user reads it: the same words in the workspace's header and in Settings. */
export interface ConnectionStatus {
  tone: "ok" | "busy" | "off" | "error";
  label: string;
  /** What helps: trying again now, or another token. */
  remedy: "retry" | "token" | null;
}

const settingUp: ConnectionStatus = { tone: "off", label: "Not connected", remedy: null };
const connecting: ConnectionStatus = { tone: "busy", label: "Connecting", remedy: null };

export function connectionStatus(): ConnectionStatus {
  const now = state();
  switch (now.kind) {
    case "ready":
      return { tone: "ok", label: "Connected", remedy: null };
    case "offline":
      return now.cause === "unauthorized"
        ? { tone: "error", label: "Token refused", remedy: "token" }
        : { tone: "off", label: "Reconnecting", remedy: "retry" };
    case "setup":
      return settingUp;
    case "loading":
    case "connecting":
      return connecting;
  }
}

/** Where a failed connection or token check went wrong, and what to tell the person typing. */
export function connectFailure(error: unknown): { field: "address" | "token"; message: string } {
  if (error instanceof TokenNotSaved)
    return { field: "token", message: "Could not save the token in your keychain. Allow Talari to use it, then try again." };
  return connectFailures[causeOf(codeOf(error))];
}

const unreachable = { field: "address", message: "Could not reach the gateway. Check the address and your tunnel or network." } as const;

const connectFailures: Record<CloseCause, { field: "address" | "token"; message: string }> = {
  unauthorized: { field: "token", message: "The gateway refused this token. Copy it again from the server." },
  refused: { field: "address", message: "The gateway refused the connection: chat may be disabled on it." },
  "not-ready": { field: "address", message: "The gateway is starting. Try again in a moment." },
  timeout: { field: "address", message: "The gateway did not answer. Check the address and that it is running." },
  lost: unreachable,
  closed: unreachable,
};

/** What a command says when there is no gateway to send it to. */
export const offlineLine = "Talari is not connected to the gateway.";

export const missingToken = "Paste the gateway's session token.";

// The origin is kept in the app's storage; the token in the system's credential store, under the origin.
const storageKey = "talari.connection";
const secretService = () => appInfo().id ?? "talari";
const backoffMs = [1_000, 2_000, 5_000, 10_000, 30_000];

const settings = signal<ConnectionSettings | null>(null);
const state = signal<ConnectionState>({ kind: "loading" });
const current = signal<GatewayClient | null>(null);

let retryTimer: number | undefined;
let generation = 0;
const gatewayEvents = emitter<[event: GatewayEvent]>();
const rawGatewayEvents = emitter<[raw: RawEvent]>();
const gatewayReady = emitter<[]>();
const gatewayForgotten = emitter<[]>();
const gatewayRequests = emitter<[record: RequestRecord]>();

// The `fetch` the REST routes go through: a test adopting a scripted gateway gives its own.
let restFetch: Fetch | undefined;

/** The saved settings, `null` before the first connection (tracked where it is read). */
export const connectionSettings = () => settings();

/** Where the connection stands (tracked where it is read). */
export const connectionState = () => state();

/** The connected client, `null` while offline (tracked where it is read). */
export const gateway = () => current();

/** The gateway's REST routes for `profile`'s conversations (`null`: a gateway without profiles); `null` before the first connection. */
/**
 * The agent `profile` routes to: itself, else the profile the socket serves (a gateway without profiles, or one whose
 * list is not read yet). What Talari keeps by agent is keyed by it.
 */
export const agentOf = (profile: string | null | undefined): string => profile || gateway()?.profile || defaultProfileId;

export function gatewayApi(profile: string | null = null): GatewayRest | null {
  const saved = settings();
  return saved ? new GatewayRest(saved.origin, saved.token, profile, restFetch, undefined, requestsHeard ? gatewayRequests.emit : undefined) : null;
}

/** Hears every gateway event, across reconnections. */
export const onGatewayEvent = gatewayEvents.on;

/** Hears every gateway event as it came, before it is decoded, across reconnections. */
export const onRawGatewayEvent = rawGatewayEvents.on;

/** Runs each time a connection becomes ready (the first one and every reconnection). */
export const onGatewayReady = gatewayReady.on;

// Whether something hears the requests (the request log): until then, they are not described.
let requestsHeard = false;

/** Hears each request to the gateway as it ends, socket or HTTP, across reconnections (`RequestRecord`). */
export function onGatewayRequest(listener: (record: RequestRecord) => void): () => void {
  requestsHeard = true;
  current()?.onRequest(gatewayRequests.emit);
  return gatewayRequests.on(listener);
}

/** Runs once the user disconnected: what a store kept of that gateway goes with it, as the next may be another. */
export const onGatewayForgotten = gatewayForgotten.on;

/** Reads the saved settings and connects when there are some. */
export async function restoreConnection() {
  const saved = await Storage.getItem(storageKey).catch(() => null);
  // Versions before the credential store saved the token here too: it moves there now.
  const parsed = saved ? (JSON.parse(saved) as { origin?: string; token?: string }) : null;
  const origin = parsed?.origin;
  let token = parsed?.token ?? null;
  if (origin && token) await moveToken(origin, token);
  else if (origin) token = await keychain.get(secretService(), origin).catch(() => null);
  if (!origin || !token) {
    state.set({ kind: "setup" });
    return;
  }
  const next = { origin, token };
  settings.set(next);
  void open(next, 0);
}

/** Connects with new settings, and saves them once the gateway accepted them. */
export async function connectWith(next: ConnectionSettings): Promise<void> {
  const client = await attempt(next, 0);
  try {
    await keychain.set(secretService(), next.origin, next.token);
  } catch (error) {
    generation++;
    void client.close();
    state.set({ kind: "setup" });
    throw new TokenNotSaved(messageOf(error, String(error)));
  }
  await save(next.origin);
  settings.set(next);
  adopt(client, next);
}

function save(origin: string): Promise<void> {
  return Storage.setItem(storageKey, JSON.stringify({ origin })).catch(() => {});
}

/**
 * Moves the connection to a new token for the same gateway once the gateway accepted it and the keychain kept it.
 * Until then the current connection carries on; a refusal throws as `connectWith` does.
 */
export async function replaceToken(token: string): Promise<void> {
  const saved = settings();
  if (!saved) return;
  const next = { origin: saved.origin, token };
  const client = await GatewayClient.connect(next.origin, next.token);
  try {
    await keychain.set(secretService(), next.origin, next.token);
  } catch (error) {
    void client.close();
    throw new TokenNotSaved(messageOf(error, String(error)));
  }
  generation++;
  clearTimeout(retryTimer);
  const previous = current();
  current.set(null);
  void previous?.close();
  settings.set(next);
  adopt(client, next);
}

async function moveToken(origin: string, token: string) {
  try {
    await keychain.set(secretService(), origin, token);
    await save(origin);
  } catch {
    // The store did not answer: the token stays where it was until the next start.
  }
}

/** Forgets the settings and goes back to the connect page. */
export async function disconnect() {
  generation++;
  clearTimeout(retryTimer);
  const client = current();
  current.set(null);
  await client?.close();
  const origin = settings()?.origin;
  if (origin) await keychain.remove(secretService(), origin).catch(() => {});
  await Storage.removeItem(storageKey).catch(() => {});
  settings.set(null);
  state.set({ kind: "setup" });
  gatewayForgotten.emit();
}

/** Takes a client already connected to `origin` as the connection: tests give one over a scripted gateway, and `fetch` for its REST routes. */
export function adoptGateway(client: GatewayClient, origin: string, fetch?: Fetch) {
  if (fetch) restFetch = fetch;
  generation++;
  clearTimeout(retryTimer);
  settings.set({ origin, token: "" });
  adopt(client, { origin, token: "" });
}

/** Retries now, while offline. */
export function reconnectNow() {
  const saved = settings();
  if (saved && state().kind === "offline") void open(saved, 0);
}

async function attempt(next: ConnectionSettings, tries: number): Promise<GatewayClient> {
  generation++;
  clearTimeout(retryTimer);
  state.set({ kind: "connecting", attempt: tries });
  try {
    return await GatewayClient.connect(next.origin, next.token);
  } catch (error) {
    state.set({ kind: "offline", cause: causeOf(codeOf(error)), retryAt: null });
    throw error;
  }
}

async function open(next: ConnectionSettings, tries: number) {
  const mine = generation + 1;
  try {
    const client = await attempt(next, tries);
    if (mine !== generation) return void client.close();
    adopt(client, next);
  } catch (error) {
    if (mine !== generation) return;
    // A refused token will not get better by waiting.
    if (codeOf(error) === "unauthorized") return;
    scheduleRetry(next, tries + 1);
  }
}

function adopt(client: GatewayClient, next: ConnectionSettings) {
  const mine = generation;
  client.onEvent((event) => {
    gatewayEvents.emit(event);
  });
  client.onRawEvent((raw) => rawGatewayEvents.emit(raw));
  if (requestsHeard) client.onRequest(gatewayRequests.emit);
  client.onClose((cause) => {
    if (mine !== generation) return;
    current.set(null);
    if (cause === "unauthorized") state.set({ kind: "offline", cause, retryAt: null });
    else scheduleRetry(next, 0, cause);
  });
  current.set(client);
  state.set({ kind: "ready" });
  gatewayReady.emit();
}

function scheduleRetry(next: ConnectionSettings, tries: number, cause?: CloseCause) {
  const delay = backoffMs[Math.min(tries, backoffMs.length - 1)];
  const previous = state();
  state.set({ kind: "offline", cause: cause ?? (previous.kind === "offline" ? previous.cause : "lost"), retryAt: Date.now() + delay });
  const mine = generation;
  retryTimer = setTimeout(() => {
    if (mine === generation) void open(next, tries);
  }, delay);
}
