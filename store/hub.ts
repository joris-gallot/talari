// Hermes' skills hub for each agent, as Agent Settings' Skills section shows it: what it offers, a search of its
// sources, a skill's details and scan, and the skills being installed or removed, followed until Hermes is done.
import { type Agent, gatewayOf } from "../gateway/agent";
import {
  type ActionOutcome,
  type ActionStatus,
  actionOutcome,
  actionStatusOf,
  type HubInstalled,
  type HubPreview,
  hubPreviewOf,
  type HubScan,
  hubScanOf,
  type HubSearch,
  hubSearchOf,
  type HubShelf,
  hubShelfOf,
} from "../gateway/hub";
import { codeOf, refusalText } from "../gateway/errors";
import type { GatewayRest } from "../gateway/rest";
import { agentScoped } from "./agent-scoped";
import { agentApi, onGatewayForgotten, onGatewayReady } from "./connection";
import { agentKey, keyed, keyOfGateway, load, type Loaded, type LoadPhase } from "./keyed";
import { onAgentDeleted } from "./profiles";
import { rereadTools } from "./tools";

/** The hub as an agent sees it before a search: empty until it is read. */
export type HubState = HubShelf & { state: LoadPhase };

const emptyShelf: HubShelf = { featured: [], official: [], installed: {} };

/** The search of the hub's sources for an agent: its text, and where it stands. */
export interface HubSearchState extends Omit<HubSearch, "installed"> {
  query: string;
  state: "searching" | "done" | "failed";
}

/** An install or a removal: running until Hermes is done, then why it failed (`blocked`: by its scan). */
export interface HubJob {
  kind: "install" | "remove";
  running: boolean;
  error: string | null;
  blocked: boolean;
}

export interface HubDetail {
  preview: { state: LoadPhase; value: HubPreview | null; error: string | null };
  scan: { state: "idle" | "scanning" | "done" | "failed"; value: HubScan | null; error: string | null };
}

/** Hermes' background actions are read again this often while they run. */
const pollMs = 1200;
// About five minutes: a slow source still answers well within it.
const pollLimit = 250;
/** The pause after the last keystroke before the sources are searched. */
const searchPauseMs = 600;

const shelves = keyed<Loaded<HubShelf>>();
const queries = keyed<string>();
const searches = keyed<HubSearchState>();
const jobs = keyed<HubJob>();
const details = keyed<HubDetail>();
const searchTimers = new Map<string, ReturnType<typeof setTimeout>>();

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** What the hub offers an agent, `null` before it was asked for (tracked where it is read). */
export function hubShelf(agent: Agent): HubState | null {
  const shelf = shelves.get(agent);
  return shelf && (shelf.state === "ready" ? shelf : { ...emptyShelf, state: shelf.state });
}

/** The text typed in the agent's hub search (tracked where it is read). */
export const hubQuery = (agent: Agent) => queries.get(agent) ?? "";

/** The search of the sources for the text typed, `null` before one ran or under two letters (tracked where it is read). */
export const hubSearch = (agent: Agent) => searches.get(agent);

/** The install or removal of a skill on an agent, `null` when none ran or it went through (tracked where it is read). */
export const hubJob = (agent: Agent, identifier: string) => jobs.get(agentKey(agent, identifier));

/** A skill's details and scan, `null` before they were asked for (tracked where it is read). */
export const hubDetail = (agent: Agent, identifier: string) => details.get(agentKey(agent, identifier));

/** Reads what the hub offers an agent, unless known; `again` reads it after a failure too. */
export function loadHub(agent: Agent, again = false) {
  return load(shelves, agent, agentApi(agent) && (async () => (await readShelf(agent)) ?? Promise.reject(new Error("The hub did not load."))), again);
}

// Sources does network work and can fail alone: the official catalog still shows, nothing marked installed.
async function readShelf(agent: Agent): Promise<HubShelf | null> {
  const api = agentApi(agent);
  if (!api) return null;
  const [sources, official] = await Promise.allSettled([api.hubSources(), api.hubOfficial()]);
  if (sources.status === "rejected" && official.status === "rejected") return null;
  return hubShelfOf(sources.status === "fulfilled" ? sources.value : null, official.status === "fulfilled" ? official.value : null);
}

