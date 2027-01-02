// The command palette (⌘K) over the main window: the store's entries as its rows, each led by an agent's avatar or an icon.
import type { SettingsPage } from "../store/settings";
import type { Command } from "../store/shortcuts";
import { closePalette, type PaletteEntry, type PaletteKind, paletteGroup, paletteOpen, paletteQuery, paletteSearching, paletteShown, runPaletteEntry, setPaletteQuery } from "../store/palette";
import { chromePercent } from "../store/backdrop";
import { CommandPalette, type IconName, type PaletteRow } from "../ui";
import { itemOf } from "./ProfilePickers";

const kindIcon: Record<PaletteKind, IconName> = {
  recent: "clock",
  conversation: "search",
  command: "chevron-right",
  agent: "plus",
  filter: "layers",
  theme: "palette",
  settings: "settings",
  agentSettings: "users",
};

// What Return does to each kind of entry, named in the footer.
const kindAction: Record<PaletteKind, string> = {
  recent: "Open Conversation",
  conversation: "Open Conversation",
  command: "Run Command",
  agent: "Start Conversation",
  filter: "Filter Sidebar",
  theme: "Apply Theme",
  settings: "Open Settings",
  agentSettings: "Open Agent Settings",
};

const commandIcon: Record<Command, IconName> = {
  settings: "settings",
  checkForUpdates: "circle-arrow-down",
  newConversation: "plus",
  exportConversation: "file-down",
  pinConversation: "pin",
  searchConversations: "search",
  retryLastMessage: "refresh-cw",
  undoLastMessage: "rotate-ccw",
  dictate: "mic",
  agentSettings: "users",
  commandPalette: "search",
  toggleSidebar: "panel-left",
  togglePanel: "panel-right",
  mainWindow: "app-window",
};

const pageIcon: Record<SettingsPage, IconName> = {
  general: "settings",
  appearance: "palette",
  notifications: "bell",
  voice: "mic",
  shortcuts: "keyboard",
  gateway: "server",
};

function iconOf(entry: PaletteEntry): IconName {
  if (entry.kind === "command") return commandIcon[entry.key as Command];
  if (entry.kind === "settings") return pageIcon[entry.key as SettingsPage];
  return kindIcon[entry.kind];
}

const rowOf = (entry: PaletteEntry): PaletteRow => ({
  id: entry.id,
  label: entry.label,
  group: paletteGroup[entry.kind],
  detail: entry.detail,
  avatar: entry.agent ? itemOf(entry.agent) : null,
  icon: iconOf(entry),
  shortcut: entry.shortcut,
  checked: entry.checked,
  action: kindAction[entry.kind],
});

export function Palette() {
  return (
    <CommandPalette
      open={paletteOpen()}
      query={paletteQuery()}
      onQuery={setPaletteQuery}
      rows={paletteShown().map(rowOf)}
      busy={paletteSearching()}
      placeholder="Search conversations and commands"
      empty="Nothing matches."
      onSelect={runPaletteEntry}
      onClose={closePalette}
      wash={chromePercent()}
      testID="command-palette"
    />
  );
}
