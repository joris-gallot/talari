// The gateway connection: its saved settings, its state, and reconnecting after a loss.
import { appInfo, signal, Storage } from "nsh";
import { Secrets } from "talari-native";
import { type CloseCause, GatewayClient, RpcError } from "../gateway/client";
import type { GatewayEvent } from "../gateway/protocol";
import { SessionsApi } from "../gateway/sessions-api";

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

// The origin and the profile picked are kept in the app's storage; the token in the system's credential store, under
// the origin.
const storageKey = "talari.connection";
const secretService = () => appInfo().id ?? "talari";
const backoffMs = [1_000, 2_000, 5_000, 10_000, 30_000];

const settings = signal<ConnectionSettings | null>(null);
const state = signal<ConnectionState>({ kind: "loading" });
const current = signal<GatewayClient | null>(null);
// The profile the connection opens on; `null` for the one the gateway was started with.
const profile = signal<string | null>(null);

let retryTimer: number | undefined;
let generation = 0;
const eventListeners = new Set<(event: GatewayEvent) => void>();
const readyListeners = new Set<() => void>();
const profileListeners = new Set<() => void>();

/** The saved settings, `null` before the first connection (tracked where it is read). */
export const connectionSettings = () => settings();

/** Where the connection stands (tracked where it is read). */
export const connectionState = () => state();

/** The connected client, `null` while offline (tracked where it is read). */
export const gateway = () => current();

/** The profile the connection opens on, `null` for the gateway's own (tracked where it is read). */
export const connectionProfile = () => profile();

/** The gateway's REST routes, on the connection's profile; `null` before the first connection. */
export function gatewayApi(): SessionsApi | null {
  const saved = settings();
  return saved ? new SessionsApi(saved.origin, saved.token, profile()) : null;
}

/** Runs as the connection leaves a profile for another, before it reopens: what the window held was that profile's. */
export function onProfileChange(listener: () => void): () => void {
  profileListeners.add(listener);
  return () => profileListeners.delete(listener);
}

/** Hears every gateway event, across reconnections. */
export function onGatewayEvent(listener: (event: GatewayEvent) => void): () => void {
  eventListeners.add(listener);
  return () => eventListeners.delete(listener);
}

/** Runs each time a connection becomes ready (the first one and every reconnection). */
export function onGatewayReady(listener: () => void): () => void {
  readyListeners.add(listener);
  return () => readyListeners.delete(listener);
}

/** Reads the saved settings and connects when there are some. */
export async function restoreConnection() {
  const saved = await Storage.getItem(storageKey).catch(() => null);
  // Versions before the credential store saved the token here too: it moves there now.
  const parsed = saved ? (JSON.parse(saved) as { origin?: string; token?: string; profile?: unknown }) : null;
  const origin = parsed?.origin;
  profile.set(typeof parsed?.profile === "string" && parsed.profile ? parsed.profile : null);
  let token = parsed?.token ?? null;
  if (origin && token) await moveToken(origin, token);
  else if (origin) token = await Secrets.get(secretService(), origin).catch(() => null);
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
    await Secrets.set(secretService(), next.origin, next.token);
  } catch (error) {
    generation++;
    void client.close();
    state.set({ kind: "setup" });
    throw new TokenNotSaved(String(error instanceof Error ? error.message : error));
  }
  profile.set(null);
  await save(next.origin);
  settings.set(next);
  adopt(client, next);
}

/** Moves the connection to another profile of the same gateway, kept for the next launch. */
export function switchProfile(name: string | null) {
  const saved = settings();
  if (!saved || name === profile()) return;
  for (const listener of profileListeners) listener();
  profile.set(name);
  void save(saved.origin);
  generation++;
  clearTimeout(retryTimer);
  const previous = current();
  current.set(null);
  void previous?.close();
  void open(saved, 0);
}

function save(origin: string): Promise<void> {
  const name = profile();
  return Storage.setItem(storageKey, JSON.stringify(name ? { origin, profile: name } : { origin })).catch(() => {});
}

/**
 * Moves the connection to a new token for the same gateway once the gateway accepted it and the keychain kept it.
 * Until then the current connection carries on; a refusal throws as `connectWith` does.
 */
export async function replaceToken(token: string): Promise<void> {
  const saved = settings();
  if (!saved) return;
  const next = { origin: saved.origin, token };
  const client = await GatewayClient.connect(next.origin, next.token, profile());
  try {
    await Secrets.set(secretService(), next.origin, next.token);
  } catch (error) {
    void client.close();
    throw new TokenNotSaved(String(error instanceof Error ? error.message : error));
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
    await Secrets.set(secretService(), origin, token);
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
  if (origin) await Secrets.remove(secretService(), origin).catch(() => {});
  await Storage.removeItem(storageKey).catch(() => {});
  profile.set(null);
  settings.set(null);
  state.set({ kind: "setup" });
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
    return await GatewayClient.connect(next.origin, next.token, profile());
  } catch (error) {
    const cause: CloseCause = error instanceof RpcError && typeof error.code === "string" ? (error.code as CloseCause) : "lost";
    state.set({ kind: "offline", cause, retryAt: null });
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
    if (error instanceof RpcError && error.code === "unauthorized") return;
    // The profile is gone from the gateway (deleted or renamed): its own one takes its place.
    if (error instanceof RpcError && error.code === "profile-unknown" && profile()) return switchProfile(null);
    scheduleRetry(next, tries + 1);
  }
}

function adopt(client: GatewayClient, next: ConnectionSettings) {
  const mine = generation;
  client.onEvent((event) => {
    for (const listener of eventListeners) listener(event);
  });
  client.onClose((cause) => {
    if (mine !== generation) return;
    current.set(null);
    if (cause === "unauthorized") state.set({ kind: "offline", cause, retryAt: null });
    else scheduleRetry(next, 0, cause);
  });
  current.set(client);
  state.set({ kind: "ready" });
  for (const listener of readyListeners) listener();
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
