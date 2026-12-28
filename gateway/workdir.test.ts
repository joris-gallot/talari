import { expect, test } from "nsh/test";
import { GatewayError } from "./errors";
import { completionWord, folderName, folderPath, foldersOf, parentFolder, resolveFolder, workdirFailure } from "./workdir";

test("a folder is named by its last part", () => {
  expect(folderName("/home/hermes/backup-scripts")).toBe("backup-scripts");
  expect(folderName("/home/hermes/web-app/")).toBe("web-app");
  expect(folderName("/")).toBe("/");
  expect(folderName("~")).toBe("~");
});

test("the agent's default folder, unresolved before a conversation starts, reads as such and takes paths as typed", () => {
  expect(folderName(".")).toBe("Default folder");
  expect(folderPath(".")).toBe("The agent's default folder");
  expect(folderPath("/root")).toBe("/root");
  expect(resolveFolder("projects/", ".")).toBe("projects");
  expect(resolveFolder("./projects", ".")).toBe("./projects");
  expect(completionWord("", ".")).toBe("./");
});

test("a typed folder resolves against the current one unless it starts at / or ~", () => {
  expect(resolveFolder("src", "/home/hermes/web-app")).toBe("/home/hermes/web-app/src");
  expect(resolveFolder("/srv/sites/", "/home/hermes")).toBe("/srv/sites");
  expect(resolveFolder("~/notes", "/home/hermes")).toBe("~/notes");
  expect(resolveFolder("../notes", "/home/hermes/web-app")).toBe("/home/hermes/web-app/../notes");
  expect(resolveFolder("/", null)).toBe("/");
  expect(resolveFolder("  ", "/home")).toBe(null);
});

test("a folder's parent stops at the top", () => {
  expect(parentFolder("/home/hermes/web-app")).toBe("/home/hermes");
  expect(parentFolder("/home/")).toBe("/");
  expect(parentFolder("~/notes")).toBe("~");
  expect(parentFolder("/")).toBe(null);
  expect(parentFolder("~")).toBe(null);
});

test("completion asks for a folder's insides while the query ends in /, and for the current folder's when empty", () => {
  expect(completionWord("", "/home/hermes/web-app")).toBe("/home/hermes/web-app/");
  expect(completionWord("", null)).toBe("~/");
  expect(completionWord("/home/hermes/", "/x")).toBe("/home/hermes/");
  expect(completionWord("/home/hermes/we", "/x")).toBe("/home/hermes/we");
  expect(completionWord("src/", "/home/hermes/web-app")).toBe("/home/hermes/web-app/src/");
  expect(completionWord("/", null)).toBe("/");
});

test("completions keep the folders, as whole paths from the word's folder", () => {
  const items = [
    { text: "../web-app/", display: "web-app/", meta: "dir" },
    { text: "../notes.md", display: "notes.md", meta: "" },
    { text: "~/backup-scripts/", display: "backup-scripts/", meta: "dir" },
  ];
  expect(foldersOf({ items }, "/home/hermes/")).toEqual([
    { path: "/home/hermes/web-app", name: "web-app" },
    { path: "/home/hermes/backup-scripts", name: "backup-scripts" },
  ]);
  expect(foldersOf({ items: [{ text: "~/web-app/" }] }, "~/we")).toEqual([{ path: "~/web-app", name: "web-app" }]);
  expect(foldersOf(null, "/")).toEqual([]);
});

test("a refused folder says why in words", () => {
  expect(workdirFailure(new GatewayError("session busy", 4009, "session_busy"), "Noa")).toBe("Noa is working: change the folder once it is done.");
  expect(workdirFailure(new GatewayError("invalid_params", 4000, "invalid_params"))).toBe("This folder does not exist on the gateway's machine.");
  expect(workdirFailure(new GatewayError("revision moved", 4090, "revision_conflict"))).toBe("revision moved");
  expect(workdirFailure(new Error(""))).toBe("The folder did not change.");
});
