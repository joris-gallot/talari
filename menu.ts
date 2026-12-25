// The menu bar, laid out as a Mac app's (DESIGN.md, App menu and updates).
import { effect, openUrl } from "nsh";
import { Menu, type MenuItem } from "nsh/desktop";
import { newConversation } from "./store/chat";
import { connectionSettings } from "./store/connection";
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
  effect(() => Menu.setApplicationMenu(items(!!connectionSettings(), sidebarShown())));
}

function items(workspace: boolean, sidebar: boolean): MenuItem[] {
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
