// The app's commands and their keyboard shortcuts (DESIGN.md, Settings, Shortcuts): each command's default, the user's
// own kept between launches, the menu bar and the workspace's keys reading them, and a shortcut checked before it is taken.
import { effect, keymap, signal, Storage, untracked } from "nsh";
import { canonicalKeystroke, commandKeystroke } from "../ui/keystroke";
import { currentPreferences } from "./settings";

/** A command of the menu bar that can have a shortcut. */
export type Command =
  | "settings"
  | "checkForUpdates"
  | "newConversation"
  | "exportConversation"
  | "pinConversation"
  | "searchConversations"
  | "retryLastMessage"
  | "undoLastMessage"
  | "dictate"
  | "agentSettings"
  | "commandPalette"
  | "toggleSidebar"
  | "togglePanel"
  | "mainWindow";

/** The menu of the menu bar a command is in. */
export type CommandMenu = "Talari" | "File" | "Edit" | "Conversation" | "Agent" | "View" | "Window";

/** Each command: its name on the Shortcuts page, its menu, and its shortcut by default (`null`: none), in the menu bar's order. */
export const commands: Record<Command, { label: string; menu: CommandMenu; keystroke: string | null }> = {
  settings: { label: "Settings", menu: "Talari", keystroke: "mod+," },
  checkForUpdates: { label: "Check for Updates", menu: "Talari", keystroke: null },
  newConversation: { label: "New Conversation", menu: "File", keystroke: "mod+n" },
  exportConversation: { label: "Export as Markdown", menu: "File", keystroke: "shift+mod+e" },
  pinConversation: { label: "Pin Conversation", menu: "File", keystroke: null },
  searchConversations: { label: "Search Conversations", menu: "Edit", keystroke: "shift+mod+f" },
  retryLastMessage: { label: "Retry Last Message", menu: "Conversation", keystroke: "mod+r" },
  undoLastMessage: { label: "Undo Last Message", menu: "Conversation", keystroke: null },
  dictate: { label: "Dictate", menu: "Conversation", keystroke: "shift+mod+d" },
  agentSettings: { label: "Agent Settings", menu: "Agent", keystroke: "shift+mod+a" },
  commandPalette: { label: "Command Palette", menu: "View", keystroke: "mod+k" },
  toggleSidebar: { label: "Show or Hide Sidebar", menu: "View", keystroke: "mod+b" },
  togglePanel: { label: "Show or Hide Panel", menu: "View", keystroke: "alt+mod+b" },
  mainWindow: { label: "Main Window", menu: "Window", keystroke: "mod+0" },
};

/** The commands of each menu, the menus in the menu bar's order. */
export const commandMenus: { menu: CommandMenu; commands: Command[] }[] = (["Talari", "File", "Edit", "Conversation", "Agent", "View", "Window"] as const).map(
  (menu) => ({ menu, commands: (Object.keys(commands) as Command[]).filter((command) => commands[command].menu === menu) }),
);

// What macOS and the Edit menu keep, and the Agent menu's keys for its agents.
const reserved: Record<string, string> = {
  "mod+q": "Quit",
  "mod+h": "Hide Talari",
  "alt+mod+h": "Hide Others",
  "mod+m": "Minimize",
  "mod+w": "Close",
  "ctrl+mod+f": "Enter Full Screen",
  "mod+z": "Undo",
  "shift+mod+z": "Redo",
  "mod+x": "Cut",
  "mod+c": "Copy",
  "mod+v": "Paste",
  "mod+a": "Select All",
  "mod+tab": "the app switcher",
  "mod+space": "Spotlight",
  "mod+`": "the window switcher",
  ...Object.fromEntries(Array.from({ length: 10 }, (_, digit) => [`ctrl+mod+${digit}`, "the Agent menu"])),
};

const storageKey = "talari.shortcuts";
// The user's shortcuts that differ from the defaults; `null`: the command has none.
const own = signal<Partial<Record<Command, string | null>>>({});
const recording = signal<Command | null>(null);
const refusal = signal<{ command: Command; message: string } | null>(null);

/** A command's shortcut, the user's or its default; `null` for none (tracked where it is read). */
export function shortcutOf(command: Command): string | null {
  const mine = own()[command];
  return mine === undefined ? commands[command].keystroke : mine;
}