/** Types in the agent's hub search: the sources are searched once the typing pauses, with two letters at least. */
export function typeHubQuery(agent: Agent, query: string) {
  queries.put(agent, query);
  clearTimeout(searchTimers.get(agent));
  if (query.trim().length < 2) {
    searches.remove(agent);
    return;
  }
  searchTimers.set(
    agent,
    setTimeout(() => void searchHub(agent), searchPauseMs),
  );
}

/** Searches the hub's sources for the text typed now. */
export async function searchHub(agent: Agent) {
  const query = hubQuery(agent).trim();
  const api = agentApi(agent);
  if (!api || query.length < 2) return;
  searches.put(agent, { query, state: "searching", results: [], timedOut: [] });
  const latest = searches.read(agent);
  try {
    const { installed, ...found } = hubSearchOf(await api.hubSearch(query));
    if (!latest()) return;
    searches.put(agent, { query, state: "done", ...found });
    markInstalled(agent, installed);
  } catch {
    if (latest()) searches.put(agent, { query, state: "failed", results: [], timedOut: [] });
  }
}

/** Installs a hub skill on an agent, followed until Hermes is done; the agent's skills are read again after. */
export async function installHubSkill(agent: Agent, identifier: string, name: string) {
  const api = agentApi(agent);
  if (!api || hubJob(agent, identifier)?.running) return;
  jobs.put(agentKey(agent, identifier), { kind: "install", running: true, error: null, blocked: false });
  const latest = jobs.read(agentKey(agent, identifier));
  const ended = await run(agent, api, () => api.hubInstall(identifier), "Hermes did not install it.", (installed) => identifier in installed);
  if (!latest()) return;
  if (ended.ok) markInstalled(agent, { [identifier]: name });
  await settle(agent, identifier, "install", ended);
}

/** Removes a skill the agent took from the hub, by the name it was installed under. */
export async function removeHubSkill(agent: Agent, identifier: string) {
  const api = agentApi(agent);
  const name = hubShelf(agent)?.installed[identifier];
  if (!api || !name || hubJob(agent, identifier)?.running) return;
  jobs.put(agentKey(agent, identifier), { kind: "remove", running: true, error: null, blocked: false });
  const latest = jobs.read(agentKey(agent, identifier));
  const ended = await run(agent, api, () => api.hubUninstall(name), "Hermes did not remove it.", (installed) => !(identifier in installed));
  if (!latest()) return;
  if (ended.ok) {
    installedOn(agent, (now) => {
      const { [identifier]: _gone, ...installed } = now;
      return installed;
    });
  }
  await settle(agent, identifier, "remove", ended);
}

/** Reads a hub skill's details and SKILL.md, unless known; `again` reads them after a failure too. */
export async function loadHubDetail(agent: Agent, identifier: string, again = false) {
  const key = agentKey(agent, identifier);
  const known = details.get(key);
  const stale = details.isStale(key);
  if (known && (known.preview.state === "loading" || (known.preview.state === "ready" && !again && !stale))) return;
  const api = agentApi(agent);
  if (!api) return;
  // A preview shown stays while it is read again after a reconnection.
  if (!(known?.preview.state === "ready" && stale)) details.put(key, { preview: { state: "loading", value: null, error: null }, scan: known?.scan ?? { state: "idle", value: null, error: null } });
  const latest = details.read(key);
  let preview: HubDetail["preview"];
  try {
    const value = hubPreviewOf(await api.hubPreview(identifier));
    preview = value ? { state: "ready", value, error: null } : { state: "failed", value: null, error: "The gateway did not send the skill." };
  } catch (error) {
    preview = { state: "failed", value: null, error: refusalText(error, "The skill could not be read.") };
  }
  // A preview shown stays when reading it again fails.
  if (latest() && !(preview.state === "failed" && known?.preview.state === "ready")) details.update(key, (detail) => ({ ...detail, preview }));
}

