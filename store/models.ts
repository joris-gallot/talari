// The gateway's models, and the composer's model and effort picks on the open conversation.
import { batch, signal } from "nsh";
import { findChoice, type ModelChoice, modelChoices } from "../gateway/models";
import { chatPolicy, onEarlyPickToConfirm, setChatEffort, setChatModel } from "./chat";
import { gatewayApi, onGatewayEvent, onGatewayReady, onProfileChange } from "./connection";

export type CatalogState = "idle" | "loading" | "ready" | "failed";

/** A model switch the gateway asked to confirm: why, and the token that applies it. */
export interface PendingSwitch {
  choice: ModelChoice;
  message: string;
  token: string;
}

const choices = signal<ModelChoice[]>([]);
const defaults = signal<{ model: string | null; provider: string | null }>({ model: null, provider: null });
const state = signal<CatalogState>("idle");
const pendingSwitch = signal<PendingSwitch | null>(null);
let revision = 0;

/** Every model the gateway can switch to (tracked where it is read). */
export const modelList = () => choices();

/** Whether the model list loaded (tracked where it is read). */
export const modelListState = () => state();

/** The switch waiting for the user's confirmation (tracked where it is read). */
export const modelSwitchToConfirm = () => pendingSwitch();

/** The open conversation's model: its own, else the gateway's default (tracked where it is read). */
export function currentModel(): { model: string | null; choice: ModelChoice | null } {
  const policy = chatPolicy();
  const model = policy.model ?? defaults().model;
  const provider = policy.model ? policy.provider : defaults().provider;
  return { model, choice: findChoice(choices(), model, provider) };
}

/** The levels the current model accepts; none for a model that does not reason, or one the list does not know. */
export const currentEfforts = () => currentModel().choice?.efforts ?? [];

/** Whether the current model's thinking can be turned off. */
export const currentCanTurnOff = () => currentModel().choice?.canTurnOff ?? false;

/** Loads the model list again; a slower, older load never replaces a newer one. */
export async function loadModels() {
  const api = gatewayApi();
  if (!api) return;
  const mine = ++revision;
  if (!choices().length) state.set("loading");
  try {
    const options = await api.modelOptions();
    if (mine !== revision) return;
    choices.set(modelChoices(options));
    defaults.set({ model: options.model || null, provider: options.provider || null });
    state.set("ready");
  } catch {
    if (mine === revision) state.set(choices().length ? "ready" : "failed");
  }
}

/** Switches the open conversation to a model of the list. */
export async function chooseModel(id: string) {
  const choice = choices().find((c) => c.id === id);
  if (!choice) return;
  const outcome = await setChatModel(choice.model, choice.provider);
  if (outcome.kind === "confirm") pendingSwitch.set({ choice, message: outcome.message, token: outcome.token });
}

/** Applies the switch the gateway asked to confirm. */
export async function confirmModelSwitch() {
  const ask = pendingSwitch();
  if (!ask) return;
  pendingSwitch.set(null);
  const outcome = await setChatModel(ask.choice.model, ask.choice.provider, ask.token);
  // Asked again (the target or the conversation moved meanwhile): show the new reason.
  if (outcome.kind === "confirm") pendingSwitch.set({ choice: ask.choice, message: outcome.message, token: outcome.token });
}

export function cancelModelSwitch() {
  pendingSwitch.set(null);
}

/** Sets the open conversation's reasoning effort. */
export async function chooseEffort(level: string) {
  await setChatEffort(level);
}

onGatewayReady(() => void loadModels());
// Another profile has its own providers and default model: its list loads from nothing.
onProfileChange(() => {
  revision++;
  batch(() => {
    choices.set([]);
    defaults.set({ model: null, provider: null });
    pendingSwitch.set(null);
    state.set("idle");
  });
});
// The first message went out on the previous model; confirming switches from the next turn.
onEarlyPickToConfirm((model, provider, ask) => {
  const choice = findChoice(choices(), model, provider);
  if (choice) pendingSwitch.set({ choice, message: ask.message, token: ask.token });
});
onGatewayEvent((event) => {
  if (event.type === "model_catalog.changed") void loadModels();
});
