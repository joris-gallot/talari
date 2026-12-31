import { expect, test } from "nsh/test";
import { folderEntries, inFolder, isPicture, nameOf, referenceTo, textPreview } from "./files";

test("a folder's entries keep their name, path and kind; one the gateway could not read says why", () => {
  expect(folderEntries({ entries: [{ name: "src", path: "/w/src", isDirectory: true }, { name: "a.md", path: "/w/a.md", isDirectory: false }, { name: "", path: "/w/x" }] })).toEqual([
    { name: "src", path: "/w/src", folder: true },
    { name: "a.md", path: "/w/a.md", folder: false },
  ]);
  expect(() => folderEntries({ entries: [], error: "EACCES" })).toThrow("The gateway may not read this folder.");
  expect(() => folderEntries({ entries: [], error: "ELOOP" })).toThrow("This folder could not be read.");
});

test("a file's text is its preview; a binary one is only its size", () => {
  expect(textPreview({ binary: false, byteSize: 5, text: "hello", truncated: false })).toEqual({ kind: "text", text: "hello", truncated: false, size: 5 });
  expect(textPreview({ binary: true, byteSize: 9, text: "\u0000" })).toEqual({ kind: "binary", size: 9 });
  expect([isPicture("/w/a.PNG"), isPicture("/w/a.svg"), isPicture("/w/png")]).toEqual([true, false, false]);
  expect(nameOf("/w/src/")).toBe("src");
});

test("a reference names a path from the conversation's folder, quoted as Hermes reads one with spaces back", () => {
  expect(inFolder("/w/src/a.ts", "/w/")).toBe("src/a.ts");
  expect(inFolder("/elsewhere/a.ts", "/w")).toBe("/elsewhere/a.ts");
  expect(referenceTo("/w/src/a.ts", "/w", false)).toBe("@file:src/a.ts");
  expect(referenceTo("/w/my notes", "/w", true)).toBe("@folder:`my notes`");
  expect(referenceTo("/w/it`s here.md", "/w", false)).toBe('@file:"it`s here.md"');
});
