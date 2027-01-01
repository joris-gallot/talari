// What has a newer version, gathered in the window's Updates: the app, from its GitHub releases (NSH's update window
// installs it), Hermes on the gateway's machine (it waits for the running work, then restarts the gateway), and each
// agent's skills, the talari-skins skill the app ships and those it took from Hermes' skills hub.
import type { Agent } from "../gateway/agent";
import fs from "fs/promises";
import { batch, signal, untracked } from "nsh";
import { checkForUpdate, promptForUpdate, shellInfo } from "nsh/updater";
import process from "process";
import { codeOf, refusalText } from "../gateway/errors";
import {
  type HermesCheck,
  type HermesEnd,
  hermesCheckOf,
  hermesEndOf,
  hermesStartOf,
  hermesUpdateStatusOf,
} from "../gateway/hermes-update";
import { type ActionOutcome, actionOutcome, hubUpdatesOf } from "../gateway/hub";
import { skinSkillName } from "../gateway/tools";
import { promptChoicesOf } from "../gateway/updates";
import { agentScoped } from "./agent-scoped";
import { agentApi, gatewayApi, onGatewayForgotten } from "./connection";
import { followAction } from "./hub";
import { keyed } from "./keyed";
import { agentLabel, onProfilesLoaded, profileList } from "./profiles";
import { checkSkinSkill, installSkinSkill, rereadTools, skinSkill } from "./tools";

const hour = 60 * 60 * 1000;

/** A newer Talari, and the version running. */
export interface AppVersion {
  version: string;
  current: string | null;
}

/** What an agent's update is doing: running, refused (Hermes' reason), or done, with the skills Hermes kept as they were edited on the gateway. */
export type AgentUpdateWork = { state: "updating" } | { state: "failed"; message: string } | { state: "updated"; kept: string[] };

/** Hermes' update as it runs: started, waiting for the running work (or stopping it), applying, the gateway restarting, done or refused. */
export type HermesWork =
  | { phase: "starting" }
  | { phase: "waiting"; activeWork: number; waitLeft: number | null; canCancel: boolean; stopping: boolean; note: string | null }
  | { phase: "updating" }
  | { phase: "restarting" }
  | { phase: "done"; version: string | null }
  | { phase: "failed"; message: string };

/** What a confirmation asks before Hermes' update: to start it, or to stop the running work it waits for. */
export type HermesConfirm = { kind: "update" } | { kind: "stop"; activeWork: number };

/** One thing the window offers to update. */
export type UpdateItem =
  | { kind: "app"; version: AppVersion }
  | { kind: "hermes"; check: HermesCheck; work: HermesWork | null }
  | { kind: "agent"; agent: Agent; skills: string[]; work: AgentUpdateWork | null };

const app = signal<AppVersion | null>(null);
const appUnchecked = signal(false);
// Each agent's hub skills with a newer version, as last read.
const hubOutdated = keyed<string[]>();
// The hub skills Hermes kept on an update as they were edited on the gateway: not offered again until the next launch.
const kept = keyed<string[]>();
const work = keyed<AgentUpdateWork>();
const unchecked = signal<Agent[]>([]);
const checking = signal(false);
const checkedAt = signal<number | null>(null);
const open = signal(false);
const hermes = signal<HermesCheck | null>(null);
const hermesWork = signal<HermesWork | null>(null);
const hermesUnchecked = signal(false);
const hermesConfirm = signal<HermesConfirm | null>(null);
// The update being followed: its action's id, and the run that follows it (a new gateway ends the old run).
let hermesAction: string | null = null;
let hermesRun = 0;
let inWorkspace = 0;
// Hermes runs a hub update as one action of the gateway, whatever the profile: one at a time.
let hubTurn: Promise<unknown> = Promise.resolve();

/** The skills of an agent with a newer version: talari-skins first, then its hub skills (tracked where it is read). */
function agentSkills(agent: Agent): string[] {
  const left = kept.get(agent) ?? [];
  const hub = (hubOutdated.get(agent) ?? []).filter((name) => name !== skinSkillName && !left.includes(name));
  return [...(skinSkill(agent)?.standing === "outdated" ? [skinSkillName] : []), ...hub];
}

/** What the window offers to update, Talari first, then the agents in the gateway's order (tracked where it is read). */
export function updateItems(): UpdateItem[] {
  const version = app();
  const agents = profileList().flatMap((row): UpdateItem[] => {
    const skills = agentSkills(row.agent);
    const now = work.get(row.agent);
    return skills.length || now ? [{ kind: "agent", agent: row.agent, skills, work: now }] : [];
  });
  const check = hermes();
  const running = hermesWork();
  const server: UpdateItem[] = (check?.available || running) && check ? [{ kind: "hermes", check, work: running }] : [];
  return [...(version ? [{ kind: "app" as const, version }] : []), ...server, ...agents];
}

