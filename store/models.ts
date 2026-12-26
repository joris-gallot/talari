// The gateway's models, and the composer's model and effort picks on the open conversation.
import { signal } from "nsh";
import { findChoice, type ModelChoice, modelChoices } from "../gateway/models";
import { chatPolicy, chatProfile, currentSessionId, onEarlyPickToConfirm, setChatEffort, setChatModel } from "./chat";
import { gatewayApi, onGatewayEvent, onGatewayForgotten, onGatewayReady } from "./connection";

export type CatalogState = "idle" | "loading" | "ready" | "failed";

/** A model switch the gateway asked to confirm: why, and the token that applies it. */
export interface PendingSwitch {
  choice: ModelChoice;
  message: string;
  token: string;
  /** The conversation it was asked for: confirmed only there. */
  sessionId: string | null;
}

interface Catalog {
  choices: ModelChoice[];
  defaults: { model: string | null; provider: string | null };
  state: CatalogState;
}

const emptyCatalog: Catalog = { choices: [], defaults: { model: null, provider: null }, state: "idle" };

// Each profile has its own providers and default model: one catalog each, by name ("" on a gateway without profiles).
const catalogs = signal<Record<string, Catalog>>({});
const pendingSwitch = signal<PendingSwitch | null>(null);
const revisions = new Map<string, number>();

const keyOf = (profile: string | null) => profile ?? "";

/** A profile's catalog, loading it the first time it is asked for (tracked where it is read). */
function catalogOf(profile: string | null): Catalog {
  const known = catalogs()[keyOf(profile)];
  if (!known) queueMicrotask(() => void loadFor(profile, true));
  return known ?? emptyCatalog;
}

/** The open conversation's profile's catalog (tracked where it is read). */
const catalog = () => catalogOf(chatProfile());

/** Every model a profile can start its conversations on, for the Agents settings (tracked where it is read). */
export const profileModelList = (profile: string) => catalogOf(profile).choices;

/** Whether a profile's model list loaded (tracked where it is read). */
export const profileModelListState = (profile: string) => catalogOf(profile).state;

/** Loads a profile's model list again, as after its default model changed. */
export function loadProfileModels(profile: string) {
  return loadFor(profile, false);
}

/** Every model the open conversation's profile can switch to (tracked where it is read). */
export const modelList = () => catalog().choices;

/** Whether the model list loaded (tracked where it is read). */
export const modelListState = () => catalog().state;

/** The switch waiting for the user's confirmation, while its conversation is open (tracked where it is read). */
export const modelSwitchToConfirm = () => {
  const ask = pendingSwitch();
  return ask && ask.sessionId === currentSessionId() ? ask : null;
};

/** The open conversation's model: its own, else its profile's default (tracked where it is read). */
export function currentModel(): { model: string | null; choice: ModelChoice | null } {
  const policy = chatPolicy();
  const { choices, defaults } = catalog();
  const model = policy.model ?? defaults.model;
  const provider = policy.model ? policy.provider : defaults.provider;
  return { model, choice: findChoice(choices, model, provider) };
}

/** The levels the current model accepts; none for a model that does not reason, or one the list does not know. */
export const currentEfforts = () => currentModel().choice?.efforts ?? [];

/** Whether the current model's thinking can be turned off. */
export const currentCanTurnOff = () => currentModel().choice?.canTurnOff ?? false;

/** Loads the open conversation's profile's model list again; a slower, older load never replaces a newer one. */
export function loadModels() {
  return loadFor(chatProfile(), false);
}

async function loadFor(profile: string | null, once: boolean) {
  const key = keyOf(profile);
  if (once && catalogs()[key]) return;
  const api = gatewayApi(profile);
  if (!api) return;
  const mine = (revisions.get(key) ?? 0) + 1;
  revisions.set(key, mine);
  const before = catalogs()[key] ?? emptyCatalog;
  if (!before.choices.length) put(key, { ...before, state: "loading" });
  try {
    const options = await api.modelOptions();
    if (mine !== revisions.get(key)) return;
    put(key, { choices: modelChoices(options), defaults: { model: options.model || null, provider: options.provider || null }, state: "ready" });
  } catch {
    if (mine === revisions.get(key)) put(key, { ...before, state: before.choices.length ? "ready" : "failed" });
  }
}

function put(key: string, next: Catalog) {
  catalogs.update((all) => ({ ...all, [key]: next }));
}

/** Switches the open conversation to a model of the list. */
export async function chooseModel(id: string) {
  const choice = modelList().find((c) => c.id === id);
  if (!choice) return;
  const outcome = await setChatModel(choice.model, choice.provider);
  if (outcome.kind === "confirm") pendingSwitch.set({ choice, message: outcome.message, token: outcome.token, sessionId: currentSessionId() });
}

/** Applies the switch the gateway asked to confirm. */
export async function confirmModelSwitch() {
  const ask = modelSwitchToConfirm();
  pendingSwitch.set(null);
  if (!ask) return;
  const outcome = await setChatModel(ask.choice.model, ask.choice.provider, ask.token);
  // Asked again (the target or the conversation moved meanwhile): show the new reason.
  if (outcome.kind === "confirm") pendingSwitch.set({ ...ask, message: outcome.message, token: outcome.token });
}

export function cancelModelSwitch() {
  pendingSwitch.set(null);
}

/** Sets the open conversation's reasoning effort. */
export async function chooseEffort(level: string) {
  await setChatEffort(level);
}

// Every profile's list may have changed while the connection was down: each loads again when next shown.
onGatewayReady(() => {
  catalogs.set({});
});
onGatewayForgotten(() => {
  for (const [key, revision] of revisions) revisions.set(key, revision + 1);
  catalogs.set({});
  pendingSwitch.set(null);
});
// The first message went out on the previous model; confirming switches from the next turn.
onEarlyPickToConfirm((model, provider, ask) => {
  const choice = findChoice(modelList(), model, provider);
  if (choice) pendingSwitch.set({ choice, message: ask.message, token: ask.token, sessionId: currentSessionId() });
});
onGatewayEvent((event) => {
  if (event.type !== "model_catalog.changed") return;
  for (const key of Object.keys(catalogs())) void loadFor(key || null, false);
});
