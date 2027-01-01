// The gateway connections: the gateways kept, each connected and reconnected on its own, and the one the window shows.
import { appInfo, batch, platform, type Signal, signal, Storage } from "nsh";
import { Secrets, type SecretsModule } from "talari-native";
import { type Agent, agentAt, gatewayOf, type Profile, profileOf } from "../gateway/agent";
import { causeOf, type CloseCause, GatewayClient, type ProfileRequests } from "../gateway/client";
import { codeOf, messageOf } from "../gateway/errors";
import type { GatewayEvent, RawEvent } from "../gateway/events";
import type { ParsedAddress } from "../gateway/protocol";
import type { RequestRecord } from "../gateway/requestlog";
import { defaultProfileId } from "../gateway/profiles";
import { type Fetch, GatewayRest } from "../gateway/rest";
import { emitter } from "./emitter";

// A browser has no credential store: the web demo's gateway takes no token, and none is kept.
let keychain: SecretsModule =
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

/** A gateway Talari keeps: its token is in the keychain, under its origin. */
export interface SavedGateway {
  /** Stays the same as long as the gateway is kept. */
  id: string;
  /** What the user calls it; its address until renamed. */
  name: string;
  origin: string;
}

export type ConnectionState =
  | { kind: "loading" }
  | { kind: "setup" }
  | { kind: "connecting"; attempt: number }
  | { kind: "ready" }
  | { kind: "offline"; cause: CloseCause; retryAt: number | null };

/** The gateway took the token, but the system's credential store would not keep it. */
export class TokenNotSaved extends Error {}

/** A kept gateway whose token the system's credential store no longer has. */
export class TokenMissing extends Error {
  override name = "TokenMissing";
}

/** The connection as the user reads it: the same words in the workspace's header and in Settings. */
export interface ConnectionStatus {
  tone: "ok" | "busy" | "off" | "error";
  label: string;
  /** What helps: trying again now, or another token. */
  remedy: "retry" | "token" | null;
}

const settingUp: ConnectionStatus = { tone: "off", label: "Not connected", remedy: null };
const connecting: ConnectionStatus = { tone: "busy", label: "Connecting", remedy: null };

