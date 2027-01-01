import { expect, test } from "nsh/test";
import { checkpointsChange, checkpointsOn, fileHistory, fileRestored, patchFiles, sessionChanges, versionReason } from "./checkpoints";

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

test("a version's comparison reads as a diff, the file itself, its text without a comparison, a picture, or why none shows", () => {
  const with_ = (preview: unknown) => {
    const history = fileHistory({ enabled: true, current_hash: "h", versions: [], preview });
    return history.state === "read" ? history.preview : null;
  };
  expect(with_({ text: "a\n", diff: "--- a/x\n+++ b/x\n@@ -1 +1 @@\n-b\n+a\n" })).toMatchObject({ kind: "diff" });
  expect(with_({ text: "a\n", diff: "" })).toEqual({ kind: "same" });
  expect(with_({ text: "a\n", unavailable: "The current file is too large to compare." })).toEqual({ kind: "text", text: "a\n", why: "The current file is too large to compare." });
  expect(with_({ image: "data:image/png;base64,AAAA" })).toEqual({ kind: "image", url: "data:image/png;base64,AAAA" });
  expect(with_({ image: "data:image/svg+xml;base64,AAAA" })).toEqual({ kind: "none", why: "This version has no preview." });
  expect(with_({ unavailable: "This file type has no preview." })).toEqual({ kind: "none", why: "This file type has no preview." });
  expect(with_(undefined)).toBeNull();
  expect(fileHistory({ enabled: false, versions: [], current_hash: "" })).toEqual({ state: "off" });
  // A version without a hash or a time is left out; the one equal to the file is named.
  expect(fileHistory({ enabled: true, current_hash: "h", matches: "v1", versions: [{ hash: "v1", timestamp: 2, reason: "auto" }, { hash: "", timestamp: 1 }, { hash: "v0" }] })).toEqual({
    state: "read",
    versions: [{ hash: "v1", at: 2000, reason: "" }],
    currentHash: "h",
    current: "v1",
    preview: null,
  });
});

test("Hermes' checkpoint reasons read in words, a restore's answer as done or why not", () => {
  expect(versionReason("before write_file")).toBe("Before an edit");
  expect(versionReason("before terminal: rm -rf build")).toBe("Before the command rm -rf build");
  expect(versionReason("pre-rollback snapshot (restoring a.md to 1234abcd)")).toBe("Before a restore");
  expect(versionReason("auto")).toBe("");
  expect(versionReason("nightly")).toBe("nightly");
  expect(fileRestored({ ok: true })).toEqual({ ok: true });
  expect(fileRestored({ ok: false })).toEqual({ ok: false, reason: "Hermes did not restore the file." });
});
