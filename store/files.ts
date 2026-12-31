// The files of the open conversation's folder on the gateway's machine, for the panel: the folder itself, its folders
// read as they open, a file's preview, and a file downloaded where the user picks.
import { writeFile } from "fs/promises";
import { signal } from "nsh";
import { FileDialog } from "nsh/desktop";
import { refusalText } from "../gateway/errors";
import { type FilePreview, type FolderEntry, nameOf } from "../gateway/files";
import { isDefaultFolder } from "../gateway/workdir";
import { agentScoped } from "./agent-scoped";
import { chatProfile, chatWorkdir } from "./chat";
import { gatewayApi } from "./connection";
import { agentKey, keyed, load, type Loaded } from "./keyed";

/** A folder on the gateway's machine, and its git branch when it is in a repository. */
export interface PanelFolder {
  cwd: string;
  branch: string | null;
}

const defaults = keyed<Loaded<PanelFolder>>();
const folders = keyed<Loaded<{ entries: FolderEntry[] }>>();
const previews = keyed<Loaded<{ preview: FilePreview }>>();
// Why the last read of a folder or file failed, by its key, for the line that says so.
const failures = signal<Record<string, string>>({});
const downloading = signal<Record<string, boolean>>({});
const downloadFailures = signal<Record<string, string>>({});

agentScoped([defaults, folders, previews], [folders, previews]);

const key = (path: string) => agentKey(chatProfile() ?? "", path);
const api = () => gatewayApi(chatProfile());

function failed(at: string, error: unknown) {
  failures.update((all) => ({ ...all, [at]: refusalText(error, "The gateway did not answer.") }));
}

function forget(at: string) {
  if (failures()[at] === undefined) return;
  failures.update(({ [at]: _gone, ...rest }) => rest);
}

/**
 * The folder the open conversation runs in, once known (tracked where it is read): the one the gateway reported, else
 * its agent's default, read by `readPanelFolder`.
 */
export function panelFolder(): Loaded<PanelFolder> | null {
  const workdir = chatWorkdir();
  if (workdir && !isDefaultFolder(workdir.cwd)) return { state: "ready", ...workdir };
  return defaults.get(chatProfile() ?? "");
}

/** Reads the open conversation's agent's default folder, when the conversation names none. */
export function readPanelFolder(again = false) {
  const workdir = chatWorkdir();
  if (workdir && !isDefaultFolder(workdir.cwd)) return;
  const rest = api();
  void load(defaults, chatProfile() ?? "", rest ? () => rest.defaultFolder() : null, again);
}

/** A folder's entries in the open conversation's agent's view, once read (tracked where it is read). */
export const folderOf = (path: string) => folders.get(key(path));

/** Why the folder or file at `path` could not be read, after its read failed (tracked where it is read). */
export const failureOf = (path: string) => failures()[key(path)] ?? null;

/** Reads the folder at `path`; `again` reads it over what shows. */
export async function readFolder(path: string, again = false) {
  const at = key(path);
  const rest = api();
  await load(folders, at, rest ? () => rest.folder(path).then((entries) => ({ entries })).catch((error: unknown) => {
    failed(at, error);
    throw error;
  }) : null, again);
  if (folders.get(at)?.state === "ready") forget(at);
}

/** A file's preview, once read (tracked where it is read). */
export const previewOf = (path: string) => previews.get(key(path));

/** Reads the file at `path` for its tab; `again` reads it over what shows. */
export async function readPreview(path: string, again = false) {
  const at = key(path);
  const rest = api();
  await load(previews, at, rest ? () => rest.preview(path).then((preview) => ({ preview })).catch((error: unknown) => {
    failed(at, error);
    throw error;
  }) : null, again);
  if (previews.get(at)?.state === "ready") forget(at);
}

/** Whether the file at `path` is being downloaded (tracked where it is read). */
export const isDownloading = (path: string) => !!downloading()[key(path)];

/** Why the last download of the file at `path` failed, until the next one (tracked where it is read). */
export const downloadFailure = (path: string) => downloadFailures()[key(path)] ?? null;

/** Asks where to save the file at `path`, then writes it there as it is on the gateway's machine. */
export async function downloadFile(path: string): Promise<void> {
  const at = key(path);
  const rest = api();
  if (!rest || downloading()[at]) return;
  const fail = (text: string) => downloadFailures.update((all) => ({ ...all, [at]: text }));
  downloadFailures.update(({ [at]: _gone, ...rest }) => rest);
  let target: string | null;
  try {
    target = await FileDialog.saveFile({ fileName: nameOf(path), buttonLabel: "Download" });
  } catch {
    return fail("The save dialog did not open.");
  }
  if (!target) return;
  downloading.update((all) => ({ ...all, [at]: true }));
  try {
    const bytes = await rest.download(path);
    try {
      await writeFile(target, bytes);
    } catch {
      fail(`${nameOf(path)} could not be saved there.`);
    }
  } catch (error) {
    fail(`${nameOf(path)} was not downloaded: ${refusalText(error, "the gateway did not send it.")}`);
  } finally {
    downloading.update(({ [at]: _gone, ...rest }) => rest);
  }
}
