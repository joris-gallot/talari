// What changed in the open conversation's git repository since its last commit, for the panel's Changes: the
// repository holding its folder, the files changed, and each one's diff.
import { signal } from "nsh";
import { type ChangedFile, changedPath } from "../gateway/changes";
import { refusalText } from "../gateway/errors";
import { agentScoped } from "./agent-scoped";
import { chatProfile } from "./chat";
import { gatewayApi } from "./connection";
import { panelFolder } from "./files";
import { agentKey, type Keyed, keyed, load, type Loaded } from "./keyed";

const repositories = keyed<Loaded<{ root: string | null }>>();
const changes = keyed<Loaded<{ files: ChangedFile[] }>>();
const diffs = keyed<Loaded<{ patch: string }>>();
// Why the last read failed, by its key, for the line that says so.
const failures = signal<Record<string, string>>({});

agentScoped([repositories, changes, diffs], [repositories, changes, diffs]);

const key = (thing: string) => agentKey(chatProfile() ?? "", thing);
const api = () => gatewayApi(chatProfile());

// Reads `at` into `store`, keeping why it failed beside it.
async function read<T extends object>(store: Keyed<Loaded<T>>, at: string, fetch: (() => Promise<T>) | null, again: boolean) {
  await load(
    store,
    at,
    fetch &&
      (() =>
        fetch().catch((error: unknown) => {
          failures.update((all) => ({ ...all, [at]: refusalText(error, "The gateway did not answer.") }));
          throw error;
        })),
    again,
  );
  if (store.get(at)?.state === "ready" && failures()[at] !== undefined) failures.update(({ [at]: _gone, ...rest }) => rest);
}

const folder = () => {
  const read = panelFolder();
  return read?.state === "ready" ? read.cwd : null;
};

/** The repository holding the open conversation's folder, once known (tracked where it is read): its root, or none. */
export function panelRepository(): Loaded<{ root: string | null }> | null {
  const cwd = folder();
  return cwd ? repositories.get(key(cwd)) : null;
}

/** Looks for the repository holding the open conversation's folder, once that folder is known. */
export function readPanelRepository(again = false) {
  const cwd = folder();
  const rest = api();
  if (cwd) void read(repositories, key(cwd), rest ? () => rest.repositoryOf(cwd).then((root) => ({ root })) : null, again);
}

/** The files changed in the repository at `root`, once read (tracked where it is read). */
export const changesOf = (root: string) => changes.get(key(root));

/** Reads the files changed in the repository at `root`; `again` reads them over what shows. */
export function readChanges(root: string, again = false) {
  const rest = api();
  return read(changes, key(root), rest ? () => rest.changes(root).then((files) => ({ files })) : null, again);
}

/** The diff of the file at `path` in the repository at `root`, once read (tracked where it is read). */
export const diffOf = (root: string, path: string) => diffs.get(key(changedPath(root, path)));

/** Reads the diff of the file at `path` in the repository at `root`; `again` reads it over what shows. */
export function readDiff(root: string, path: string, again = false) {
  const rest = api();
  return read(diffs, key(changedPath(root, path)), rest ? () => rest.fileDiff(root, changedPath(root, path)).then((patch) => ({ patch })) : null, again);
}

/**
 * Why the last read failed (tracked where it is read): of the repository at `root`, of a file's diff in it (`path`), or
 * of the search for the repository holding the folder `root`.
 */
export const changesFailure = (root: string, path?: string) => failures()[key(path ? changedPath(root, path) : root)] ?? null;
