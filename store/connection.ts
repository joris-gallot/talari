// The gateway connections: the gateways kept, each connected and reconnected on its own.
import fs from "fs/promises";
import { appInfo, batch, platform, type Signal, signal, Storage, untracked } from "nsh";
import os from "os";
import { Secrets, type SecretsModule } from "talari-native";
import { type Agent, agentAt, gatewayOf, type Profile, profileOf } from "../gateway/agent";
import { causeOf, type CloseCause, GatewayClient, type ProfileRequests } from "../gateway/client";
import { codeOf, messageOf } from "../gateway/errors";
import type { GatewayEvent, RawEvent } from "../gateway/events";
import type { ParsedAddress } from "../gateway/protocol";
import type { RequestRecord } from "../gateway/requestlog";
import { defaultProfileId } from "../gateway/profiles";
import { type Fetch, GatewayRest } from "../gateway/rest";
import { isSshOrigin } from "../gateway/ssh";
import { emitter } from "./emitter";
import { closeTunnel, reachGateway, SshFailed } from "./tunnels";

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
  | { kind: "offline"; cause: CloseCause; retryAt: number | null; reason?: string };

/** The gateway took the token, but the system's credential store would not keep it. */
export class TokenNotSaved extends Error {}

/** A gateway that is a kept one's Hermes reached at another address (`name`, the kept one's). */
export class SameGateway extends Error {
  override name = "SameGateway";
  constructor(readonly gateway: string) {
    super(`The same Hermes as ${gateway}`);
  }
}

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
  /** The gateway it is about, the one the remedy helps; `null` for none. */
  gateway: string | null;
}

/**
 * How the connection of the gateway `id` stands, in words; without `id`, Talari's as a whole: every gateway's when
 * they all stand alike, else the first one that is not connected, named when there are several (tracked where it is read).
 */
export function connectionStatus(id?: string): ConnectionStatus {
  if (id !== undefined) return statusOf(connectionStateOf(id), id);
  if (restoring()) return statusOf(loading, null);
  const all = links();
  if (!all.length) return statusOf(setup, null);
  const troubled = all.find((link) => link.state().kind !== "ready");
  if (!troubled) return statusOf({ kind: "ready" }, all.length === 1 ? all[0]!.id : null);
  const status = statusOf(troubled.state(), troubled.id);
  return all.length > 1 ? { ...status, label: `${gatewayLabel(troubled.id)}: ${status.label}` } : status;
}

function statusOf(now: ConnectionState, gateway: string | null): ConnectionStatus {
  switch (now.kind) {
    case "ready":
      return { tone: "ok", label: "Connected", remedy: null, gateway };
    case "offline":
      return now.cause === "unauthorized"
        ? { tone: "error", label: "Token refused", remedy: "token", gateway }
        : { tone: "off", label: "Reconnecting", remedy: "retry", gateway };
    case "setup":
      return { tone: "off", label: "Not connected", remedy: null, gateway };
    case "loading":
    case "connecting":
      return { tone: "busy", label: "Connecting", remedy: null, gateway };
  }
}

