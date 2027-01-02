// The menu bar, laid out as a Mac app's (DESIGN.md, App menu and updates), its shortcuts the user's (store/shortcuts).
import { effect, openUrl } from "nsh";
import { Menu, type MenuItem } from "nsh/desktop";
import { chatLastTurn, currentSessionId, newConversation, retryLastTurn, undoLastTurn } from "./store/chat";
import { gatewayOf } from "./gateway/agent";
import { gatewayScope, type ListedSession, type ListScope } from "./gateway/sessions";
import { gatewayLabel, hasGateways } from "./store/connection";
import { exportable, exportConversation } from "./store/export";
import { dictating, dictationAvailable, toggleDictation } from "./store/dictation";
import { openAgents } from "./store/agents";
import { type AgentRow, agentLabel, profileList } from "./store/profiles";
import { listScope, pinnableSession, setListScope, setSessionPinned } from "./store/sessions";
import { openPalette } from "./store/palette";
import { openSettings } from "./store/settings";
import { checkForUpdates } from "./store/updates";
import { menuShortcut } from "./store/shortcuts";
import { panelOffered, panelShown, searchConversations, showMainWindow, sidebarShown, togglePanel, toggleSidebar } from "./store/workspace";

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
    const workspace = !!hasGateways();
    const profiles = workspace ? profileList() : [];
    const dictation = dictationAvailable() ? { on: dictating() } : null;
    const last = { undo: !!turn, retry: !!turn?.resendable, export: exportable(), pin: pinnableSession(currentSessionId()) };
    Menu.setApplicationMenu(items(workspace, { sidebar: sidebarShown(), panel: panelShown() }, last, dictation, profileMenu(profiles, listScope())));
  });
}

/**
 * The Agent menu: the sidebar's filter, every profile (⌃⌘0) or one of the gateway's (⌃⌘1 to ⌃⌘9), with more than one,
 * and with several gateways each one's agents after the choice of them all; then Agent Settings. None on a gateway that
 * lists no profiles.
 */
function profileMenu(profiles: readonly AgentRow[], scope: ListScope): MenuItem[] {
  if (!profiles.length) return [];
  const edit: MenuItem = { label: "Agent Settings", shortcut: menuShortcut("agentSettings"), onSelect: () => openAgents() };
  if (profiles.length < 2) return [{ label: "Agent", submenu: [edit] }];
  const gateways = [...new Set(profiles.map((row) => gatewayOf(row.agent)))];
  const scopes = new Set<ListScope>([...profiles.map((row) => row.agent), ...(gateways.length > 1 ? gateways.map(gatewayScope) : [])]);
  const current = scopes.has(scope) ? scope : null;
  const agentItem = (row: AgentRow): MenuItem => {
    const index = profiles.indexOf(row);
    return {
      label: agentLabel(row.agent),
      checked: row.agent === current,
      shortcut: index < 9 ? `ctrl+mod+${index + 1}` : undefined,
      onSelect: inWindow(() => setListScope(row.agent)),
    };
  };
  const groups: MenuItem[] =
    gateways.length > 1
      ? gateways.flatMap((gateway) => [
          separator,
          { label: `All Agents on ${gatewayLabel(gateway)}`, checked: current === gatewayScope(gateway), onSelect: inWindow(() => setListScope(gatewayScope(gateway))) },
          ...profiles.filter((row) => gatewayOf(row.agent) === gateway).map(agentItem),
        ])
      : [separator, ...profiles.map(agentItem)];
  const submenu: MenuItem[] = [
    { label: "All Agents", checked: current === null, shortcut: "ctrl+mod+0", onSelect: inWindow(() => setListScope(null)) },
    ...groups,
    separator,
    edit,
  ];
  return [{ label: "Agent", submenu }];
}

function items(workspace: boolean, { sidebar, panel }: { sidebar: boolean; panel: boolean }, last: { undo: boolean; retry: boolean; export: boolean; pin: ListedSession | null }, dictation: { on: boolean } | null, profile: MenuItem[]): MenuItem[] {
  return [
    {
      label: "Talari",
      submenu: [
        { role: "about" },
        { label: "Settings", shortcut: menuShortcut("settings"), disabled: !workspace, onSelect: () => openSettings() },
        { label: "Check for Updates", shortcut: menuShortcut("checkForUpdates"), onSelect: checkForUpdates },
        separator,
        { role: "hide" },
        { role: "hideOthers" },
        { role: "showAll" },
        separator,
        { role: "quit" },
      ],
    },
    {
      label: "File",
      submenu: [
        { label: "New Conversation", shortcut: menuShortcut("newConversation"), disabled: !workspace, onSelect: inWindow(newConversation) },
        separator,
        { label: "Export as Markdown", shortcut: menuShortcut("exportConversation"), disabled: !workspace || !last.export, onSelect: () => void exportConversation() },
        {
          label: last.pin?.pinned ? "Unpin Conversation" : "Pin Conversation",
          shortcut: menuShortcut("pinConversation"),
          disabled: !workspace || !last.pin,
          onSelect: () => last.pin && void setSessionPinned(last.pin, !last.pin.pinned),
        },
      ],
    },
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
        { label: "Search Conversations", shortcut: menuShortcut("searchConversations"), disabled: !workspace, onSelect: inWindow(searchConversations) },
      ],
    },
    {
      label: "Conversation",
      submenu: [
        { label: "Retry Last Message", shortcut: menuShortcut("retryLastMessage"), disabled: !workspace || !last.retry, onSelect: inWindow(() => void retryLastTurn()) },
        { label: "Undo Last Message", shortcut: menuShortcut("undoLastMessage"), disabled: !workspace || !last.undo, onSelect: inWindow(() => void undoLastTurn()) },
        ...(dictation
          ? [separator, { label: dictation.on ? "Stop Dictation" : "Dictate", shortcut: menuShortcut("dictate"), disabled: !workspace, onSelect: inWindow(toggleDictation) }]
          : []),
      ],
    },
    ...profile,
    {
      label: "View",
      submenu: [
        { label: "Command Palette", shortcut: menuShortcut("commandPalette"), disabled: !workspace, onSelect: inWindow(openPalette) },
        separator,
        { label: sidebar ? "Hide Sidebar" : "Show Sidebar", shortcut: menuShortcut("toggleSidebar"), disabled: !workspace, onSelect: inWindow(toggleSidebar) },
        ...(panelOffered()
          ? [{ label: panel ? "Hide Panel" : "Show Panel", shortcut: menuShortcut("togglePanel"), disabled: !workspace, onSelect: inWindow(togglePanel) }]
          : []),
        separator,
        { role: "toggleFullScreen" },
      ],
    },
    {
      label: "Window",
      submenu: [{ role: "minimize" }, { role: "zoom" }, separator, { label: "Talari", shortcut: menuShortcut("mainWindow"), onSelect: showMainWindow }, separator, { role: "close" }],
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
