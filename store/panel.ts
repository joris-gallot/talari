// The panel's tabs beside the open conversation: each conversation keeps its own while the app runs, a new one's
// staying with it as its first message creates it. A tab is Files, a file, Changes, a file's diff, Processes or a file's
// version history; with none selected, the launcher shows.
import { signal, untracked } from "nsh";
import { onGatewayForgotten } from "./connection";
import { keyed } from "./keyed";
import { hidePanel } from "./workspace";

/** What Changes compares: the git repository with its last commit, or the folder with Hermes' oldest checkpoint of it. */
export type ChangesScope = "repository" | "conversation";

export type PanelTab =
  | {
      id: string;
      kind: "files";
      /** Its folders opened and its entry selected, by path: each Files tab keeps its own. */
      expanded: string[];
      entry: string | null;
    }
  | { id: string; kind: "file"; path: string }
  /** `scope`: the one picked, `null` while none is (the repository, unless the folder is in none). */
  | { id: string; kind: "changes"; scope: ChangesScope | null }
  /** A changed file's diff: `path` from `root`, the repository's or the conversation's folder. */
  | { id: string; kind: "diff"; scope: ChangesScope; root: string; path: string }
  | { id: string; kind: "processes" }
  /** A file's versions that the conversation's checkpoints keep: `selected`, the one compared, `null` while none was picked. */
  | { id: string; kind: "versions"; path: string; selected: string | null };

interface Tabs {
  tabs: PanelTab[];
  /** null: the launcher shows. */
  selected: string | null;
}

// The key of a conversation not created yet.
const newKey = "new";
const byConversation = keyed<Tabs>();
// The conversation whose tabs show.
const shownKey = signal(newKey);
let next = 0;

const tabId = () => `tab-${++next}`;
const fresh = (): Tabs => ({ tabs: [], selected: null });

const current = () => byConversation.get(shownKey()) ?? untracked(() => {
  const tabs = fresh();
  byConversation.put(shownKey(), tabs);
  return tabs;
});
const change = (edit: (tabs: Tabs) => Tabs) => {
  const key = untracked(shownKey);
  byConversation.put(key, edit(untracked(() => byConversation.get(key)) ?? fresh()));
};
const append = (tab: PanelTab) => change((tabs) => ({ tabs: [...tabs.tabs, tab], selected: tab.id }));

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

/** The tab shown, null while the launcher shows (tracked where it is read). */
export const selectedTab = (): PanelTab | null => {
  const tabs = current();
  return tabs.tabs.find((tab) => tab.id === tabs.selected) ?? null;
};

export function selectTab(id: string) {
  change((tabs) => (tabs.tabs.some((tab) => tab.id === id) ? { ...tabs, selected: id } : tabs));
}

/** Shows the launcher, no tab selected: what it opens comes in a new tab. */
export function addTab() {
  change((tabs) => ({ ...tabs, selected: null }));
}

/** Closes a tab, selecting the one before it; the last one closed hides the panel, which opens again on the launcher. */
export function closeTab(id: string) {
  const tabs = untracked(current);
  const at = tabs.tabs.findIndex((tab) => tab.id === id);
  if (at < 0) return;
  const rest = tabs.tabs.filter((tab) => tab.id !== id);
  const selected = tabs.selected === id ? (rest[Math.max(0, at - 1)]?.id ?? null) : tabs.selected;
  change(() => ({ tabs: rest, selected }));
  if (!rest.length) hidePanel();
}

/** Opens Files in a new tab, after the others: a conversation can keep several, each with its own folders opened. */
export function openFiles() {
  append({ id: tabId(), kind: "files", expanded: [], entry: null });
}

/** Brings the conversation's first Files tab to the front, else opens one. */
export function revealFiles() {
  const open = untracked(current).tabs.find((tab) => tab.kind === "files");
  if (open) selectTab(open.id);
  else openFiles();
}

