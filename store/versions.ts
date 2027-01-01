// A file's versions that the open conversation's checkpoints keep, for the panel's version history: read, each one
// compared with the file on disk, and one put back. Read through the conversation's live session, as Hermes answers
// for its folder and its checkpoint policy.
import { signal } from "nsh";
import { fileHistory, type FileHistory, fileRestored } from "../gateway/checkpoints";
import { refusalText } from "../gateway/errors";
import { agentScoped } from "./agent-scoped";
import { chatLiveId, chatProfile, chatRequests } from "./chat";
import { readConversationChanges } from "./checkpoints";
import { agentOf } from "./connection";
import { readPreview } from "./files";
import { agentKey, failureOf, keyed, load, type Loaded } from "./keyed";

/** How the last restore of a file went, as its history says it. */
export interface RestoreNotice {
  kind: "restored" | "conflict" | "failed";
  text: string;
}

const histories = keyed<Loaded<{ history: FileHistory }>>();
// A version compared with the file as it was then: its `currentHash` is what a restore of it sends.
const comparisons = keyed<Loaded<{ history: FileHistory }>>();
const restoring = signal<Record<string, boolean>>({});
const notices = signal<Record<string, RestoreNotice>>({});

agentScoped([histories, comparisons], [histories, comparisons]);

const keyOf = (path: string, hash?: string) => {
  const live = chatLiveId();
  return live ? agentKey(agentOf(chatProfile()), [live, path, ...(hash ? [hash] : [])].join("\n")) : null;
};

/** A file's versions, once read (tracked where it is read); `null` before the conversation runs live. */
export function fileVersions(path: string): Loaded<{ history: FileHistory }> | null {
  const key = keyOf(path);
  return key ? histories.get(key) : null;
}

export const fileVersionsFailure = (path: string): string | null => failureOf(fileVersions(path));

export async function readFileVersions(path: string, again = false) {
  const key = keyOf(path);
  const live = chatLiveId();
  const rpc = chatRequests();
  if (!key || !live) return;
  await load(histories, key, rpc ? () => rpc.request("rollback.file_history", { session_id: live, path }).then((raw) => ({ history: fileHistory(raw) })) : null, again);
}

/** A version compared with the file on disk, once read (tracked where it is read). */
export function versionComparison(path: string, hash: string): Loaded<{ history: FileHistory }> | null {
  const key = keyOf(path, hash);
  return key ? comparisons.get(key) : null;
}

export const versionComparisonFailure = (path: string, hash: string): string | null => failureOf(versionComparison(path, hash));

export async function compareVersion(path: string, hash: string, again = false) {
  const key = keyOf(path, hash);
  const live = chatLiveId();
  const rpc = chatRequests();
  if (!key || !live) return;
  const read = () => rpc!.request("rollback.file_history", { session_id: live, path, hash }).then((raw) => ({ history: fileHistory(raw) }));
  await load(comparisons, key, rpc ? read : null, again);
}

/** The file's versions and their comparisons read again: after a turn, or a restore, which can rename every version. */
export async function rereadFileVersions(path: string) {
  const key = keyOf(path);
  if (key) comparisons.drop((each) => each.startsWith(`${key}\n`));
  await readFileVersions(path, true);
}

// Restores and their notices are the conversation's: the same file in another shows neither.
export const isRestoring = (path: string) => !!restoring()[keyOf(path) ?? ""];

/** How the last restore of a file went (tracked where it is read); cleared as another starts. */
export const restoreNotice = (path: string): RestoreNotice | null => notices()[keyOf(path) ?? ""] ?? null;

/**
 * Puts back the version `hash` of the file, as compared when the file's digest was `currentHash`; `when` names the
 * version in the notice. Hermes keeps the file as it was first, so the restore shows as a version to bring back.
 */
export async function restoreVersion(path: string, hash: string, currentHash: string, when: string) {
  const live = chatLiveId();
  const rpc = chatRequests();
  const key = keyOf(path);
  if (!live || !rpc || !key || restoring()[key]) return;
  notices.update(({ [key]: _gone, ...rest }) => rest);
  restoring.update((all) => ({ ...all, [key]: true }));
  const outcome = await rpc
    .request("rollback.file_restore", { session_id: live, path, hash, current_hash: currentHash })
    .then(fileRestored, (error: unknown) => ({ ok: false as const, reason: refusalText(error, "The gateway did not answer.") }));
  await rereadFileVersions(path);
  const now = fileVersions(path);
  const fresh = now?.state === "ready" && now.history.state === "read" ? now.history.currentHash : null;
  const notice: RestoreNotice = outcome.ok
    ? { kind: "restored", text: `Restored the version from ${when}. The file as it was is kept as a version.` }
    : fresh && fresh !== currentHash
      ? { kind: "conflict", text: "The file changed since this comparison: compare it again before restoring." }
      : { kind: "failed", text: `The file was not restored: ${outcome.reason}` };
  restoring.update(({ [key]: _done, ...rest }) => rest);
  notices.update((all) => ({ ...all, [key]: notice }));
  if (outcome.ok) {
    void readPreview(path, true);
    void readConversationChanges(true);
  }
}
