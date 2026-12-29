// Hermes' skills hub for each agent, as Agent Settings' Skills section shows it: what it offers, a search of its
// sources, a skill's details and scan, and the skills being installed or removed, followed until Hermes is done.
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
import { GatewayError, refusalText } from "../gateway/errors";
import type { GatewayRest } from "../gateway/rest";
import { gatewayApi, onGatewayForgotten, onGatewayReady } from "./connection";
import { keyed, keyOfAgent } from "./keyed";
import { onAgentDeleted } from "./profiles";
import { rereadTools } from "./tools";

/** The hub as an agent sees it before a search. */
export interface HubState extends HubShelf {
  state: "loading" | "ready" | "failed";
}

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
  preview: { state: "loading" | "ready" | "failed"; value: HubPreview | null; error: string | null };
  scan: { state: "idle" | "scanning" | "done" | "failed"; value: HubScan | null; error: string | null };
}

/** Hermes' background actions are read again this often while they run. */
const pollMs = 1200;
// About five minutes: a slow source still answers well within it.
const pollLimit = 250;
/** The pause after the last keystroke before the sources are searched. */
const searchPauseMs = 600;

const shelves = keyed<HubState>();
const queries = keyed<string>();
const searches = keyed<HubSearchState>();
const jobs = keyed<HubJob>();
const details = keyed<HubDetail>();
const searchTimers = new Map<string, ReturnType<typeof setTimeout>>();

const at = (agent: string, identifier: string) => `${agent}\n${identifier}`;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** What the hub offers an agent, `null` before it was asked for (tracked where it is read). */
export const hubShelf = (agent: string) => shelves.get(agent);

/** The text typed in the agent's hub search (tracked where it is read). */
export const hubQuery = (agent: string) => queries.get(agent) ?? "";

/** The search of the sources for the text typed, `null` before one ran or under two letters (tracked where it is read). */
export const hubSearch = (agent: string) => searches.get(agent);

/** The install or removal of a skill on an agent, `null` when none ran or it went through (tracked where it is read). */
export const hubJob = (agent: string, identifier: string) => jobs.get(at(agent, identifier));

/** A skill's details and scan, `null` before they were asked for (tracked where it is read). */
export const hubDetail = (agent: string, identifier: string) => details.get(at(agent, identifier));

/** Reads what the hub offers an agent, unless known; `again` reads it after a failure too. */
export async function loadHub(agent: string, again = false) {
  const known = shelves.get(agent);
  if (known && (known.state === "loading" || (known.state === "ready" && !again))) return;
  shelves.put(agent, { featured: [], official: [], installed: {}, state: "loading" });
  const latest = shelves.read(agent);
  const shelf = await readShelf(agent);
  if (latest()) shelves.put(agent, shelf ? { ...shelf, state: "ready" } : { featured: [], official: [], installed: {}, state: "failed" });
}

// Sources does network work and can fail alone: the official catalog still shows, nothing marked installed.
async function readShelf(agent: string): Promise<HubShelf | null> {
  const api = gatewayApi(agent);
  if (!api) return null;
  const [sources, official] = await Promise.allSettled([api.hubSources(), api.hubOfficial()]);
  if (sources.status === "rejected" && official.status === "rejected") return null;
  return hubShelfOf(sources.status === "fulfilled" ? sources.value : null, official.status === "fulfilled" ? official.value : null);
}