// Opens the view of `kind` the conversation has once: its tab brought to the front, else a new one after the others. A
// second would show the same, as these views keep nothing of their own.
function openSingle(made: Extract<PanelTab, { kind: "changes" | "processes" }>) {
  const open = untracked(current).tabs.find((tab) => tab.kind === made.kind);
  if (open) selectTab(open.id);
  else append(made);
}

/** Opens Changes: its tab when the conversation has one, else a new one. */
export const openChanges = () => openSingle({ id: tabId(), kind: "changes", scope: null });

/** Opens Processes: its tab when the conversation has one, else a new one. */
export const openProcesses = () => openSingle({ id: tabId(), kind: "processes" });

/**
 * Opens the diff of `path` from `root` (`scope` says against what), in a tab of its own; one open already is brought
 * to the front.
 */
export function openDiff(scope: ChangesScope, root: string, path: string) {
  const open = untracked(current).tabs.find((tab) => tab.kind === "diff" && tab.scope === scope && tab.root === root && tab.path === path);
  if (open) selectTab(open.id);
  else append({ id: tabId(), kind: "diff", scope, root, path });
}

/** Opens the file at `path` in a tab of its own, after the others; a file open already is brought to the front. */
export function openFile(path: string) {
  const open = untracked(current).tabs.find((tab) => tab.kind === "file" && tab.path === path);
  if (open) selectTab(open.id);
  else append({ id: tabId(), kind: "file", path });
}

/** Closes the tab of the file at `path`, or every file's tab with `null`. */
export function closeFileTabs(path: string | null) {
  for (const tab of untracked(current).tabs) if (tab.kind === "file" && (path === null || tab.path === path)) closeTab(tab.id);
}

/** Opens the version history of the file at `path`, in a tab of its own; one open already is brought to the front. */
export function openVersions(path: string) {
  const open = untracked(current).tabs.find((tab) => tab.kind === "versions" && tab.path === path);
  if (open) selectTab(open.id);
  else append({ id: tabId(), kind: "versions", path, selected: null });
}

/** The version a history tab compares, `null` while none was picked (tracked where it is read). */
export const pickedVersion = (id: string): string | null => {
  const tab = current().tabs.find((each) => each.id === id);
  return tab?.kind === "versions" ? tab.selected : null;
};

export function pickVersion(id: string, hash: string) {
  change((tabs) => ({ ...tabs, tabs: tabs.tabs.map((tab) => (tab.id === id && tab.kind === "versions" ? { ...tab, selected: hash } : tab)) }));
}

const filesTab = (id: string) => {
  const tab = current().tabs.find((each) => each.id === id);
  return tab?.kind === "files" ? tab : null;
};
const changeFiles = (id: string, edit: (tab: Extract<PanelTab, { kind: "files" }>) => PanelTab) =>
  change((tabs) => ({ ...tabs, tabs: tabs.tabs.map((tab) => (tab.id === id && tab.kind === "files" ? edit(tab) : tab)) }));

/** A Files tab's folders opened, by path (tracked where it is read). */
export const filesExpanded = (id: string): readonly string[] => filesTab(id)?.expanded ?? [];

export function setFilesExpanded(id: string, expanded: readonly string[]) {
  changeFiles(id, (tab) => ({ ...tab, expanded: [...expanded] }));
}

/** A Files tab's entry selected (tracked where it is read). */
export const filesEntry = (id: string): string | null => filesTab(id)?.entry ?? null;

export function selectFilesEntry(id: string, path: string | null) {
  changeFiles(id, (tab) => ({ ...tab, entry: path }));
}

/** The scope a Changes tab shows, `null` while none was picked (tracked where it is read). */
export const changesScope = (id: string): ChangesScope | null => {
  const tab = current().tabs.find((each) => each.id === id);
  return tab?.kind === "changes" ? tab.scope : null;
};

export function showChangesScope(id: string, scope: ChangesScope) {
  change((tabs) => ({ ...tabs, tabs: tabs.tabs.map((tab) => (tab.id === id && tab.kind === "changes" ? { ...tab, scope } : tab)) }));
}

onGatewayForgotten(() => {
  byConversation.clear();
  byConversation.put(untracked(shownKey), fresh());
});
