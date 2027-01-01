// Hermes' checkpoints: whether an agent keeps them (its config's `checkpoints.enabled`), and what a conversation's
// agent changed since the oldest checkpoint of its folder (`rollback.session_diff`), cut into a diff per file. Pure
// functions.
import type { ChangedFile } from "./changes";
import { finite, record, text } from "./decode";

/** Whether an agent's config keeps checkpoints: `checkpoints.enabled`, or the older `checkpoints: true`. */
export function checkpointsOn(config: unknown): boolean {
  const section = record(config).checkpoints;
  return typeof section === "boolean" ? section : record(section).enabled === true;
}

/** The body of the `PUT /api/config` that turns an agent's checkpoints on or off. */
export const checkpointsChange = (on: boolean) => ({ config: { checkpoints: { enabled: on } } });

/** A file the conversation's agent changed, with its diff. */
export interface CheckpointChange extends ChangedFile {
  /** Its path from the conversation's folder. */
  path: string;
  patch: string;
}

/**
 * What `rollback.session_diff` answers: checkpoints `off` for the conversation, a `refusal` (a folder Hermes cannot
 * checkpoint), or the files changed; `cut` when the diff was too long to come whole.
 */
export type SessionChanges =
  | { state: "off" }
  | { state: "refused"; reason: string }
  | { state: "read"; files: CheckpointChange[]; cut: boolean };

export function sessionChanges(payload: unknown): SessionChanges {
  const result = record(payload);
  if (result.enabled !== true) return { state: "off" };
  if (result.success !== true) return { state: "refused", reason: text(result.error).trim() || "Hermes could not compare the files." };
  const diff = text(result.diff);
  const lines = diff ? diff.split("\n").length : 0;
  return { state: "read", files: patchFiles(diff), cut: (finite(result.diff_lines) ?? 0) > lines };
}

// A path as git writes it in a diff: C-quoted when it holds unusual bytes, its octal escapes UTF-8.
function unquoted(path: string): string {
  if (!path.startsWith('"') || !path.endsWith('"') || path.length < 2) return path;
  const bytes: number[] = [];
  const named: Record<string, number> = { n: 10, t: 9, r: 13, b: 8, f: 12, v: 11, a: 7, '"': 34, "\\": 92 };
  const body = path.slice(1, -1);
  for (let at = 0; at < body.length; at++) {
    const char = body[at]!;
    if (char !== "\\") {
      bytes.push(...new TextEncoder().encode(char));
      continue;
    }
    const octal = /^[0-7]{3}/.exec(body.slice(at + 1));
    if (octal) {
      bytes.push(parseInt(octal[0], 8));
      at += 3;
    } else {
      const next = body[at + 1] ?? "";
      bytes.push(named[next] ?? next.charCodeAt(0));
      at += 1;
    }
  }
  return new TextDecoder().decode(new Uint8Array(bytes));
}