/** A command's shortcut as the menus show it (`⇧⌘E`); `null` for none (tracked where it is read). */
export function shortcutLabelOf(command: Command): string | null {
  const keystroke = shortcutOf(command);
  return keystroke ? keymap.label(keystroke) : null;
}

/** A command's shortcut for a menu item. */
export const menuShortcut = (command: Command): string | undefined => shortcutOf(command) ?? undefined;

/** Whether a command's shortcut differs from its default (tracked where it is read). */
export const shortcutChanged = (command: Command) => own()[command] !== undefined;

/** Whether any shortcut differs from its default (tracked where it is read). */
export const shortcutsChanged = () => Object.keys(own()).length > 0;

/** The last shortcut refused, and the command it was for (tracked where it is read). */
export const shortcutRefusal = () => refusal();

/** The command whose shortcut is being recorded (tracked where it is read). */
export const recordingShortcut = () => recording();

/** Records a command's shortcut: the workspace's keys rest meanwhile, so the key pressed comes to the field. */
export function startRecording(command: Command) {
  recording.set(command);
  refusal.set(null);
}

export function stopRecording() {
  recording.set(null);
  refusal.set(null);
}

/** Runs `handler` on a command's shortcut while the calling component shows, following its changes; none while one is recorded. */
export function bindCommand(command: Command, handler: () => void) {
  effect(() => {
    const keystroke = shortcutOf(command);
    if (!keystroke || recording()) return;
    return keymap.bind(keystroke, () => handler());
  });
}

/** Why `keystroke` cannot be `command`'s, or `null` when it can. */
export function shortcutRefused(command: Command, keystroke: string): string | null {
  const canonical = canonicalKeystroke(keystroke);
  const label = keymap.label(canonical);
  if (!commandKeystroke(canonical)) return "Hold ⌘ or ⌃ with the key, or use a function key, so it types nothing in a field.";
  if (reserved[canonical]) return `${label} is taken by ${reserved[canonical]}.`;
  const other = (Object.keys(commands) as Command[]).find((each) => each !== command && shortcutOf(each) && canonicalKeystroke(shortcutOf(each)!) === canonical);
  if (other) return `${label} is taken by ${commands[other].label}.`;
  const global = currentPreferences().shortcut;
  if (global && canonicalKeystroke(global) === canonical) return `${label} is taken by the shortcut that shows Talari from any app.`;
  return null;
}

/** Gives a command `keystroke` (`null`: none); a shortcut refused is not taken and says why. Returns whether it was taken. */
export function setShortcut(command: Command, keystroke: string | null): boolean {
  const canonical = keystroke && canonicalKeystroke(keystroke);
  const why = canonical ? untracked(() => shortcutRefused(command, canonical)) : null;
  refusal.set(why ? { command, message: why } : null);
  if (why) return false;
  const fallback = commands[command].keystroke;
  const { [command]: _was, ...rest } = untracked(own);
  save(canonical === (fallback && canonicalKeystroke(fallback)) ? rest : { ...rest, [command]: canonical });
  return true;
}

/** Gives a command its default shortcut back. */
export function resetShortcut(command: Command) {
  const { [command]: _was, ...rest } = untracked(own);
  refusal.set(null);
  save(rest);
}

/** Gives every command its default shortcut back. */
export function resetShortcuts() {
  refusal.set(null);
  save({});
}

/** Reads the shortcuts kept; one that is no longer a command, or no longer allowed, is dropped. */
export async function restoreShortcuts() {
  const saved = await Storage.getItem(storageKey).catch(() => null);
  if (!saved) return;
  try {
    const raw = JSON.parse(saved) as Record<string, unknown>;
    own.set(
      Object.fromEntries(
        Object.entries(raw).filter(
          ([command, keystroke]) => command in commands && (keystroke === null || (typeof keystroke === "string" && commandKeystroke(keystroke) && !reserved[canonicalKeystroke(keystroke)])),
        ),
      ) as Partial<Record<Command, string | null>>,
    );
  } catch {
    // Unreadable: the defaults stay.
  }
}

function save(next: Partial<Record<Command, string | null>>) {
  own.set(next);
  void Storage.setItem(storageKey, JSON.stringify(next)).catch(() => {});
}
