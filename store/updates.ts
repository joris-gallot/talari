// What has a newer version, gathered in the window's Updates: the app, from its GitHub releases (NSH's update window
// installs it), and each agent's skills, the talari-skins skill the app ships and those it took from Hermes' skills hub.
import fs from "fs/promises";
import { batch, signal, untracked } from "nsh";
import { checkForUpdate, promptForUpdate, shellInfo } from "nsh/updater";
import process from "process";
import { codeOf, refusalText } from "../gateway/errors";
import { type ActionOutcome, actionOutcome, hubUpdatesOf } from "../gateway/hub";
import { skinSkillName } from "../gateway/tools";
import { promptChoicesOf } from "../gateway/updates";
import { agentScoped } from "./agent-scoped";
import { gatewayApi, onGatewayForgotten } from "./connection";
import { followAction } from "./hub";
import { keyed } from "./keyed";
import { onProfilesLoaded, profileList } from "./profiles";
import { checkSkinSkill, installSkinSkill, rereadTools, skinSkill } from "./tools";

const hour = 60 * 60 * 1000;

/** A newer Talari, and the version running. */
export interface AppVersion {
  version: string;
  current: string | null;
}

/** What an agent's update is doing: running, refused (Hermes' reason), or done, with the skills Hermes kept as they were edited on the gateway. */
export type AgentUpdateWork = { state: "updating" } | { state: "failed"; message: string } | { state: "updated"; kept: string[] };

/** One thing the window offers to update. */
export type UpdateItem = { kind: "app"; version: AppVersion } | { kind: "agent"; agent: string; skills: string[]; work: AgentUpdateWork | null };

const app = signal<AppVersion | null>(null);
const appUnchecked = signal(false);
// Each agent's hub skills with a newer version, as last read.
const hubOutdated = keyed<string[]>();
// The hub skills Hermes kept on an update as they were edited on the gateway: not offered again until the next launch.
const kept = keyed<string[]>();
const work = keyed<AgentUpdateWork>();
const unchecked = signal<string[]>([]);
const checking = signal(false);
const checkedAt = signal<number | null>(null);
const open = signal(false);
let inWorkspace = 0;
// Hermes runs a hub update as one action of the gateway, whatever the profile: one at a time.
let hubTurn: Promise<unknown> = Promise.resolve();

/** The skills of an agent with a newer version: talari-skins first, then its hub skills (tracked where it is read). */
function agentSkills(agent: string): string[] {
  const left = kept.get(agent) ?? [];
  const hub = (hubOutdated.get(agent) ?? []).filter((name) => name !== skinSkillName && !left.includes(name));
  return [...(skinSkill(agent)?.standing === "outdated" ? [skinSkillName] : []), ...hub];
}

/** What the window offers to update, Talari first, then the agents in the gateway's order (tracked where it is read). */
export function updateItems(): UpdateItem[] {
  const version = app();
  const agents = profileList().flatMap((row): UpdateItem[] => {
    const skills = agentSkills(row.name);
    const now = work.get(row.name);
    return skills.length || now ? [{ kind: "agent", agent: row.name, skills, work: now }] : [];
  });
  return [...(version ? [{ kind: "app" as const, version }] : []), ...agents];
}

/** Whether an item can update now: it has something newer and is not already updating. */
export const canUpdate = (item: UpdateItem) => item.kind === "app" || (item.skills.length > 0 && item.work?.state !== "updating");

/** How many things can update now (tracked where it is read). */
export const updateCount = () => updateItems().filter(canUpdate).length;

/** Whether a check runs (tracked where it is read). */
export const updatesChecking = () => checking();

/** When the last check ended (tracked where it is read). */
export const updatesCheckedAt = () => checkedAt();

/** The names of what the last check could not reach: Talari, then agents (tracked where it is read). */
export function updatesUnchecked(): string[] {
  const agents = new Set(profileList().map((row) => row.name));
  return [...(appUnchecked() ? ["Talari"] : []), ...unchecked().filter((agent) => agents.has(agent))];
}

/** Whether the Updates popover shows (tracked where it is read). */
export const updatesOpen = () => open();

/** Opens or closes the popover; closing it takes the rows already updated away. */
export function setUpdatesOpen(next: boolean) {
  batch(() => {
    open.set(next);
    if (!next) work.keep((now) => now.state !== "updated");
  });
  if (next) void hideSkippedApp();
}

/** The window's Updates button, while the workspace shows it: Check for Updates opens it there. */
export function provideUpdates(): () => void {
  inWorkspace++;
  return () => void inWorkspace--;
}

/** Check for Updates: checks everything again in the window's Updates, or in NSH's window on the connect page. */
export function checkForUpdates(): void {
  if (!inWorkspace) return void promptForUpdate();
  setUpdatesOpen(true);
  void checkUpdates();
}

/** Checks at startup, when the gateway's agents are read (at most once an hour), and every six hours. */
export function watchForUpdates(): void {
  void checkApp();
  onProfilesLoaded(() => {
    const at = untracked(checkedAt);
    if (at === null || Date.now() - at > hour) void checkUpdates();
  });
  setInterval(() => void checkUpdates(), 6 * hour);
}

/** Checks Talari and every agent of the gateway. */
export async function checkUpdates(): Promise<void> {
  if (untracked(checking)) return;
  checking.set(true);
  await Promise.all([checkApp(), ...untracked(profileList).map((row) => checkAgent(row.name))]);
  batch(() => {
    checking.set(false);
    checkedAt.set(Date.now());
  });
}

