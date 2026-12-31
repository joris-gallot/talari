// The open conversation's folder on the gateway's machine, as the panel shows it: its entries, a file's preview, and the
// `@file:` references that name them in a message. Pure functions.
import { record, records, text } from "./decode";
import { GatewayError } from "./errors";

/** An entry of a folder, as `GET /api/fs/list` names it; the gateway sorts folders first, then by name. */
export interface FolderEntry {
  name: string;
  /** Its absolute path on the gateway's machine: what identifies it. */
  path: string;
  folder: boolean;
}

/** What a file shows in its tab. */
export type FilePreview =
  | { kind: "text"; text: string; /** Past what the gateway previews (8 MB): only the start is shown. */ truncated: boolean; size: number | null }
  | { kind: "image"; url: string }
  | { kind: "binary"; size: number | null }
  | { kind: "large" };

// Why `fs/list` could not read a folder, by the code it answers with.
const listRefusals: Record<string, string> = {
  ENOENT: "This folder is not there anymore.",
  ENOTDIR: "This is not a folder.",
  EACCES: "The gateway may not read this folder.",
};

/** A folder's entries from `GET /api/fs/list`; a folder it could not read throws why. */
export function folderEntries(payload: unknown): FolderEntry[] {
  const answer = record(payload);
  const error = text(answer.error);
  if (error) throw new GatewayError(listRefusals[error] ?? "This folder could not be read.", 200, error);
  return records(answer.entries)
    .filter((entry) => text(entry.path) && text(entry.name))
    .map((entry) => ({ name: text(entry.name), path: text(entry.path), folder: entry.isDirectory === true }));
}

// The pictures a file's tab shows as one, by extension: what `read-data-url` sends as an image the panel can draw.
const pictureExtensions = new Set(["png", "jpg", "jpeg", "gif", "webp"]);

/** Whether the file at `path` shows as a picture. */
export const isPicture = (path: string) => pictureExtensions.has(extensionOf(path));

const extensionOf = (path: string) => {
  const name = nameOf(path);
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
};

/** The last part of a path. */
export const nameOf = (path: string) => path.split("/").filter(Boolean).pop() ?? path;

/** A text file's preview from `GET /api/fs/read-text`. */
export function textPreview(payload: unknown): FilePreview {
  const answer = record(payload);
  const size = typeof answer.byteSize === "number" ? answer.byteSize : null;
  if (answer.binary === true) return { kind: "binary", size };
  return { kind: "text", text: text(answer.text), truncated: answer.truncated === true, size };
}

/** `path` relative to the folder `root`, when it is inside it; else `path` itself. */
export function inFolder(path: string, root: string): string {
  const base = root.replace(/\/+$/, "");
  return path.startsWith(`${base}/`) ? path.slice(base.length + 1) : path;
}

// What Hermes quotes a reference's value for (`format_reference_value`), so its pattern reads it back whole.
const needsQuoting = /[\s()[\]{}<>"'`]/;

/** The reference to `path` a message carries (`@file:` or `@folder:`), relative to the conversation's folder `root`. */
export function referenceTo(path: string, root: string, folder: boolean): string {
  const value = inFolder(path, root);
  const quote = needsQuoting.test(value) ? ["`", '"', "'"].find((q) => !value.includes(q)) ?? "" : "";
  return `@${folder ? "folder" : "file"}:${quote}${value}${quote}`;
}