/** Whether an item can update now: it has something newer and is not already updating. */
export function canUpdate(item: UpdateItem): boolean {
  if (item.kind === "app") return true;
  if (item.kind === "hermes") return item.check.available && (!item.work || item.work.phase === "failed");
  return item.skills.length > 0 && item.work?.state !== "updating";
}

/** Whether Update All takes it: Hermes restarts the gateway, so it asks on its own row. */
export const inUpdateAll = (item: UpdateItem) => item.kind !== "hermes" && canUpdate(item);

/** How many things can update now (tracked where it is read). */
export const updateCount = () => updateItems().filter(canUpdate).length;

/** Whether a check runs (tracked where it is read). */
export const updatesChecking = () => checking();

/** When the last check ended (tracked where it is read). */
export const updatesCheckedAt = () => checkedAt();

/** The names of what the last check could not reach: Talari, then agents (tracked where it is read). */
export function updatesUnchecked(): string[] {
  const agents = new Set(profileList().map((row) => row.agent));
  return [...(appUnchecked() ? ["Talari"] : []), ...(hermesUnchecked() ? ["Hermes"] : []), ...unchecked().filter((agent) => agents.has(agent)).map(agentLabel)];
}

/** Whether the Updates popover shows (tracked where it is read). */
export const updatesOpen = () => open();