// The path a `--- a/x`, `+++ b/x` or `rename to x` line names; git ends a name holding a space with a tab.
const named = (line: string, prefix: string) => unquoted(line.slice(prefix.length).replace(/\t$/, ""));
const sided = (path: string) => path.replace(/^[ab]\//, "");

// The path of `diff --git a/x b/x` when no other line names it (a binary file, a mode change).
function headerPath(header: string): string {
  const rest = header.slice("diff --git ".length);
  const quoted = /^("(?:[^"\\]|\\.)*") ("(?:[^"\\]|\\.)*")$/.exec(rest);
  if (quoted) return sided(unquoted(quoted[2]!));
  const half = (rest.length - 5) / 2;
  if (Number.isInteger(half) && rest.slice(2, 2 + half) === rest.slice(5 + half)) return rest.slice(2, 2 + half);
  return rest.slice(rest.indexOf(" b/") + 3);
}

/** A multi-file git diff as its files, in its order: each one's path, kind, lines added and removed, and diff. */
export function patchFiles(diff: string): CheckpointChange[] {
  return diff
    .split(/^(?=diff --git )/m)
    .filter((part) => part.startsWith("diff --git "))
    .map((part): CheckpointChange => {
      const lines = part.replace(/\n$/, "").split("\n");
      const hunk = lines.findIndex((line) => line.startsWith("@@"));
      const head = hunk < 0 ? lines : lines.slice(0, hunk);
      const find = (prefix: string) => head.find((line) => line.startsWith(prefix));
      const renamed = find("rename to ");
      const after = find("+++ ");
      const before = find("--- ");
      const path = renamed
        ? named(renamed, "rename to ")
        : after && !after.startsWith("+++ /dev/null")
          ? sided(named(after, "+++ "))
          : before && !before.startsWith("--- /dev/null")
            ? sided(named(before, "--- "))
            : headerPath(lines[0]!);
      const body = hunk < 0 ? [] : lines.slice(hunk);
      return {
        path,
        kind: find("new file mode") ? "added" : find("deleted file mode") ? "deleted" : renamed ? "renamed" : "modified",
        added: body.filter((line) => line.startsWith("+")).length,
        removed: body.filter((line) => line.startsWith("-")).length,
        patch: lines.join("\n"),
      };
    });
}

/** A content of a file its checkpoints keep: named by the first checkpoint holding it, when (ms) and why it was taken. */
export interface FileVersion {
  hash: string;
  at: number;
  /** Hermes' reason for the checkpoint, in words (`""` for none said). */
  reason: string;
}

/**
 * A version compared with the file on disk: `diff`, what restoring it changes (from the file to the version); `same`,
 * the file already is it; `text`, the version without a comparison (`why`); `image`, a picture; `none`, no preview.
 */
export type VersionPreview =
  | { kind: "diff"; patch: string }
  | { kind: "same" }
  | { kind: "text"; text: string; why: string }
  | { kind: "image"; url: string }
  | { kind: "none"; why: string };

/**
 * What `rollback.file_history` answers: checkpoints `off` for the conversation, or the file's versions, newest first,
 * the digest of the file on disk (what a restore sends back), the version equal to it, and the one asked for compared.
 */
export type FileHistory =
  | { state: "off" }
  | { state: "read"; versions: FileVersion[]; currentHash: string; current: string | null; preview: VersionPreview | null };

// Hermes' checkpoint reasons are fixed English markers (`agent/checkpoints`), shown as Hermes Desktop words them.
export function versionReason(reason: string): string {
  const command = /^before terminal: ([\s\S]+)/.exec(reason);
  if (command) return `Before the command ${command[1]!.trim()}`;
  if (/^before \w+$/.test(reason)) return "Before an edit";
  if (reason.startsWith("pre-rollback snapshot")) return "Before a restore";
  return reason === "auto" ? "" : reason;
}

function previewOf(payload: unknown): VersionPreview | null {
  if (payload === null || payload === undefined) return null;
  const preview = record(payload);
  const why = text(preview.unavailable).trim();
  const image = text(preview.image);
  if (/^data:image\/(png|jpeg|gif|webp);base64,/.test(image)) return { kind: "image", url: image };
  if (typeof preview.text !== "string") return { kind: "none", why: why || "This version has no preview." };
  if (typeof preview.diff === "string" && !why) return preview.diff.trim() ? { kind: "diff", patch: preview.diff } : { kind: "same" };
  return { kind: "text", text: preview.text, why: why || "It cannot be compared with the current file." };
}

export function fileHistory(payload: unknown): FileHistory {
  const result = record(payload);
  if (result.enabled !== true) return { state: "off" };
  const versions = (Array.isArray(result.versions) ? result.versions : []).flatMap((raw): FileVersion[] => {
    const version = record(raw);
    const hash = text(version.hash);
    const at = finite(version.timestamp);
    return hash && at !== null ? [{ hash, at: at * 1000, reason: versionReason(text(version.reason)) }] : [];
  });
  return { state: "read", versions, currentHash: text(result.current_hash), current: text(result.matches) || null, preview: previewOf(result.preview) };
}

/** What `rollback.file_restore` answers: done, or why the file was left as it was. */
export function fileRestored(payload: unknown): { ok: true } | { ok: false; reason: string } {
  const result = record(payload);
  return result.ok === true ? { ok: true } : { ok: false, reason: text(result.error).trim() || "Hermes did not restore the file." };
}
