// The panel's tabs beside the open conversation: each conversation keeps its own while the app runs, a new one's
// staying with it as its first message creates it. A tab is the launcher, Files, or a file.
import { signal, untracked } from "nsh";
import { onGatewayForgotten } from "./connection";
import { keyed } from "./keyed";

/** What the launcher opens in its tab. */
export type PanelView = "files";

export type PanelTab = { id: string; kind: "launcher" } | { id: string; kind: "files" } | { id: string; kind: "file"; path: string };

interface Tabs {
  tabs: PanelTab[];
  selected: string;
  /** Files' folders opened and its entry selected, by path. */
  expanded: string[];
  entry: string | null;
}

// The key of a conversation not created yet.
const newKey = "new";
const byConversation = keyed<Tabs>();
// The conversation whose tabs show.
const shownKey = signal(newKey);
let next = 0;

const tabId = () => `tab-${++next}`;
const fresh = (): Tabs => {
  const id = tabId();
  return { tabs: [{ id, kind: "launcher" }], selected: id, expanded: [], entry: null };
};

const current = () => byConversation.get(shownKey()) ?? untracked(() => {
  const tabs = fresh();
  byConversation.put(shownKey(), tabs);
  return tabs;
});
const change = (edit: (tabs: Tabs) => Tabs) => {
  const key = untracked(shownKey);
  byConversation.put(key, edit(untracked(() => byConversation.get(key)) ?? fresh()));
};

/**
 * Shows the tabs of the conversation that opens (`null`: a new one). `created`: the new conversation the tabs were
 * opened in just got its id, and keeps them.
 */
export function showPanelOf(id: string | null, created = false) {
  const key = id ?? newKey;
  if (created && key !== newKey) {
    const moving = untracked(() => byConversation.get(newKey));
    if (moving) {
      byConversation.put(key, moving);
      byConversation.remove(newKey);
    }
  } else if (key === newKey) byConversation.remove(newKey);
  // A conversation opened for the first time starts on the launcher.
  if (!untracked(() => byConversation.get(key))) byConversation.put(key, fresh());
  shownKey.set(key);
}

/** The open conversation's tabs (tracked where it is read). */
export const panelTabs = (): readonly PanelTab[] => current().tabs;

/** The tab shown (tracked where it is read). */
export const selectedTab = (): PanelTab => {
  const tabs = current();
  return tabs.tabs.find((tab) => tab.id === tabs.selected) ?? tabs.tabs[0]!;
};

export function selectTab(id: string) {
  change((tabs) => (tabs.tabs.some((tab) => tab.id === id) ? { ...tabs, selected: id } : tabs));
}

/** Opens a tab on the launcher, after the others. */
export function addTab() {
  const id = tabId();
  change((tabs) => ({ ...tabs, tabs: [...tabs.tabs, { id, kind: "launcher" }], selected: id }));
}

/** Closes a tab, selecting the one before it; the last one closed leaves the launcher. */
export function closeTab(id: string) {
  change((tabs) => {
    const at = tabs.tabs.findIndex((tab) => tab.id === id);
    if (at < 0) return tabs;
    const rest = tabs.tabs.filter((tab) => tab.id !== id);
    if (!rest.length) {
      const launcher = tabId();
      return { ...tabs, tabs: [{ id: launcher, kind: "launcher" }], selected: launcher };
    }
    const selected = tabs.selected === id ? rest[Math.max(0, at - 1)]!.id : tabs.selected;
    return { ...tabs, tabs: rest, selected };
  });
}

/**
 * Opens `view` in the launcher `from`: a view the conversation has open already is brought to the front instead, and
 * the launcher closes.
 */
export function openView(view: PanelView, from: string) {
  change((tabs) => {
    const open = tabs.tabs.find((tab) => tab.kind === view);
    if (open) return { ...tabs, tabs: tabs.tabs.filter((tab) => tab.id !== from || tab.id === open.id), selected: open.id };
    return { ...tabs, tabs: tabs.tabs.map((tab): PanelTab => (tab.id === from ? { id: tab.id, kind: view } : tab)), selected: from };
  });
}

/** Opens Files, from the launcher shown or in a tab of its own; brought to the front when it is open. */
export function openFiles() {
  const shown = untracked(selectedTab);
  if (shown.kind === "launcher") return openView("files", shown.id);
  change((tabs) => {
    const open = tabs.tabs.find((tab) => tab.kind === "files");
    if (open) return { ...tabs, selected: open.id };
    const id = tabId();
    return { ...tabs, tabs: [...tabs.tabs, { id, kind: "files" }], selected: id };
  });
}

/** Opens the file at `path` in a tab of its own, after the others; a file open already is brought to the front. */
export function openFile(path: string) {
  change((tabs) => {
    const open = tabs.tabs.find((tab) => tab.kind === "file" && tab.path === path);
    if (open) return { ...tabs, selected: open.id };
    const id = tabId();
    return { ...tabs, tabs: [...tabs.tabs, { id, kind: "file", path }], selected: id };
  });
}

/** Files' folders opened, by path (tracked where it is read). */
export const filesExpanded = (): readonly string[] => current().expanded;

export function setFilesExpanded(expanded: readonly string[]) {
  change((tabs) => ({ ...tabs, expanded: [...expanded] }));
}

/** Files' entry selected (tracked where it is read). */
export const filesEntry = (): string | null => current().entry;

export function selectFilesEntry(path: string | null) {
  change((tabs) => ({ ...tabs, entry: path }));
}

onGatewayForgotten(() => {
  byConversation.clear();
  byConversation.put(untracked(shownKey), fresh());
});
