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
