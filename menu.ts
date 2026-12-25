// The menu bar, laid out as a Mac app's (DESIGN.md, App menu and updates).
import { effect, openUrl } from "nsh";
import { Menu, type MenuItem } from "nsh/desktop";
import { chatLastTurn, newConversation, retryLastTurn, undoLastTurn } from "./store/chat";
import { profileLabel } from "./gateway/profiles";
import type { ProfileRow } from "./gateway/protocol";
import { connectionSettings } from "./store/connection";
import { currentProfile, pickProfile, profileList } from "./store/profiles";
import { openSettings } from "./store/settings";
import { checkForUpdates } from "./store/updates";
import { searchConversations, showMainWindow, sidebarShown, toggleSidebar } from "./store/workspace";

const repository = "https://github.com/joris-gallot/talari";
const separator: MenuItem = { type: "separator" };

// The workspace's commands bring the main window back first: closed, it only hides.
const inWindow = (command: () => void) => () => {
  showMainWindow();
  command();
};

/** Sets the menu bar, and keeps its labels and enabled states in step with the app. */
export function setAppMenu(): void {
  effect(() => {
    const turn = chatLastTurn();
    const workspace = !!connectionSettings();
    const profiles = workspace ? profileList() : [];
    Menu.setApplicationMenu(items(workspace, sidebarShown(), { undo: !!turn, retry: !!turn?.resendable }, profileMenu(profiles, currentProfile())));
  });
}

/** The gateway's profiles, the current one checked, ⌃⌘1 to ⌃⌘9; no menu with only one. */
function profileMenu(profiles: readonly ProfileRow[], current: string | null): MenuItem[] {
  if (profiles.length < 2) return [];
  const submenu: MenuItem[] = profiles.map((row, index) => ({
    label: profileLabel(row),
    checked: row.name === current,
    shortcut: index < 9 ? `ctrl+mod+${index + 1}` : undefined,
    onSelect: inWindow(() => pickProfile(row.name)),
  }));
  return [{ label: "Profile", submenu }];
}

function items(workspace: boolean, sidebar: boolean, last: { undo: boolean; retry: boolean }, profile: MenuItem[]): MenuItem[] {
  return [
    {
      label: "Talari",
      submenu: [
        { role: "about" },
        { label: "Settings…", shortcut: "mod+,", disabled: !workspace, onSelect: () => openSettings() },
        { label: "Check for Updates…", onSelect: checkForUpdates },
        separator,
        { role: "hide" },
        { role: "hideOthers" },
        { role: "showAll" },
        separator,
        { role: "quit" },
      ],
    },
    { label: "File", submenu: [{ label: "New Conversation", shortcut: "mod+n", disabled: !workspace, onSelect: inWindow(newConversation) }] },
    {
      label: "Edit",
      submenu: [
        { role: "undo" },
        { role: "redo" },
        separator,
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { role: "selectAll" },
        separator,
        { label: "Search Conversations", shortcut: "mod+k", disabled: !workspace, onSelect: inWindow(searchConversations) },
      ],
    },
    {
      label: "Conversation",
      submenu: [
        { label: "Retry Last Message", shortcut: "mod+r", disabled: !workspace || !last.retry, onSelect: inWindow(() => void retryLastTurn()) },
        { label: "Undo Last Message", disabled: !workspace || !last.undo, onSelect: inWindow(() => void undoLastTurn()) },
      ],
    },
    ...profile,
    {
      label: "View",
      submenu: [
        { label: sidebar ? "Hide Sidebar" : "Show Sidebar", shortcut: "mod+b", disabled: !workspace, onSelect: inWindow(toggleSidebar) },
        separator,
        { role: "toggleFullScreen" },
      ],
    },
    {
      label: "Window",
      submenu: [{ role: "minimize" }, { role: "zoom" }, separator, { label: "Talari", shortcut: "mod+0", onSelect: showMainWindow }, separator, { role: "close" }],
    },
    {
      label: "Help",
      submenu: [
        { label: "Talari on GitHub", onSelect: () => void openUrl(repository) },
        { label: "Report an Issue", onSelect: () => void openUrl(`${repository}/issues/new`) },
      ],
    },
  ];
}
