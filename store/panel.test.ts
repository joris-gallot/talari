import { expect, test } from "nsh/test";
import { addTab, closeTab, filesExpanded, openChanges, openDiff, openFile, openFiles, openProcesses, panelTabs, selectedTab, selectTab, setFilesExpanded, showPanelOf } from "./panel";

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

test("Changes opens in a new tab each time; a file's diff in a tab of its own, once", () => {
  showPanelOf("s6");
  openChanges();
  openChanges();
  openDiff("/w", "a.md");
  openDiff("/w", "b.md");
  openDiff("/w", "a.md");
  expect(panelTabs().map((tab) => (tab.kind === "diff" ? `diff:${tab.path}` : tab.kind))).toEqual(["changes", "changes", "diff:a.md", "diff:b.md"]);
  expect(selectedTab()).toMatchObject({ kind: "diff", root: "/w", path: "a.md" });
});

test("Processes opens in a new tab each time", () => {
  showPanelOf("s7");
  openProcesses();
  openProcesses();
  expect(panelTabs().map((tab) => tab.kind)).toEqual(["processes", "processes"]);
});
