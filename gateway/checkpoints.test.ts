import { expect, test } from "nsh/test";
import { checkpointsChange, checkpointsOn, patchFiles, sessionChanges } from "./checkpoints";

test("an agent keeps checkpoints when its config says so, in either form", () => {
  expect(checkpointsOn({ checkpoints: { enabled: true, max_snapshots: 20 } })).toBe(true);
  expect(checkpointsOn({ checkpoints: { enabled: false } })).toBe(false);
  expect(checkpointsOn({ checkpoints: true })).toBe(true);
  expect(checkpointsOn({})).toBe(false);
  expect(checkpointsOn(null)).toBe(false);
  expect(checkpointsChange(true)).toEqual({ config: { checkpoints: { enabled: true } } });
});

const diff = [
  "diff --git a/src/app.py b/src/app.py",
  "index 1111111..2222222 100644",
  "--- a/src/app.py",
  "+++ b/src/app.py",
  "@@ -1,2 +1,3 @@",
  "-print('old')",
  "+print('new')",
  "+print('more')",
  " # --- not a header",
  "diff --git a/notes.md b/notes.md",
  "new file mode 100644",
  "index 0000000..3333333",
  "--- /dev/null",
  "+++ b/notes.md",
  "@@ -0,0 +1 @@",
  "+++ a line that starts with two pluses",
  "diff --git a/old.txt b/old.txt",
  "deleted file mode 100644",
  "index 4444444..0000000",
  "--- a/old.txt",
  "+++ /dev/null",
  "@@ -1 +0,0 @@",
  "-gone",
  "diff --git a/a.md b/b.md",
  "similarity index 90%",
  "rename from a.md",
  "rename to b.md",
  "diff --git a/my photo.png b/my photo.png",
  "new file mode 100644",
  "index 0000000..5555555",
  "Binary files /dev/null and b/my photo.png differ",
  'diff --git "a/na\\303\\257ve.txt" "b/na\\303\\257ve.txt"',
  "index 6666666..7777777 100644",
  '--- "a/na\\303\\257ve.txt"',
  '+++ "b/na\\303\\257ve.txt"',
  "@@ -1 +1 @@",
  "-a",
  "+b",
  "diff --git a/with space.md b/with space.md",
  "index 8888888..9999999 100644",
  "--- a/with space.md\t",
  "+++ b/with space.md\t",
  "@@ -1 +1 @@",
  "-x",
  "+y",
].join("\n");

test("a diff of many files reads as each file: its path, kind, lines added and removed, and its own diff", () => {
  const files = patchFiles(diff);
  expect(files.map(({ path, kind, added, removed }) => ({ path, kind, added, removed }))).toEqual([
    { path: "src/app.py", kind: "modified", added: 2, removed: 1 },
    { path: "notes.md", kind: "added", added: 1, removed: 0 },
    { path: "old.txt", kind: "deleted", added: 0, removed: 1 },
    { path: "b.md", kind: "renamed", added: 0, removed: 0 },
    { path: "my photo.png", kind: "added", added: 0, removed: 0 },
    { path: "naïve.txt", kind: "modified", added: 1, removed: 1 },
    { path: "with space.md", kind: "modified", added: 1, removed: 1 },
  ]);
  expect(files[2]!.patch).toBe(["diff --git a/old.txt b/old.txt", "deleted file mode 100644", "index 4444444..0000000", "--- a/old.txt", "+++ /dev/null", "@@ -1 +0,0 @@", "-gone"].join("\n"));
  expect(patchFiles("")).toEqual([]);
});

test("the session diff says checkpoints are off, a refusal, or the files changed and whether it came whole", () => {
  expect(sessionChanges({ enabled: false })).toEqual({ state: "off" });
  expect(sessionChanges(null)).toEqual({ state: "off" });
  expect(sessionChanges({ enabled: true, success: false, error: "Checkpoints are not available in a container." })).toEqual({
    state: "refused",
    reason: "Checkpoints are not available in a container.",
  });
  expect(sessionChanges({ enabled: true, success: false })).toEqual({ state: "refused", reason: "Hermes could not compare the files." });
  expect(sessionChanges({ enabled: true, success: true, stat: "", diff: "", diff_lines: 0, empty: true })).toEqual({ state: "read", files: [], cut: false });
  const whole = sessionChanges({ enabled: true, success: true, diff, diff_lines: diff.split("\n").length });
  expect(whole.state === "read" && whole.files.length === 7 && !whole.cut).toBe(true);
  const cut = sessionChanges({ enabled: true, success: true, diff, diff_lines: 900 });
  expect(cut.state === "read" && cut.cut).toBe(true);
});