/** Checks an agent's skills: its hub skills over the network, and its copy of talari-skins. */
export async function checkAgent(agent: string): Promise<void> {
  const api = gatewayApi(agent);
  if (!api) return;
  if (work.get(agent)?.state !== "updating") work.remove(agent);
  const latest = hubOutdated.read(agent);
  const [hub] = await Promise.all([readHub(agent), checkSkinSkill(agent, true)]);
  if (!latest()) return;
  const reached = hub !== null && skinSkill(agent)?.standing !== "unread";
  batch(() => {
    if (hub) hubOutdated.put(agent, hub);
    unchecked.set([...unchecked().filter((name) => name !== agent), ...(reached ? [] : [agent])]);
  });
}

/** Updates an agent's skills: Hermes updates its hub skills, the app writes its talari-skins over the old copy. */
export async function updateAgent(agent: string): Promise<void> {
  const hub = untracked(() => agentSkills(agent)).filter((name) => name !== skinSkillName);
  const skin = untracked(() => skinSkill(agent))?.standing === "outdated";
  if ((!hub.length && !skin) || work.get(agent)?.state === "updating") return;
  work.put(agent, { state: "updating" });
  const latest = work.read(agent);
  const failures: string[] = [];
  if (skin) {
    await installSkinSkill(agent);
    const error = skinSkill(agent)?.error;
    if (error) failures.push(error);
  }
  let keptNow: string[] = [];
  if (hub.length) {
    const outcome = await inTurn(() => runHubUpdate(agent));
    const left = (await readHub(agent)) ?? hub;
    const still = left.filter((name) => hub.includes(name));
    if (outcome === null && still.length) failures.push("The gateway restarted meanwhile. Hermes did not update the skills.");
    else if (outcome && !outcome.ok) failures.push(outcome.message);
    else keptNow = still;
    hubOutdated.put(agent, left);
  }
  if (!latest()) return;
  batch(() => {
    if (keptNow.length) kept.put(agent, [...new Set([...(kept.get(agent) ?? []), ...keptNow])]);
    work.put(agent, failures.length ? { state: "failed", message: failures[0]! } : { state: "updated", kept: keptNow });
  });
  void rereadTools(agent);
}

/** Updates everything offered: the agents in turn, then Talari, whose window asks to relaunch. */
export async function updateAll(): Promise<void> {
  const items = untracked(updateItems).filter(canUpdate);
  await Promise.all(items.flatMap((item) => (item.kind === "agent" ? [updateAgent(item.agent)] : [])));
  if (items.some((item) => item.kind === "app")) updateApp();
}

/** Talari's update: NSH's window, with the version's notes, its download and Install and Relaunch. */
export function updateApp(): void {
  open.set(false);
  void promptForUpdate();
}

async function checkApp() {
  try {
    const update = await checkForUpdate();
    const choices = update ? await promptChoices() : null;
    batch(() => {
      appUnchecked.set(false);
      app.set(update && choices?.skipped !== update.version && !(choices?.automatic && update.canInstall) ? { version: update.version, current: shellInfo().version ?? null } : null);
    });
    // The user let updates install by themselves in NSH's window: its quiet check downloads it to install as the app quits.
    if (update && choices?.automatic && update.canInstall) void promptForUpdate({ quiet: true });
  } catch {
    appUnchecked.set(true);
  }
}

// A version skipped in NSH's window since the last check no longer shows.
async function hideSkippedApp() {
  const version = untracked(app);
  if (!version) return;
  const { skipped } = await promptChoices();
  if (skipped === version.version && untracked(app) === version) app.set(null);
}

// NSH's update window keeps the user's choices in the app's data; none read as none made.
async function promptChoices() {
  const text = process.dataDir ? await fs.readFile(`${process.dataDir}/updates/prompt.json`, "utf8").catch(() => null) : null;
  return promptChoicesOf(text);
}

// An agent's hub skills with a newer version; `null` when the gateway could not say. A gateway without the route has none.
async function readHub(agent: string): Promise<string[] | null> {
  const api = gatewayApi(agent);
  if (!api) return null;
  try {
    return hubUpdatesOf(await api.hubUpdates());
  } catch (error) {
    return codeOf(error) === 404 ? [] : null;
  }
}

// Hermes' update of an agent's hub skills, followed until it ends; `null` when the gateway lost it as it restarted.
async function runHubUpdate(agent: string): Promise<ActionOutcome | null> {
  const api = gatewayApi(agent);
  if (!api) return { ok: false, message: "Talari is not connected to the gateway.", blocked: false };
  let name: string;
  try {
    name = await api.hubUpdate();
  } catch (error) {
    return { ok: false, message: refusalText(error, "Hermes did not update the skills."), blocked: false };
  }
  try {
    return actionOutcome(await followAction(api, name));
  } catch (error) {
    return codeOf(error) === 404 ? null : { ok: false, message: refusalText(error, "Hermes did not update the skills."), blocked: false };
  }
}

function inTurn<T>(run: () => Promise<T>): Promise<T> {
  const next = hubTurn.then(run, run);
  hubTurn = next.catch(() => {});
  return next;
}

agentScoped([hubOutdated, kept, work]);
onGatewayForgotten(() =>
  batch(() => {
    unchecked.set([]);
    checkedAt.set(null);
  }),
);