/** How the connection of `id` (the gateway the window shows, by default) stands, in words (tracked where it is read). */
export function connectionStatus(id: string | null = shown()): ConnectionStatus {
  const now = id === shown() ? connectionState() : connectionStateOf(id);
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
  if (error instanceof TokenMissing) return { field: "token", message: "Talari no longer has this gateway's token. Paste it again." };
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

/** What is wrong with a typed address, by `parseAddress`'s reason. */
export const addressErrors: Record<Exclude<ParsedAddress, { ok: true }>["reason"], string> = {
  empty: "Enter the gateway's address, like http://127.0.0.1:9120.",
  invalid: "Enter an address like http://127.0.0.1:9120.",
  scheme: "Use an http:// or https:// address.",
};

// The gateway the window shows is kept in the app's storage by its origin, and the gateways kept beside it; each token
// in the system's credential store, under its origin.
const storageKey = "talari.connection";
const gatewaysKey = "talari.gateways";
const secretService = () => appInfo().id ?? "talari";
const backoffMs = [1_000, 2_000, 5_000, 10_000, 30_000];

/** One gateway's connection: its socket, where it stands, and its retries. */
interface Link {
  /** The kept gateway's id; an adopted one's (a test's, the demo's) is its origin. */
  readonly id: string;
  readonly origin: string;
  token: string;
  readonly state: Signal<ConnectionState>;
  readonly client: Signal<GatewayClient | null>;
  /** The profile its socket serves, kept while it is down. */
  served: string | null;
  generation: number;
  retryTimer?: number;
  /** The `fetch` its REST routes go through: a test adopting a scripted gateway gives its own. */
  fetch?: Fetch;
}

const loading: ConnectionState = { kind: "loading" };
const setup: ConnectionState = { kind: "setup" };

const gateways = signal<SavedGateway[]>([]);
const links = signal<readonly Link[]>([]);
const shown = signal<string | null>(null);
const restoring = signal(true);

const gatewayEvents = emitter<[event: GatewayEvent, gateway: string]>();
const rawGatewayEvents = emitter<[raw: RawEvent, gateway: string]>();
const gatewayReady = emitter<[gateway: string]>();
const gatewayForgotten = emitter<[gateway: string]>();
const gatewayShown = emitter<[gateway: string | null]>();
const gatewayRequests = emitter<[record: RequestRecord]>();

const linkOf = (id: string | null) => (id === null ? null : (links().find((link) => link.id === id) ?? null));

/** The shown gateway's address and token, `null` while the window shows none (tracked where it is read). */
export function connectionSettings(): ConnectionSettings | null {
  const link = linkOf(shown());
  return link ? { origin: link.origin, token: link.token } : null;
}

/** The gateways kept, in the order they were added (tracked where it is read). */
export const savedGateways = () => gateways();

/** The kept gateway the window shows (tracked where it is read). */
export function currentGateway(): SavedGateway | null {
  const id = shown();
  return id === null ? null : (gateways().find((gateway) => gateway.id === id) ?? null);
}

/** A gateway's name until the user gives one: its address without the scheme. */
export const gatewayName = (origin: string) => origin.replace(/^https?:\/\//, "");

/** Where the shown gateway's connection stands (tracked where it is read). */
export function connectionState(): ConnectionState {
  if (restoring()) return loading;
  return linkOf(shown())?.state() ?? setup;
}

/** Where the connection of the gateway `id` stands: `setup` when Talari has none to it (tracked where it is read). */
export function connectionStateOf(id: string | null): ConnectionState {
  return linkOf(id)?.state() ?? setup;
}

/** The shown gateway's client, `null` while it is down (tracked where it is read). */
export const gateway = () => linkOf(shown())?.client() ?? null;

/** The client of the gateway `id`, `null` while it is down or not kept (tracked where it is read). */
export const clientAt = (id: string) => linkOf(id)?.client() ?? null;

/** The id of the gateway the window shows: a kept gateway's, else (a test's, the demo's) its origin; `null` for none. */
export const gatewayId = (): string | null => shown();

/**
 * The agent `profile` names on the gateway `id`: itself, else the profile its socket serves (a gateway without
 * profiles, or one whose list is not read yet), else Hermes' default.
 */
export const agentOn = (id: string, profile: Profile | null | undefined): Agent => agentAt(id, profile || linkOf(id)?.served || defaultProfileId);

/** The agent `profile` names on the gateway the window shows, as `agentOn` says. */
export const agentOf = (profile: Profile | null | undefined): Agent => agentOn(shown() ?? "", profile);

/** The REST routes of the gateway `id` (the shown one by default) of no agent; `null` when Talari has no connection to it. */
export const gatewayApi = (id: string | null = shown()): GatewayRest | null => restOf(linkOf(id), null);

/** `agent`'s REST routes; `null` when Talari has no connection to its gateway. */
export const agentApi = (agent: Agent): GatewayRest | null => restOf(linkOf(gatewayOf(agent)), profileOf(agent));

/** `agent`'s requests over its gateway's socket; `null` while it is down. */
export function agentRequests(agent: Agent): ProfileRequests | null {
  return linkOf(gatewayOf(agent))?.client()?.forProfile(profileOf(agent)) ?? null;
}

function restOf(link: Link | null, profile: string | null): GatewayRest | null {
  return link ? new GatewayRest(link.origin, link.token, profile, link.fetch, undefined, requestsHeard ? gatewayRequests.emit : undefined) : null;
}

/** Hears every event of each gateway, with the gateway it came from, across reconnections. */
export const onGatewayEvent = gatewayEvents.on;

/** Hears every event as it came, before it is decoded, with its gateway, across reconnections. */
export const onRawGatewayEvent = rawGatewayEvents.on;

/** Runs each time a gateway's connection becomes ready (the first one and every reconnection). */
export const onGatewayReady = gatewayReady.on;

/** Runs once a gateway is removed or disconnected from: what a store kept of it goes with it. */
export const onGatewayForgotten = gatewayForgotten.on;

/** Runs when the window moves to another gateway, or to none: what it showed of the one before goes. */
export const onGatewayShown = gatewayShown.on;

// Whether something hears the requests (the request log): until then, they are not described.
let requestsHeard = false;

/** Hears each request to every gateway as it ends, socket or HTTP, across reconnections (`RequestRecord`). */
export function onGatewayRequest(listener: (record: RequestRecord) => void): () => void {
  if (!requestsHeard) for (const link of links()) link.client()?.onRequest(gatewayRequests.emit);
  requestsHeard = true;
  return gatewayRequests.on(listener);
}

/** Reads the kept gateways and connects to each whose token the keychain has, showing the one shown last. */
export async function restoreConnection() {
  gateways.set(await readGateways());
  const saved = await Storage.getItem(storageKey).catch(() => null);
  // Versions before the credential store saved the token here too: it moves there now.
  const parsed = saved ? (JSON.parse(saved) as { origin?: string; token?: string }) : null;
  const origin = parsed?.origin;
  const token = parsed?.token ?? null;
  // Versions before several gateways kept only the connected one: it becomes the first kept.
  if (origin) await remember(origin);
  if (origin && token) await moveToken(origin, token);
  const opened: Link[] = [];
  for (const kept of gateways()) {
    const secret = kept.origin === origin && token ? token : await keychain.get(secretService(), kept.origin).catch(() => null);
    if (secret) opened.push(linkTo(kept.id, kept.origin, secret));
  }
  const first = opened.find((link) => link.origin === origin) ?? opened[0] ?? null;
  batch(() => {
    links.set(opened);
    shown.set(first?.id ?? null);
    restoring.set(false);
  });
  if (first && first.origin !== origin) await save(first.origin);
  for (const link of opened) void open(link, 0);
}

/**
 * Connects to a gateway, a new one or one kept with a new token, keeps it once it accepted the token and the keychain
 * kept it, and shows it; `name` names a new one. The other gateways stay connected.
 */
export async function connectWith(next: ConnectionSettings, name?: string): Promise<void> {
  const client = await connector(next.origin, next.token);
  try {
    await keychain.set(secretService(), next.origin, next.token);
  } catch (error) {
    void client.close();
    throw new TokenNotSaved(messageOf(error, String(error)));
  }
  await remember(next.origin, name);
  const kept = gateways().find((gateway) => gateway.origin === next.origin);
  if (!kept) return void client.close();
  const link = linkOf(kept.id);
  if (link) {
    link.token = next.token;
    takeOver(link, client);
  } else {
    const made = linkTo(kept.id, kept.origin, next.token);
    links.set([...links(), made]);
    adopt(made, client);
  }
  show(kept.id);
}

/**
 * Shows a kept gateway. One Talari is not connected to yet is connected to first, with the token the keychain has
 * for it; refused, the window stays where it was.
 */
export async function switchGateway(id: string): Promise<void> {
  const kept = gateways().find((gateway) => gateway.id === id);
  if (!kept) return;
  if (linkOf(id)) return show(id);
  const token = await keychain.get(secretService(), kept.origin).catch(() => null);
  if (!token) throw new TokenMissing();
  const client = await connector(kept.origin, token);
  if (!linkOf(id)) {
    const made = linkTo(id, kept.origin, token);
    links.set([...links(), made]);
    adopt(made, client);
  } else void client.close();
  show(id);
}

/** Shows the gateway `id` when Talari is connected to it, as a conversation of one of its agents opens. */
export function showGateway(id: string) {
  if (linkOf(id)) show(id);
}

/** Names a kept gateway; an empty name gives it back its address. */
export async function renameGateway(id: string, name: string): Promise<void> {
  const trimmed = name.trim();
  await keepGateways(gateways().map((gateway) => (gateway.id === id ? { ...gateway, name: trimmed || gatewayName(gateway.origin) } : gateway)));
}

/** Forgets a kept gateway and its token; the window, when it showed it, moves to another, else to the connect page. */
export async function removeGateway(id: string): Promise<void> {
  const link = linkOf(id);
  const kept = gateways().find((gateway) => gateway.id === id);
  if (!link && !kept) return;
  if (link) {
    link.generation++;
    clearTimeout(link.retryTimer);
    const client = link.client();
    batch(() => {
      link.client.set(null);
      links.set(links().filter((other) => other !== link));
    });
    await client?.close();
  }
  if (kept) {
    await keychain.remove(secretService(), kept.origin).catch(() => {});
    await keepGateways(gateways().filter((gateway) => gateway.id !== id));
  }
  gatewayForgotten.emit(id);
  if (shown() !== id) return;
  const next = links()[0] ?? null;
  if (next) await save(next.origin);
  else await Storage.removeItem(storageKey).catch(() => {});
  shown.set(next?.id ?? null);
  gatewayShown.emit(next?.id ?? null);
}

/** Forgets the gateway the window shows and its token. */
export async function disconnect() {
  const id = shown();
  if (id !== null) await removeGateway(id);
}

function show(id: string) {
  const link = linkOf(id);
  if (!link || shown() === id) return;
  shown.set(id);
  void save(link.origin);
  gatewayShown.emit(id);
}

function save(origin: string): Promise<void> {
  return Storage.setItem(storageKey, JSON.stringify({ origin })).catch(() => {});
}

async function readGateways(): Promise<SavedGateway[]> {
  const saved = await Storage.getItem(gatewaysKey).catch(() => null);
  let parsed: unknown = null;
  try {
    parsed = saved ? JSON.parse(saved) : null;
  } catch {
    // Unreadable: the gateways start over, and the shown one is kept again below.
  }
  if (!Array.isArray(parsed)) return [];
  const kept: SavedGateway[] = [];
  for (const entry of parsed as Partial<SavedGateway>[]) {
    const { id, name, origin } = entry ?? {};
    if (typeof id === "string" && typeof origin === "string" && !kept.some((gateway) => gateway.origin === origin))
      kept.push({ id, origin, name: typeof name === "string" && name.trim() ? name : gatewayName(origin) });
  }
  return kept;
}

async function keepGateways(next: SavedGateway[]) {
  gateways.set(next);
  await Storage.setItem(gatewaysKey, JSON.stringify(next)).catch(() => {});
}

async function remember(origin: string, name?: string) {
  const named = name?.trim();
  const known = gateways().find((gateway) => gateway.origin === origin);
  if (!known) await keepGateways([...gateways(), { id: crypto.randomUUID(), origin, name: named || gatewayName(origin) }]);
  else if (named && named !== known.name) await renameGateway(known.id, named);
}

/**
 * Moves the shown gateway's connection to a new token once the gateway accepted it and the keychain kept it. Until
 * then the current connection carries on; a refusal throws as `connectWith` does.
 */
export async function replaceToken(token: string): Promise<void> {
  const link = linkOf(shown());
  if (!link) return;
  const client = await connector(link.origin, token);
  try {
    await keychain.set(secretService(), link.origin, token);
  } catch (error) {
    void client.close();
    throw new TokenNotSaved(messageOf(error, String(error)));
  }
  link.token = token;
  takeOver(link, client);
}

// The gateway's connection moves to `client`, the one before closed.
function takeOver(link: Link, client: GatewayClient) {
  link.generation++;
  clearTimeout(link.retryTimer);
  const previous = link.client();
  link.client.set(null);
  void previous?.close();
  adopt(link, client);
}

async function moveToken(origin: string, token: string) {
  try {
    await keychain.set(secretService(), origin, token);
    await save(origin);
  } catch {
    // The store did not answer: the token stays where it was until the next start.
  }
}

function linkTo(id: string, origin: string, token: string): Link {
  return { id, origin, token, state: signal<ConnectionState>({ kind: "connecting", attempt: 0 }), client: signal<GatewayClient | null>(null), served: null, generation: 0 };
}

type Connector = (origin: string, token: string) => Promise<GatewayClient>;
let connector: Connector = (origin, token) => GatewayClient.connect(origin, token);

/** Tests connect through `connect`, and keep tokens in `secrets`, in place of the network and the system's store. */
export function scriptConnections(connect: Connector, secrets: SecretsModule) {
  connector = connect;
  keychain = secrets;
}

/**
 * Takes a client already connected to `origin` as that gateway's connection, and shows it: tests give one over a
 * scripted gateway, and `fetch` for its REST routes. Adopted again, it stands for a reconnection: the window stays.
 */
export function adoptGateway(client: GatewayClient, origin: string, fetch?: Fetch) {
  const known = linkOf(origin);
  const link = known ?? linkTo(origin, origin, "");
  if (!known) links.set([...links(), link]);
  if (fetch) link.fetch = fetch;
  restoring.set(false);
  link.generation++;
  clearTimeout(link.retryTimer);
  adopt(link, client);
  if (!known || shown() === null) show(origin);
}

/** Retries now the connection of the gateway `id` (the shown one by default), while it is down. */
export function reconnectNow(id: string | null = shown()) {
  const link = linkOf(id);
  if (link && link.state().kind === "offline") void open(link, 0);
}

async function open(link: Link, tries: number) {
  const mine = ++link.generation;
  clearTimeout(link.retryTimer);
  link.state.set({ kind: "connecting", attempt: tries });
  let client: GatewayClient;
  try {
    client = await connector(link.origin, link.token);
  } catch (error) {
    if (mine !== link.generation) return;
    link.state.set({ kind: "offline", cause: causeOf(codeOf(error)), retryAt: null });
    // A refused token will not get better by waiting.
    if (codeOf(error) !== "unauthorized") scheduleRetry(link, tries + 1);
    return;
  }
  if (mine !== link.generation || !links().includes(link)) return void client.close();
  adopt(link, client);
}

function adopt(link: Link, client: GatewayClient) {
  const mine = link.generation;
  client.onEvent((event) => gatewayEvents.emit(event, link.id));
  client.onRawEvent((raw) => rawGatewayEvents.emit(raw, link.id));
  if (requestsHeard) client.onRequest(gatewayRequests.emit);
  client.onClose((cause) => {
    if (mine !== link.generation) return;
    link.client.set(null);
    if (cause === "unauthorized") link.state.set({ kind: "offline", cause, retryAt: null });
    else scheduleRetry(link, 0, cause);
  });
  link.served = client.profile;
  batch(() => {
    link.client.set(client);
    link.state.set({ kind: "ready" });
  });
  gatewayReady.emit(link.id);
}

function scheduleRetry(link: Link, tries: number, cause?: CloseCause) {
  const delay = backoffMs[Math.min(tries, backoffMs.length - 1)];
  const previous = link.state();
  link.state.set({ kind: "offline", cause: cause ?? (previous.kind === "offline" ? previous.cause : "lost"), retryAt: Date.now() + delay });
  const mine = link.generation;
  link.retryTimer = setTimeout(() => {
    if (mine === link.generation) void open(link, tries);
  }, delay);
}