/** Where a failed connection or token check went wrong, and what to tell the person typing. */
export function connectFailure(error: unknown): { field: "address" | "token"; message: string } {
  if (error instanceof TokenMissing) return { field: "token", message: "Talari no longer has this gateway's token. Paste it again." };
  if (error instanceof TokenNotSaved)
    return { field: "token", message: "Could not save the token in your keychain. Allow Talari to use it, then try again." };
  if (error instanceof SshFailed) return { field: "address", message: error.message };
  if (error instanceof SameGateway) return { field: "address", message: `This is the Hermes of “${error.gateway}”, which Talari already keeps.` };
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

/** How a gateway is reached: its Webapp's address and token, or its server over SSH. */
export type ConnectWay = "address" | "ssh";

export const connectWays: readonly { value: ConnectWay; label: string }[] = [
  { value: "address", label: "Address" },
  { value: "ssh", label: "SSH" },
];

/** The Server field's help: what Talari does with it. */
export const serverHelp = "Talari runs ssh with your keys, then reads the Webapp's address and token on the server.";

/** What is wrong with a typed address, by `parseAddress`'s reason. */
export const addressErrors: Record<Exclude<ParsedAddress, { ok: true }>["reason"], string> = {
  empty: "Enter the gateway's address, like http://127.0.0.1:9120.",
  invalid: "Enter an address like http://127.0.0.1:9120.",
  scheme: "Use an http:// or https:// address.",
};

// The gateways kept are in the app's storage, each token in the system's credential store, under its origin. Versions
// before several gateways kept the connected one's origin (and before that its token) under `storageKey`.
const storageKey = "talari.connection";
const gatewaysKey = "talari.gateways";
const secretService = () => appInfo().id ?? "talari";
const backoffMs = [1_000, 2_000, 5_000, 10_000, 30_000];

/** One gateway's connection: its socket, where it stands, and its retries. */
interface Link {
  /** The kept gateway's id; an adopted one's (a test's, the demo's) is its origin. */
  readonly id: string;
  readonly origin: string;
  /** Where it answers: its origin, or the tunnel of one reached over SSH once it is open. */
  address: string;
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
const restoring = signal(true);

const gatewayEvents = emitter<[event: GatewayEvent, gateway: string]>();
const rawGatewayEvents = emitter<[raw: RawEvent, gateway: string]>();
const gatewayReady = emitter<[gateway: string]>();
const gatewayForgotten = emitter<[gateway: string]>();
const disconnected = emitter<[]>();
const gatewayRequests = emitter<[record: RequestRecord]>();

const linkOf = (id: string | null) => (id === null ? null : (links().find((link) => link.id === id) ?? null));

/** Whether Talari keeps a connection to a gateway, else the connect page shows (tracked where it is read). */
export const hasGateways = () => links().length > 0;

/**
 * Whether the gateway `id` is making its first attempt to connect, at launch or retried by hand, rather than retrying on
 * its own after a failure (tracked where it is read).
 */
export function firstConnecting(id: string | null): boolean {
  const now = connectionStateOf(id);
  return now.kind === "loading" || (now.kind === "connecting" && now.attempt === 0);
}

/** Whether Talari is still reading the gateways it keeps, at launch (tracked where it is read). */
export const restoringGateways = () => restoring();

/** The gateways Talari keeps a connection to, in the order they were added (tracked where it is read). */
export const gatewayIds = (): string[] => links().map((link) => link.id);

/** The gateways kept, in the order they were added (tracked where it is read). */
export const savedGateways = () => gateways();

/** A gateway's name until the user gives one: its address without the scheme. */
export const gatewayName = (origin: string) => origin.replace(/^(?:https?|ssh):\/\//, "");

/** What the user calls the gateway `id`: its name, else its address (tracked where it is read). */
export function gatewayLabel(id: string): string {
  const kept = gateways().find((gateway) => gateway.id === id);
  return kept?.name ?? gatewayName(linkOf(id)?.origin ?? id);
}

/** Why the gateway `id` could not be reached over SSH, while its connection is down for it (tracked where it is read). */
export function connectionReason(id: string): string | null {
  const state = linkOf(id)?.state();
  return state?.kind === "offline" ? (state.reason ?? null) : null;
}

/** Whether the gateway `id` is reached over SSH, its token read on its server each time its tunnel opens. */
export const reachedOverSsh = (id: string) => isSshOrigin(gateways().find((gateway) => gateway.id === id)?.origin ?? "");

/** Where the connection of the gateway `id` stands: `setup` when Talari has none to it (tracked where it is read). */
export function connectionStateOf(id: string | null): ConnectionState {
  return linkOf(id)?.state() ?? setup;
}

/** The client of the gateway `id`, `null` while it is down or not kept (tracked where it is read). */
export const clientAt = (id: string) => linkOf(id)?.client() ?? null;

/**
 * The agent `profile` names on the gateway `id`: itself, else the profile its socket serves (a gateway without
 * profiles, or one whose list is not read yet), else Hermes' default.
 */
export const agentOn = (id: string, profile: Profile | null | undefined): Agent => agentAt(id, profile || linkOf(id)?.served || defaultProfileId);

/** The agent `profile` names on the first gateway kept, as `agentOn` says: where nothing says which gateway. */
export const agentOf = (profile: Profile | null | undefined): Agent => agentOn(links()[0]?.id ?? "", profile);

/** The REST routes of the gateway `id` of no agent; `null` when Talari has no connection to it. */
export const gatewayApi = (id: string): GatewayRest | null => restOf(linkOf(id), null);

/** `agent`'s REST routes; `null` when Talari has no connection to its gateway. */
export const agentApi = (agent: Agent): GatewayRest | null => restOf(linkOf(gatewayOf(agent)), profileOf(agent));

/** `agent`'s requests over its gateway's socket; `null` while it is down. */
export function agentRequests(agent: Agent): ProfileRequests | null {
  return linkOf(gatewayOf(agent))?.client()?.forProfile(profileOf(agent)) ?? null;
}

function restOf(link: Link | null, profile: string | null): GatewayRest | null {
  return link ? new GatewayRest(link.address, link.token, profile, link.fetch, undefined, requestsHeard ? gatewayRequests.emit : undefined) : null;
}

/** Hears every event of each gateway, with the gateway it came from, across reconnections. */
export const onGatewayEvent = gatewayEvents.on;

/** Hears every event as it came, before it is decoded, with its gateway, across reconnections. */
export const onRawGatewayEvent = rawGatewayEvents.on;

/** Runs each time a gateway's connection becomes ready (the first one and every reconnection). */
export const onGatewayReady = gatewayReady.on;

/** Runs once a gateway is removed or disconnected from: what a store kept of it goes with it. */
export const onGatewayForgotten = gatewayForgotten.on;

/** Runs once Talari keeps no gateway: the window goes back to the connect page, and what it showed goes. */
export const onDisconnected = disconnected.on;

// Whether something hears the requests (the request log): until then, they are not described.
let requestsHeard = false;

/** Hears each request to every gateway as it ends, socket or HTTP, across reconnections (`RequestRecord`). */
export function onGatewayRequest(listener: (record: RequestRecord) => void): () => void {
  if (!requestsHeard) for (const link of links()) link.client()?.onRequest(gatewayRequests.emit);
  requestsHeard = true;
  return gatewayRequests.on(listener);
}

/** Reads the kept gateways and connects to each whose token the keychain has. */
export async function restoreConnection() {
  gateways.set(await readGateways());
  const saved = await Storage.getItem(storageKey).catch(() => null);
  const parsed = saved ? (JSON.parse(saved) as { origin?: string; token?: string }) : null;
  const origin = parsed?.origin;
  const token = parsed?.token ?? null;
  if (origin) await remember(origin);
  // Its token moves to the keychain; should it refuse, it stays here until the next launch.
  if (origin && token) await keychain.set(secretService(), origin, token).then(() => Storage.removeItem(storageKey)).catch(() => {});
  else if (origin) await Storage.removeItem(storageKey).catch(() => {});
  const opened: Link[] = [];
  for (const kept of gateways()) {
    // Over SSH, the token is read on the server as the tunnel opens.
    if (isSshOrigin(kept.origin)) {
      opened.push(linkTo(kept.id, kept.origin, ""));
      continue;
    }
    const secret = kept.origin === origin && token ? token : await keychain.get(secretService(), kept.origin).catch(() => null);
    if (secret) opened.push(linkTo(kept.id, kept.origin, secret));
  }
  batch(() => {
    links.set(opened);
    restoring.set(false);
  });
  for (const link of opened) void open(link, 0);
}

/**
 * Connects to a gateway, a new one or one kept with a new token, and keeps it once it accepted the token and the
 * keychain kept it; `name` names a new one. The other gateways stay connected.
 */
export async function connectWith(next: ConnectionSettings, name?: string): Promise<void> {
  const client = await connector(next.origin, next.token);
  refuseTwin(client, next.origin);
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
}

/** Where `hermes webapp` listens on this Mac, by default. */
export const localOrigin = "http://127.0.0.1:9120";

// The session token `hermes webapp` writes in Hermes' home; `null` where Talari cannot know the home (the web).
async function localTokenFile(): Promise<string | null> {
  if (platform.os === "web") return null;
  try {
    // Awaited: a test's stand-in for `os` answers through a promise.
    return `${await os.homedir()}/.hermes/webapp/session-token`;
  } catch {
    return null;
  }
}

const localFound = signal(false);

/** Whether Hermes' Webapp keeps a session token on this Mac and Talari keeps no gateway at its address (tracked where it is read). */
export const localHermes = () => localFound() && !gateways().some((gateway) => gateway.origin === localOrigin);

/** Looks for the token `hermes webapp` writes on this Mac, for the connect page to offer it. */
export async function findLocalHermes() {
  const file = await localTokenFile();
  localFound.set(!!file && (await fs.stat(file).then((stats) => stats.size > 0, () => false)));
}

/** Why connecting to the Hermes on this Mac failed, said for the user. */
export function localFailure(error: unknown): string {
  if (error instanceof TokenMissing) return "Talari could not read the Webapp's session token on this Mac.";
  if (error instanceof TokenNotSaved) return connectFailure(error).message;
  const cause = causeOf(codeOf(error));
  if (cause === "lost" || cause === "closed" || cause === "timeout") return "Hermes' Webapp is not running on this Mac. Start it with hermes webapp.";
  return connectFailure(error).message;
}

/** Connects to the Hermes on this Mac with the token its Webapp wrote, read as it is now, and keeps it as This Mac. */
export async function connectLocal(): Promise<void> {
  const file = await localTokenFile();
  const token = file ? (await fs.readFile(file, "utf8").catch(() => "")).trim() : "";
  if (!token) throw new TokenMissing();
  await connectWith({ origin: localOrigin, token }, "This Mac");
}

// The connections over SSH under way, by server: a second press waits for the first rather than opening another tunnel.
const reachingSsh = new Map<string, Promise<void>>();

/**
 * Connects to a gateway over SSH (`ssh://you@server`): the tunnel opened to its server's Webapp, with the token read
 * there, then kept, `name` naming a new one. Its token stays out of the keychain.
 */
export function connectSsh(origin: string, name?: string): Promise<void> {
  const under = reachingSsh.get(origin);
  if (under) return under;
  const attempt = sshConnection(origin, name).finally(() => reachingSsh.delete(origin));
  reachingSsh.set(origin, attempt);
  return attempt;
}

async function sshConnection(origin: string, name?: string): Promise<void> {
  const known = gateways().find((gateway) => gateway.origin === origin);
  if (known && linkOf(known.id)) return;
  const id = known?.id ?? crypto.randomUUID();
  let client: GatewayClient;
  let reached: { address: string; token: string };
  try {
    reached = await reachGateway(id, origin, true);
    client = await connector(reached.address, reached.token);
    refuseTwin(client, origin);
  } catch (error) {
    if (!known) closeTunnel(id);
    throw error;
  }
  await remember(origin, name, id);
  if (linkOf(id)) return void client.close();
  const made = linkTo(id, origin, reached.token, reached.address);
  links.set([...links(), made]);
  adopt(made, client);
}

/**
 * Closes `client` and refuses it when a gateway kept at another address reaches the same Hermes: kept twice, its
 * conversations would show twice, and share their ids across the two.
 */
function refuseTwin(client: GatewayClient, origin: string) {
  const instance = client.instance;
  if (!instance) return;
  const twin = untracked(links).find((link) => link.origin !== origin && untracked(link.client)?.instance === instance);
  if (!twin) return;
  void client.close();
  throw new SameGateway(gateways().find((gateway) => gateway.id === twin.id)?.name ?? twin.origin);
}

/** Connects to a kept gateway Talari has no connection to, with the token the keychain has for it. */
export async function connectKept(id: string): Promise<void> {
  const kept = gateways().find((gateway) => gateway.id === id);
  if (!kept || linkOf(id)) return;
  if (isSshOrigin(kept.origin)) return connectSsh(kept.origin);
  const token = await keychain.get(secretService(), kept.origin).catch(() => null);
  if (!token) throw new TokenMissing();
  const client = await connector(kept.origin, token);
  if (linkOf(id)) return void client.close();
  const made = linkTo(id, kept.origin, token);
  links.set([...links(), made]);
  adopt(made, client);
}

/** Names a kept gateway; an empty name gives it back its address. */
export async function renameGateway(id: string, name: string): Promise<void> {
  const trimmed = name.trim();
  await keepGateways(gateways().map((gateway) => (gateway.id === id ? { ...gateway, name: trimmed || gatewayName(gateway.origin) } : gateway)));
}

/** Forgets a gateway and its token; the last one gone, the window goes back to the connect page. */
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
  closeTunnel(id);
  if (kept) {
    await keychain.remove(secretService(), kept.origin).catch(() => {});
    await keepGateways(gateways().filter((gateway) => gateway.id !== id));
  }
  gatewayForgotten.emit(id);
  if (!links().length) disconnected.emit();
}

async function readGateways(): Promise<SavedGateway[]> {
  const saved = await Storage.getItem(gatewaysKey).catch(() => null);
  let parsed: unknown = null;
  try {
    parsed = saved ? JSON.parse(saved) : null;
  } catch {
    // Unreadable: the gateways start over.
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

async function remember(origin: string, name?: string, id: string = crypto.randomUUID()) {
  const named = name?.trim();
  const known = gateways().find((gateway) => gateway.origin === origin);
  if (!known) await keepGateways([...gateways(), { id, origin, name: named || gatewayName(origin) }]);
  else if (named && named !== known.name) await renameGateway(known.id, named);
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

function linkTo(id: string, origin: string, token: string, address = origin): Link {
  return { id, origin, address, token, state: signal<ConnectionState>({ kind: "connecting", attempt: 0 }), client: signal<GatewayClient | null>(null), served: null, generation: 0 };
}

type Connector = (origin: string, token: string) => Promise<GatewayClient>;
let connector: Connector = (origin, token) => GatewayClient.connect(origin, token);

/** Tests connect through `connect`, and keep tokens in `secrets`, in place of the network and the system's store. */
export function scriptConnections(connect: Connector, secrets: SecretsModule) {
  connector = connect;
  keychain = secrets;
}

/**
 * Takes a client already connected to `origin` as that gateway's connection: tests give one over a scripted gateway,
 * and `fetch` for its REST routes. Adopted again, it stands for a reconnection.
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
}

/** Retries now the connection of the gateway `id`, while it is down. */
export function reconnectNow(id: string) {
  const link = linkOf(id);
  if (link && link.state().kind === "offline") void open(link, 0);
}

async function open(link: Link, tries: number, fresh = false) {
  const mine = ++link.generation;
  clearTimeout(link.retryTimer);
  link.state.set({ kind: "connecting", attempt: tries });
  const ssh = isSshOrigin(link.origin);
  let client: GatewayClient;
  try {
    if (ssh) {
      const reached = await reachGateway(link.id, link.origin, fresh);
      // Removed while its tunnel opened: the tunnel goes with it.
      if (!untracked(links).includes(link)) return closeTunnel(link.id);
      if (mine !== link.generation) return;
      link.address = reached.address;
      link.token = reached.token;
    }
    client = await connector(link.address, link.token);
  } catch (error) {
    if (mine !== link.generation) return;
    // Over SSH, a refused token is read again on the server once, through a new tunnel.
    if (ssh && !fresh && codeOf(error) === "unauthorized") return void open(link, tries, true);
    // Over SSH there is no token to update: the next try reads it on the server again.
    const reason = error instanceof SshFailed ? error.message : ssh && codeOf(error) === "unauthorized" ? "The Webapp refused the token its server gave." : undefined;
    link.state.set({ kind: "offline", cause: reason ? "lost" : causeOf(codeOf(error)), retryAt: null, reason });
    // A refused token will not get better by waiting.
    if (reason || codeOf(error) !== "unauthorized") scheduleRetry(link, tries + 1);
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
    if (cause === "unauthorized" && isSshOrigin(link.origin)) void open(link, 0, true);
    else if (cause === "unauthorized") link.state.set({ kind: "offline", cause, retryAt: null });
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
  const reason = !cause && previous.kind === "offline" ? previous.reason : undefined;
  link.state.set({ kind: "offline", cause: cause ?? (previous.kind === "offline" ? previous.cause : "lost"), retryAt: Date.now() + delay, reason });
  const mine = link.generation;
  link.retryTimer = setTimeout(() => {
    if (mine === link.generation) void open(link, tries);
  }, delay);
}
