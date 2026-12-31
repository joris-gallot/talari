// What changed in the open conversation's git repository since its last commit, as the panel's Changes shows it: the
// files from `GET /api/git/review/list` (scope `uncommitted`), and a file's diff against HEAD. Pure functions.
import { finite, record, records, text } from "./decode";

export type ChangeKind = "modified" | "added" | "deleted" | "renamed" | "untracked" | "conflicted";

/** A file changed since the last commit. */
export interface ChangedFile {
  /** Its path in the repository, from its root: what identifies it. */
  path: string;
  kind: ChangeKind;
  added: number;
  removed: number;
}

// The letter git's porcelain status gives a file (`_status_letter`), as the kind the panel shows; a type change reads
// as modified.
const kinds: Record<string, ChangeKind> = {
  M: "modified",
  T: "modified",
  A: "added",
  C: "added",
  D: "deleted",
  R: "renamed",
  "?": "untracked",
  U: "conflicted",
};

/** The files `GET /api/git/review/list` lists, sorted by path as Hermes sends them. */
export function changedFiles(payload: unknown): ChangedFile[] {
  return records(record(payload).files)
    .filter((file) => text(file.path))
    .map((file) => ({
      path: text(file.path),
      kind: kinds[text(file.status).toUpperCase()] ?? "modified",
      added: Math.max(0, finite(file.added) ?? 0),
      removed: Math.max(0, finite(file.removed) ?? 0),
    }));
}

/** The lines added and removed across `files`. */
export const changeTotals = (files: readonly ChangedFile[]) =>
  files.reduce((sum, file) => ({ added: sum.added + file.added, removed: sum.removed + file.removed }), { added: 0, removed: 0 });

/** The absolute path of a changed file, from its repository's root. */
export const changedPath = (root: string, path: string) => `${root.replace(/\/+$/, "")}/${path}`;

/** Whether a file's diff shows no lines: binary, as git says it of one. */
export const isBinaryDiff = (patch: string) => /^Binary files .* differ$/m.test(patch) && !/^@@ /m.test(patch);
