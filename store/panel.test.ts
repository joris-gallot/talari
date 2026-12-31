import { expect, test } from "nsh/test";
import { addTab, closeTab, openFile, openFiles, panelTabs, selectedTab, selectTab, showPanelOf } from "./panel";

const kinds = () => panelTabs().map((tab) => (tab.kind === "file" ? `file:${tab.path}` : tab.kind));

test("a conversation starts on the launcher; Files opens in it, and a file in a tab of its own, once", () => {
  showPanelOf("s1");
  expect(kinds()).toEqual(["launcher"]);
  openFiles();
  expect(kinds()).toEqual(["files"]);
  openFile("/w/a.md");
  openFile("/w/b.md");
  openFile("/w/a.md");
  expect(kinds()).toEqual(["files", "file:/w/a.md", "file:/w/b.md"]);
  expect(selectedTab()).toMatchObject({ kind: "file", path: "/w/a.md" });
});

test("a new tab is the launcher; Files from it brings the open Files to the front and the launcher closes", () => {
  showPanelOf("s2");
  openFiles();
  addTab();
  expect(kinds()).toEqual(["files", "launcher"]);
  openFiles();
  expect(kinds()).toEqual(["files"]);
  expect(selectedTab().kind).toBe("files");
});

test("closing a tab selects the one before it; the last one closed leaves the launcher", () => {
  showPanelOf("s3");
  openFiles();
  openFile("/w/a.md");
  const [files, file] = panelTabs();
  selectTab(file!.id);
  closeTab(file!.id);
  expect(selectedTab().id).toBe(files!.id);
  closeTab(files!.id);
  expect(kinds()).toEqual(["launcher"]);
});

test("each conversation keeps its tabs; a new one's stay with it as its first message creates it", () => {
  showPanelOf("s4");
  openFiles();
  showPanelOf(null);
  expect(kinds()).toEqual(["launcher"]);
  openFiles();
  openFile("/w/n.md");
  showPanelOf("s5", true);
  expect(kinds()).toEqual(["files", "file:/w/n.md"]);
  showPanelOf("s4");
  expect(kinds()).toEqual(["files"]);
  showPanelOf(null);
  expect(kinds()).toEqual(["launcher"]);
});
