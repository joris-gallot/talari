// The app's preferences, kept between launches, and the Settings window: whether it shows and which page.
import { setColorScheme, signal, Storage } from "nsh";
import { Window } from "nsh/desktop";

export type Appearance = "system" | "light" | "dark";

export interface Preferences {
  /** The colors the windows show: the system's, as it changes, or one kept whatever it says. */
  appearance: Appearance;
  /** The chimes. */
  sounds: boolean;
  /** Chime and notify when the agent waits on an approval or a question. */
  needsYou: boolean;
  /** Chime and notify when a turn ends or fails. */
  replies: boolean;
}

export type SettingsPage = "general" | "notifications" | "agents" | "gateway";

const storageKey = "talari.preferences";
const defaults: Preferences = { appearance: "system", sounds: true, needsYou: true, replies: true };
export const settingsWindowId = "settings";

const preferences = signal<Preferences>(defaults);
const shown = signal(false);
const page = signal<SettingsPage>("general");

/** The preferences (tracked where they are read). */
export const currentPreferences = () => preferences();

/** Whether the Settings window is open (tracked where it is read). */
export const settingsShown = () => shown();

/** The page the Settings window shows (tracked where it is read). */
export const settingsPage = () => page();

/** Reads the saved preferences; those a version did not save keep their defaults. */
export async function restorePreferences() {
  const saved = await Storage.getItem(storageKey).catch(() => null);
  if (!saved) return;
  try {
    preferences.set({ ...defaults, ...(JSON.parse(saved) as Partial<Preferences>) });
  } catch {
    // Unreadable: the defaults stay.
  }
  setColorScheme(preferences().appearance);
}

/** Changes one preference and saves them all. */
export function setPreference<K extends keyof Preferences>(key: K, value: Preferences[K]) {
  const next = { ...preferences(), [key]: value };
  preferences.set(next);
  if (key === "appearance") setColorScheme(next.appearance);
  void Storage.setItem(storageKey, JSON.stringify(next)).catch(() => {});
}

/** Opens the Settings window, or brings it to the front; on `next` when given, else on the page it shows. */
export function openSettings(next?: SettingsPage) {
  if (next) page.set(next);
  if (shown()) Window.get(settingsWindowId)?.focus();
  else shown.set(true);
}

/** Shows `next` in the Settings window. */
export const showSettingsPage = (next: SettingsPage) => page.set(next);

/** The Settings window closed, or is to close. */
export const closeSettings = () => shown.set(false);
