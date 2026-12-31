import { expect, test } from "nsh/test";
import { changedFiles, changedPath, changeTotals, isBinaryDiff } from "./changes";

test("the files changed read each git status as a kind, with their lines added and removed", () => {
  const files = changedFiles({
    files: [
      { path: "a.md", added: 2, removed: 0, status: "?" },
      { path: "b.py", added: 1, removed: 1, status: "M", staged: true },
      { path: "c.txt", added: 0, removed: 3, status: "D" },
      { path: "d.ts", status: "R" },
      { path: "e.ts", status: "U" },
      { path: "f.ts", status: "A" },
      { path: "g.sh", status: "T" },
      { path: "", status: "M" },
    ],
    base: null,
  });
  expect(files.map((file) => file.kind)).toEqual(["untracked", "modified", "deleted", "renamed", "conflicted", "added", "modified"]);
  expect(files[3]).toEqual({ path: "d.ts", kind: "renamed", added: 0, removed: 0 });
  expect(changeTotals(files)).toEqual({ added: 3, removed: 4 });
  expect(changedFiles(null)).toEqual([]);
});

test("a changed file's path is its repository's root joined to it; a binary diff has no lines", () => {
  expect(changedPath("/w/repo/", "src/a.ts")).toBe("/w/repo/src/a.ts");
  expect(isBinaryDiff("diff --git a/x.png b/x.png\nindex 1..2 100644\nBinary files a/x.png and b/x.png differ\n")).toBe(true);
  expect(isBinaryDiff("diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -1 +1 @@\n-Binary files a and b differ\n+x\n")).toBe(false);
});
