// A conversation's working folder on the gateway's machine: how it is named, typed, completed and refused.
import { messageOf, refusalOf } from "./errors";

/** A folder and its git branch, as `session.info` and `config.get` (`project`) answer them. */
export interface Workdir {
  cwd: string;
  branch: string | null;
}

/** A folder `complete.path` offers: its whole path, and its name. */
export interface FolderChoice {
  path: string;
  name: string;
}

/** What `complete.path` answers: `meta` is `dir` for a folder, `display` its name (a folder's ends in `/`). */
export interface PathCompletions {
  items?: { text: string; display?: string; meta?: string }[];
}

/**
 * Whether `cwd` is the agent's own default, which the gateway gives as `.` for a new conversation on a terminal
 * elsewhere (its `terminal.cwd` unresolved): the real folder is known once the conversation starts.
 */
export const isDefaultFolder = (cwd: string) => ["", ".", "./"].includes(cwd.trim());

/** The folder's own name, its path's last part (`/` and `~` stay themselves). */
export function folderName(cwd: string): string {
  if (isDefaultFolder(cwd)) return "Default folder";
  const trimmed = cwd.replace(/\/+$/, "");
  return trimmed.split("/").pop() || cwd;
}

/** The folder as its whole path reads (a tooltip, an accessibility label). */
export const folderPath = (cwd: string) => (isDefaultFolder(cwd) ? "The agent's default folder" : cwd);

/**
 * `input` as a path the gateway takes: relative to `base` unless it starts at `/` or `~` (or `base` is the agent's
 * default, which the gateway resolves it against), without a trailing `/`; `null` when empty.
 */
export function resolveFolder(input: string, base: string | null): string | null {
  const typed = input.trim();
  if (!typed) return null;
  const relative = !typed.startsWith("/") && !typed.startsWith("~") && base && !isDefaultFolder(base);
  const whole = relative ? `${base.replace(/\/+$/, "")}/${typed}` : typed;
  return whole === "/" ? whole : whole.replace(/\/+$/, "") || "/";
}

/** The folder `path` sits in; `null` at the top (`/`, `~`). */
export function parentFolder(path: string): string | null {
  const trimmed = path === "/" ? path : path.replace(/\/+$/, "");
  if (trimmed === "/" || trimmed === "~" || !trimmed.includes("/")) return null;
  const parent = trimmed.slice(0, trimmed.lastIndexOf("/"));
  return parent || "/";
}

/** What `complete.path` is asked for the query `input`: the path it resolves to, its trailing `/` kept (a folder's insides). */
export function completionWord(input: string, base: string | null): string {
  const typed = input.trim();
  if (!typed) return base ? (isDefaultFolder(base) ? "./" : `${base.replace(/\/+$/, "")}/`) : "~/";
  const resolved = resolveFolder(typed, base) ?? typed;
  return typed.endsWith("/") && resolved !== "/" ? `${resolved}/` : resolved;
}

/**
 * The folders `complete.path` offered for `word`, as whole paths: the gateway writes each relative to its own root,
 * so the path is rebuilt from the word's folder and the entry's name. Files are left out.
 */
export function foldersOf(result: PathCompletions | null | undefined, word: string): FolderChoice[] {
  const parent = word.slice(0, word.lastIndexOf("/") + 1);
  return (result?.items ?? [])
    .filter((item) => item.meta === "dir" || (item.display ?? item.text).endsWith("/"))
    .map((item) => {
      const name = (item.display ?? item.text).replace(/\/+$/, "").split("/").pop() ?? "";
      return { path: `${parent}${name}`, name };
    })
    .filter((folder) => folder.name !== "");
}

/** Why the folder did not change, in words for the user; `agent` names whom the conversation talks to. */
export function workdirFailure(error: unknown, agent = "Hermes"): string {
  const reason = refusalOf(error);
  if (reason === "session_busy") return `${agent} is working: change the folder once it is done.`;
  if (reason === "invalid_params") return "This folder does not exist on the gateway's machine.";
  return messageOf(error, "The folder did not change.");
}