/** Runs Hermes' security scan of a hub skill, without installing it. */
export async function scanHubSkill(agent: Agent, identifier: string) {
  const key = agentKey(agent, identifier);
  const api = agentApi(agent);
  if (!api || details.get(key)?.scan.state === "scanning") return;
  if (!details.get(key)) details.put(key, { preview: { state: "loading", value: null, error: null }, scan: { state: "idle", value: null, error: null } });
  details.update(key, (detail) => ({ ...detail, scan: { state: "scanning", value: null, error: null } }));
  let scan: HubDetail["scan"];
  try {
    const value = hubScanOf(await api.hubScan(identifier));
    scan = value ? { state: "done", value, error: null } : { state: "failed", value: null, error: "The gateway did not send the scan." };
  } catch (error) {
    scan = { state: "failed", value: null, error: refusalText(error, "The scan did not run.") };
  }
  details.update(key, (detail) => ({ ...detail, scan }));
}

/**
 * Starts an action, then reads its status until it ends; a refusal is its failure. An action the gateway lost (it
 * restarted: it keeps them in memory) is judged by what the agent has now, `done` saying whether that is the change.
 */
async function run(agent: Agent, api: GatewayRest, start: () => Promise<string>, fallback: string, done: (installed: HubInstalled) => boolean): Promise<ActionOutcome> {
  let name: string;
  try {
    name = await start();
  } catch (error) {
    return { ok: false, message: refusalText(error, fallback), blocked: false };
  }
  try {
    return actionOutcome(await followAction(api, name));
  } catch (error) {
    if (!(codeOf(error) === 404)) return { ok: false, message: refusalText(error, fallback), blocked: false };
    const shelf = await readShelf(agent).catch(() => null);
    return shelf && done(shelf.installed) ? { ok: true } : { ok: false, message: `The gateway restarted meanwhile. ${fallback}`, blocked: false };
  }
}

/** Follows a background action of the gateway until it ends; throws when the gateway lost it, or after five minutes. */
export async function followAction(api: GatewayRest, name: string): Promise<ActionStatus> {
  let misses = 0;
  for (let polls = 0; polls < pollLimit; polls++) {
    await sleep(pollMs);
    try {
      const status = actionStatusOf(await api.actionStatus(name));
      if (!status.running) return status;
      misses = 0;
    } catch (error) {
      // A gateway restarting misses a read or two; an action it no longer knows is lost.
      if ((codeOf(error) === 404) || ++misses >= 3) throw error;
    }
  }
  throw new Error("Hermes did not finish in five minutes.");
}

async function settle(agent: Agent, identifier: string, kind: HubJob["kind"], ended: ReturnType<typeof actionOutcome>) {
  const key = agentKey(agent, identifier);
  if (ended.ok) jobs.remove(key);
  else jobs.put(key, { kind, running: false, error: ended.message, blocked: ended.blocked });
  if (!ended.ok) return;
  await rereadTools(agent);
  const shelf = await readShelf(agent);
  if (shelf) installedOn(agent, () => shelf.installed);
}

function markInstalled(agent: Agent, installed: HubInstalled) {
  installedOn(agent, (now) => ({ ...now, ...installed }));
}

// Changes what a read hub says is installed; one not read yet learns it as it loads.
function installedOn(agent: Agent, change: (installed: HubInstalled) => HubInstalled) {
  shelves.update(agent, (shelf) => (shelf.state === "ready" ? { ...shelf, installed: change(shelf.installed) } : shelf));
}

// A shelf is read again when next shown after a reconnection: another client may have installed or removed some.
agentScoped([shelves, queries, searches, jobs, details], [shelves, details]);
onAgentDeleted((agent) => {
  clearTimeout(searchTimers.get(agent));
  searchTimers.delete(agent);
});
onGatewayReady((gateway) => {
  const of = keyOfGateway(gateway);
  jobs.keep((job, key) => job.running || !of(key));
});
onGatewayForgotten((gateway) => {
  for (const [agent, timer] of searchTimers) if (gatewayOf(agent as Agent) === gateway) {
    clearTimeout(timer);
    searchTimers.delete(agent);
  }
});
