// The gateway's models, and the composer's model and effort picks on the open conversation.
import { signal } from "nsh";
import { findChoice, type ModelChoice, modelChoices } from "../gateway/models";
import { chatPolicy, chatProfile, currentSessionId, onEarlyPickToConfirm, setChatModel } from "./chat";
import { gatewayApi, onGatewayEvent, onGatewayForgotten, onGatewayReady } from "./connection";
import { keyed, keyOfAgent, type LoadPhase } from "./keyed";
import { onAgentDeleted } from "./profiles";

export type CatalogState = "idle" | LoadPhase;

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
const catalogs = keyed<Catalog>();
const pendingSwitch = signal<PendingSwitch | null>(null);
// Counts the times the model popup was asked for (`/model`): the composer's picker opens on each.
const pickerAsks = signal(0);

/** Opens the composer's model popup, as `/model` does. */
export const askModelPicker = () => pickerAsks.update((n) => n + 1);

/** How many times the model popup was asked for: it opens as this moves (tracked where it is read). */
export const modelPickerAsks = () => pickerAsks();

const keyOf = (profile: string | null) => profile ?? "";
const queued = new Set<string>();

/** A profile's catalog, loading it the first time it is asked for (tracked where it is read). */
function catalogOf(profile: string | null): Catalog {
  const key = keyOf(profile);
  const known = catalogs.get(key);
  // Queued once per key until it lands; with no gateway yet, the read comes back as one connects.
  if (!known && gatewayApi(profile) && !queued.has(key)) {
    queued.add(key);
    queueMicrotask(() => {
      queued.delete(key);
      void loadFor(profile, true);
    });
  }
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
  if (once && catalogs.get(key)) return;
  const api = gatewayApi(profile);
  if (!api) return;
  const latest = catalogs.read(key);
  const before = catalogs.get(key) ?? emptyCatalog;
  if (!before.choices.length) catalogs.put(key, { ...before, state: "loading" });
  try {
    const options = await api.modelOptions();
    if (!latest()) return;
    catalogs.put(key, { choices: modelChoices(options), defaults: { model: options.model || null, provider: options.provider || null }, state: "ready" });
  } catch {
    if (latest()) catalogs.put(key, { ...before, state: before.choices.length ? "ready" : "failed" });
  }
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

onAgentDeleted((agent) => catalogs.drop(keyOfAgent(agent)));
// Every profile's list may have changed while the connection was down: each loads again when next shown.
onGatewayReady(() => {
  catalogs.clear();
});
onGatewayForgotten(() => {
  catalogs.clear();
  pendingSwitch.set(null);
});
// The first message went out on the previous model; confirming switches from the next turn.
onEarlyPickToConfirm((model, provider, ask) => {
  const choice = findChoice(modelList(), model, provider);
  if (choice) pendingSwitch.set({ choice, message: ask.message, token: ask.token, sessionId: currentSessionId() });
});
onGatewayEvent((event) => {
  if (event.type !== "model_catalog.changed") return;
  for (const key of Object.keys(catalogs.all())) void loadFor(key || null, false);
});
