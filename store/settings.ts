// The app's preferences, kept between launches, and the Settings window: whether it shows and which page.
import { computed, platform, signal, Storage } from "nsh";
import { Window } from "nsh/desktop";

export type Appearance = "system" | "light" | "dark";

/** How a reply's text shows: straight on the ground, or in a bubble as the user's message is. */
export type ReplyStyle = "plain" | "bubble";

/** Talari's own theme, the Hermes skin of the open conversation's agent, or a Talari skin by id. */
export type ThemeSource = "talari" | "hermes" | `skin:${string}`;

export interface Preferences {
  /** The colors the windows show: the system's, as it changes, or one kept whatever it says. */
  appearance: Appearance;
  /** Where the theme comes from. */
  theme: ThemeSource;
  /** The main window's background picture: its file in the app's data, `null` for the theme's background alone. */
  backdrop: string | null;
  /** The picture drawn as dots fading into the theme's background, as a skin's `halftone` and `fade`. */
  backdropDots: boolean;
  /** How much of the theme's background covers the picture, the skin's background or the glass, 0 to 90 (%); `null`: the skin's own, else 60. */
  veil: number | null;
  /** How much of the theme's background washes the sidebar and the window's bar over their blur, 0 to 90 (%); `null`: 20. */
  chrome: number | null;
  /** The desktop shows through the main window, blurred, where nothing else covers its ground. */
  glass: boolean;
  /** How the agents' replies show. */
  replyStyle: ReplyStyle;
  /** The chimes. */
  sounds: boolean;
  /** Chime and notify when the agent waits on an approval or a question. */
  needsYou: boolean;
  /** Chime and notify when a turn ends or fails. */
  replies: boolean;
  /** Each reply of the open conversation read aloud by its agent's voice as its turn ends. */
  readReplies: boolean;
  /** The language dictation hears, a BCP 47 tag; `null` for the user's own. */
  dictationLanguage: string | null;
  /** Talari's icon in the menu bar. */
  menuBar: boolean;
  /** The keystroke that brings Talari forward from any app (`"alt+space"`); `null` for none. */
  shortcut: string | null;
  /** A skin from a reply was applied or saved: the empty conversation no longer offers to ask for one. */
  skinFromReply: boolean;
}

export type SettingsPage = "general" | "appearance" | "notifications" | "voice" | "shortcuts" | "gateway";

/** Each page's name, in its sidebar and the command palette. */
export const settingsPageLabel: Record<SettingsPage, string> = {
  general: "General",
  appearance: "Appearance",
  notifications: "Notifications",
  voice: "Voice",
  shortcuts: "Shortcuts",
  gateway: "Gateway",
};

const storageKey = "talari.preferences";
const defaults: Preferences = {
  appearance: "system",
  theme: "talari",
  backdrop: null,
  backdropDots: false,
  veil: null,
  chrome: null,
  glass: false,
  replyStyle: "bubble",
  sounds: true,
  needsYou: true,
  replies: true,
  readReplies: false,
  dictationLanguage: null,
  menuBar: true,
  shortcut: "alt+space",
  skinFromReply: false,
};
export const settingsWindowId = "settings";

const preferences = signal<Preferences>(defaults);
const shown = signal(false);
// General's rows (the menu bar icon, the shortcut, opening at login) and Shortcuts' menu bar are the desktop's: the web leaves them out.
export const settingsPages: readonly SettingsPage[] =
  platform.os === "web" ? ["appearance", "notifications", "voice", "gateway"] : ["general", "appearance", "notifications", "voice", "shortcuts", "gateway"];
const page = signal<SettingsPage>(settingsPages[0]);

/** The preferences (tracked where they are read). */
export const currentPreferences = () => preferences();

/** Whether replies show in bubbles: one setting, for the many rows that read it (tracked where it is read). */
export const replyBubbles = computed(() => preferences().replyStyle === "bubble");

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
}

/** Changes one preference and saves them all. */
export function setPreference<K extends keyof Preferences>(key: K, value: Preferences[K]) {
  const next = { ...preferences(), [key]: value };
  preferences.set(next);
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