/** Types in the agent's hub search: the sources are searched once the typing pauses, with two letters at least. */
export function typeHubQuery(agent: string, query: string) {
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
export async function searchHub(agent: string) {
  const query = hubQuery(agent).trim();
  const api = gatewayApi(agent);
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
export async function installHubSkill(agent: string, identifier: string, name: string) {
  const api = gatewayApi(agent);
  if (!api || hubJob(agent, identifier)?.running) return;
  jobs.put(at(agent, identifier), { kind: "install", running: true, error: null, blocked: false });
  const latest = jobs.read(at(agent, identifier));
  const ended = await run(agent, api, () => api.hubInstall(identifier), "Hermes did not install it.", (installed) => identifier in installed);
  if (!latest()) return;
  if (ended.ok) markInstalled(agent, { [identifier]: name });
  await settle(agent, identifier, "install", ended);
}

/** Removes a skill the agent took from the hub, by the name it was installed under. */
export async function removeHubSkill(agent: string, identifier: string) {
  const api = gatewayApi(agent);
  const name = shelves.get(agent)?.installed[identifier];
  if (!api || !name || hubJob(agent, identifier)?.running) return;
  jobs.put(at(agent, identifier), { kind: "remove", running: true, error: null, blocked: false });
  const latest = jobs.read(at(agent, identifier));
  const ended = await run(agent, api, () => api.hubUninstall(name), "Hermes did not remove it.", (installed) => !(identifier in installed));
  if (!latest()) return;
  if (ended.ok) {
    shelves.update(agent, (shelf) => {
      const { [identifier]: _gone, ...installed } = shelf.installed;
      return { ...shelf, installed };
    });
  }
  await settle(agent, identifier, "remove", ended);
}

/** Reads a hub skill's details and SKILL.md, unless known; `again` reads them after a failure too. */
export async function loadHubDetail(agent: string, identifier: string, again = false) {
  const key = at(agent, identifier);
  const known = details.get(key);
  if (known && (known.preview.state === "loading" || (known.preview.state === "ready" && !again))) return;
  const api = gatewayApi(agent);
  if (!api) return;
  details.put(key, { preview: { state: "loading", value: null, error: null }, scan: known?.scan ?? { state: "idle", value: null, error: null } });
  const latest = details.read(key);
  let preview: HubDetail["preview"];
  try {
    const value = hubPreviewOf(await api.hubPreview(identifier));
    preview = value ? { state: "ready", value, error: null } : { state: "failed", value: null, error: "The gateway did not send the skill." };
  } catch (error) {
    preview = { state: "failed", value: null, error: refusalText(error, "The skill could not be read.") };
  }
  if (latest()) details.update(key, (detail) => ({ ...detail, preview }));
}

/** Runs Hermes' security scan of a hub skill, without installing it. */
export async function scanHubSkill(agent: string, identifier: string) {
  const key = at(agent, identifier);
  const api = gatewayApi(agent);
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
async function run(agent: string, api: GatewayRest, start: () => Promise<string>, fallback: string, done: (installed: HubInstalled) => boolean): Promise<ActionOutcome> {
  let name: string;
  try {
    name = await start();
  } catch (error) {
    return { ok: false, message: refusalText(error, fallback), blocked: false };
  }
  try {
    return actionOutcome(await followAction(api, name));
  } catch (error) {
    if (!(error instanceof GatewayError && error.code === 404)) return { ok: false, message: refusalText(error, fallback), blocked: false };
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
      if ((error instanceof GatewayError && error.code === 404) || ++misses >= 3) throw error;
    }
  }
  throw new Error("Hermes did not finish in five minutes.");
}

async function settle(agent: string, identifier: string, kind: HubJob["kind"], ended: ReturnType<typeof actionOutcome>) {
  const key = at(agent, identifier);
  if (ended.ok) jobs.remove(key);
  else jobs.put(key, { kind, running: false, error: ended.message, blocked: ended.blocked });
  if (!ended.ok) return;
  await rereadTools(agent);
  const shelf = await readShelf(agent);
  if (shelf && shelves.get(agent)?.state === "ready") shelves.update(agent, (now) => ({ ...now, installed: shelf.installed }));
}

function markInstalled(agent: string, installed: HubInstalled) {
  shelves.update(agent, (shelf) => ({ ...shelf, installed: { ...shelf.installed, ...installed } }));
}

onAgentDeleted((agent) => {
  clearTimeout(searchTimers.get(agent));
  searchTimers.delete(agent);
  for (const values of [shelves, queries, searches, jobs, details]) values.drop(keyOfAgent(agent));
});
// Read again when next shown after a reconnection: another client may have installed or removed some.
onGatewayReady(() => {
  shelves.clear();
  searches.clear();
  details.clear();
  jobs.keep((job) => job.running);
});
onGatewayForgotten(() => {
  for (const timer of searchTimers.values()) clearTimeout(timer);
  shelves.clear();
  queries.clear();
  searches.clear();
  details.clear();
  jobs.clear();
});
