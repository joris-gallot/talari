import { expect, test } from "nsh/test";
import { addTab, changesScope, closeTab, filesExpanded, openChanges, openDiff, openFile, openFiles, openProcesses, panelTabs, selectedTab, selectTab, setFilesExpanded, showChangesScope, showPanelOf } from "./panel";

const kinds = () => panelTabs().map((tab) => (tab.kind === "file" ? `file:${tab.path}` : tab.kind));

test("a conversation starts on the launcher, with no tab; Files opens in a tab, and a file in one of its own, once", () => {
  showPanelOf("s1");
  expect(kinds()).toEqual([]);
  expect(selectedTab()).toBeNull();
  openFiles();
  expect(kinds()).toEqual(["files"]);
  openFile("/w/a.md");
  openFile("/w/b.md");
  openFile("/w/a.md");
  expect(kinds()).toEqual(["files", "file:/w/a.md", "file:/w/b.md"]);
  expect(selectedTab()).toMatchObject({ kind: "file", path: "/w/a.md" });
});

test("a new tab shows the launcher with none selected; Files from it opens another Files, its folders its own", () => {
  showPanelOf("s2");
  openFiles();
  const first = selectedTab()!.id;
  setFilesExpanded(first, ["/w/src"]);
  addTab();
  expect(selectedTab()).toBeNull();
  expect(kinds()).toEqual(["files"]);
  openFiles();
  expect(kinds()).toEqual(["files", "files"]);
  const second = selectedTab()!.id;
  expect(second).not.toBe(first);
  expect(filesExpanded(second)).toEqual([]);
  expect(filesExpanded(first)).toEqual(["/w/src"]);
});

test("closing a tab selects the one before it; the last one closed leaves none, on the launcher", () => {
  showPanelOf("s3");
  openFiles();
  openFile("/w/a.md");
  const [files, file] = panelTabs();
  selectTab(file!.id);
  closeTab(file!.id);
  expect(selectedTab()!.id).toBe(files!.id);
  closeTab(files!.id);
  expect(kinds()).toEqual([]);
  expect(selectedTab()).toBeNull();
});

test("each conversation keeps its tabs; a new one's stay with it as its first message creates it", () => {
  showPanelOf("s4");
  openFiles();
  showPanelOf(null);
  expect(kinds()).toEqual([]);
  openFiles();
  openFile("/w/n.md");
  showPanelOf("s5", true);
  expect(kinds()).toEqual(["files", "file:/w/n.md"]);
  showPanelOf("s4");
  expect(kinds()).toEqual(["files"]);
  showPanelOf(null);
  expect(kinds()).toEqual([]);
});

test("Changes opens once, brought to the front after; a file's diff in a tab of its own, once", () => {
  showPanelOf("s6");
  openChanges();
  openFiles();
  // The scope picked stays with its tab, brought to the front again.
  const changes = panelTabs()[0]!.id;
  expect(changesScope(changes)).toBeNull();
  showChangesScope(changes, "conversation");
  openChanges();
  expect(selectedTab()).toMatchObject({ kind: "changes", scope: "conversation" });
  openDiff("repository", "/w", "a.md");
  openDiff("repository", "/w", "b.md");
  openDiff("repository", "/w", "a.md");
  expect(panelTabs().map((tab) => (tab.kind === "diff" ? `diff:${tab.path}` : tab.kind))).toEqual(["changes", "files", "diff:a.md", "diff:b.md"]);
  expect(selectedTab()).toMatchObject({ kind: "diff", scope: "repository", root: "/w", path: "a.md" });
  // The same file's diff since the oldest checkpoint is another tab.
  openDiff("conversation", "/w", "a.md");
  expect(panelTabs().length).toBe(5);
});

test("Processes opens once, brought to the front after, while Files opens anew each time", () => {
  showPanelOf("s7");
  openProcesses();
  openFiles();
  addTab();
  openProcesses();
  openFiles();
  expect(panelTabs().map((tab) => tab.kind)).toEqual(["processes", "files", "files"]);
  openProcesses();
  expect(selectedTab()?.kind).toBe("processes");
});