/** Opens or closes the popover; closing it takes the rows already updated away. */
export function setUpdatesOpen(next: boolean) {
  batch(() => {
    open.set(next);
    if (!next) work.keep((now) => now.state !== "updated");
    if (!next && untracked(hermesWork)?.phase === "done") hermesWork.set(null);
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
  void checkUpdates(true);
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

/** Checks Talari, Hermes and every agent of the gateway; `asked`, the user asked: Hermes asks GitHub again over its cache. */
export async function checkUpdates(asked = false): Promise<void> {
  if (untracked(checking)) return;
  checking.set(true);
  await Promise.all([checkApp(), checkHermes(asked), ...untracked(profileList).map((row) => checkAgent(row.agent))]);
  batch(() => {
    checking.set(false);
    checkedAt.set(Date.now());
  });
}

/** Checks an agent's skills: its hub skills over the network, and its copy of talari-skins. */
export async function checkAgent(agent: Agent): Promise<void> {
  const api = agentApi(agent);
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
export async function updateAgent(agent: Agent): Promise<void> {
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

/** Updates everything offered but Hermes: the agents in turn, then Talari, whose window asks to relaunch. */
export async function updateAll(): Promise<void> {
  const items = untracked(updateItems).filter(inUpdateAll);
  await Promise.all(items.flatMap((item) => (item.kind === "agent" ? [updateAgent(item.agent)] : [])));
  if (items.some((item) => item.kind === "app")) updateApp();
}

/** Talari's update: NSH's window, with the version's notes, its download and Install and Relaunch. */
export function updateApp(): void {
  open.set(false);
  void promptForUpdate();
}

/** The confirmation asked before Hermes' update (tracked where it is read). */
export const hermesConfirmation = () => hermesConfirm();

/** Asks before Hermes' update, the popover closed under the dialog. */
export function askHermesUpdate() {
  setUpdatesOpen(false);
  hermesConfirm.set({ kind: "update" });
}

/** Asks before stopping the running work Hermes' update waits for. */
export function askStopForHermes() {
  const now = untracked(hermesWork);
  setUpdatesOpen(false);
  hermesConfirm.set({ kind: "stop", activeWork: now?.phase === "waiting" ? now.activeWork : 0 });
}

export function closeHermesConfirmation() {
  hermesConfirm.set(null);
}

/** Starts Hermes' update on the gateway's machine, then follows it through its wait and the gateway's restart. */
export async function updateHermes(): Promise<void> {
  const api = gatewayApi();
  const now = untracked(hermesWork);
  if (!api || (now && now.phase !== "failed" && now.phase !== "done")) return;
  const run = ++hermesRun;
  hermesAction = null;
  hermesWork.set({ phase: "starting" });
  try {
    const start = hermesStartOf(await api.startHermesUpdate());
    if (run !== hermesRun) return;
    if (!start.ok) return void hermesWork.set({ phase: "failed", message: start.message });
    hermesAction = start.actionId;
  } catch (error) {
    if (run === hermesRun) hermesWork.set({ phase: "failed", message: refusalText(error, "Hermes did not start the update.") });
    return;
  }
  await followHermes(run);
}

/** Stops the running work Hermes' update waits for, so the gateway restarts now. */
export async function stopForHermes(): Promise<void> {
  const api = gatewayApi();
  const now = untracked(hermesWork);
  if (!api || now?.phase !== "waiting" || now.stopping) return;
  hermesWork.set({ ...now, stopping: true, note: null });
  try {
    await api.startHermesUpdate({ escalate: true, actionId: hermesAction });
  } catch (error) {
    const latest = untracked(hermesWork);
    if (latest?.phase === "waiting") hermesWork.set({ ...latest, stopping: false, note: refusalText(error, "Hermes did not stop the running work.") });
  }
}

/** Cancels Hermes' update while it waits, before it changes any file. */
export async function cancelHermesUpdate(): Promise<void> {
  const api = gatewayApi();
  const now = untracked(hermesWork);
  if (!api || now?.phase !== "waiting" || !now.canCancel) return;
  try {
    await api.cancelHermesUpdate(hermesAction);
  } catch (error) {
    const latest = untracked(hermesWork);
    if (latest?.phase === "waiting") hermesWork.set({ ...latest, note: refusalText(error, "Hermes could not cancel the update.") });
  }
}

// The action's status every 1.5 s until it ends; unreachable while the gateway restarts, for four minutes at most.
const hermesPollMs = 1500;
const hermesDownMs = 4 * 60 * 1000;

async function followHermes(run: number) {
  let downSince: number | null = null;
  for (;;) {
    await new Promise((resolve) => setTimeout(resolve, hermesPollMs));
    if (run !== hermesRun) return;
    const api = gatewayApi();
    if (!api) return;
    let raw: unknown;
    try {
      raw = await api.hermesUpdateStatus(hermesAction);
    } catch (error) {
      if (run !== hermesRun) return;
      // The new gateway may not know the action the old one ran: what Hermes runs now says how it ended.
      if (codeOf(error) === 404) return endHermes(run, null);
      downSince ??= Date.now();
      hermesWork.set({ phase: "restarting" });
      if (Date.now() - downSince > hermesDownMs) return endHermes(run, { kind: "failed", message: "The gateway did not come back. Check the machine it runs on." });
      continue;
    }
    if (run !== hermesRun) return;
    downSince = null;
    const status = hermesUpdateStatusOf(raw);
    hermesAction ??= status.actionId;
    const end = hermesEndOf(status, hermesAction);
    if (end) return endHermes(run, end);
    const before = untracked(hermesWork);
    hermesWork.set(
      status.waiting
        ? {
            phase: "waiting",
            activeWork: status.activeWork,
            waitLeft: status.waitLeft,
            canCancel: status.canCancel,
            stopping: before?.phase === "waiting" && before.stopping,
            note: before?.phase === "waiting" ? before.note : null,
          }
        : { phase: "updating" },
    );
  }
}

// What the update ended with, `null` when the gateway lost it: Hermes is then judged by its check, asked again.
async function endHermes(run: number, end: HermesEnd | null) {
  if (end?.kind === "cancelled") return void hermesWork.set(null);
  if (end?.kind === "failed") return void hermesWork.set({ phase: "failed", message: end.message });
  const check = await readHermes(true);
  if (run !== hermesRun) return;
  if (check) hermes.set(check);
  if (!end && (!check || check.available)) return void hermesWork.set({ phase: "failed", message: "The gateway restarted, but Hermes did not say whether it updated." });
  hermesWork.set({ phase: "done", version: check?.current ?? null });
}

async function checkHermes(force: boolean) {
  const now = untracked(hermesWork);
  if (now && now.phase !== "failed") return;
  const check = await readHermes(force);
  batch(() => {
    hermesUnchecked.set(check === undefined || (!!check?.canApply && check.behind === null));
    if (check !== undefined) hermes.set(check);
  });
}

// Hermes' check; `null` from a gateway without the route, `undefined` when it could not answer.
async function readHermes(force: boolean): Promise<HermesCheck | null | undefined> {
  const api = gatewayApi();
  if (!api) return undefined;
  try {
    return hermesCheckOf(await api.hermesUpdateCheck(force));
  } catch (error) {
    return codeOf(error) === 404 ? null : undefined;
  }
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
async function readHub(agent: Agent): Promise<string[] | null> {
  const api = agentApi(agent);
  if (!api) return null;
  try {
    return hubUpdatesOf(await api.hubUpdates());
  } catch (error) {
    return codeOf(error) === 404 ? [] : null;
  }
}

// Hermes' update of an agent's hub skills, followed until it ends; `null` when the gateway lost it as it restarted.
async function runHubUpdate(agent: Agent): Promise<ActionOutcome | null> {
  const api = agentApi(agent);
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
onGatewayForgotten(() => {
  hermesRun++;
  batch(() => {
    unchecked.set([]);
    checkedAt.set(null);
    hermes.set(null);
    hermesWork.set(null);
    hermesUnchecked.set(false);
    hermesConfirm.set(null);
  });
});
