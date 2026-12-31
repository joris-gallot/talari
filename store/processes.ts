// The open conversation's background processes, for the panel's Processes: read every 2 s while it shows, a process's
// output opened, and a process stopped.
import { effect, signal, untracked } from "nsh";
import { refusalText } from "../gateway/errors";
import { type BackgroundProcess, backgroundProcesses, stopRefusal } from "../gateway/processes";
import { chatLiveId, chatProfile } from "./chat";
import { gateway, onGatewayForgotten } from "./connection";
import { keyed, load, type Loaded } from "./keyed";

const lists = keyed<Loaded<{ processes: BackgroundProcess[] }>>();
// Why the last read of a conversation's list failed, by its live id.
const failures = signal<Record<string, string>>({});
// The processes whose output shows, by id.
const opened = signal<ReadonlySet<string>>(new Set());
const stopping = signal<ReadonlySet<string>>(new Set());
// Why the last stop of a process did not go, by its id, until the next one.
const stopFailures = signal<Record<string, string>>({});

const client = () => gateway()?.forProfile(chatProfile());

/** The open conversation's background processes, once read (tracked where it is read); `null` before it runs live. */
export function conversationProcesses(): Loaded<{ processes: BackgroundProcess[] }> | null {
  const id = chatLiveId();
  return id ? lists.get(id) : null;
}

/** Why the open conversation's processes could not be read (tracked where it is read). */
export const processesFailure = (): string | null => failures()[chatLiveId() ?? ""] ?? null;

/** Reads the open conversation's processes again; what shows stays while they are read. */
export async function readProcesses() {
  const id = chatLiveId();
  const rpc = client();
  if (!id) return;
  await load(
    lists,
    id,
    rpc
      ? () =>
          rpc.request("process.list", { session_id: id }).then(
            (result) => ({ processes: backgroundProcesses(result) }),
            (error: unknown) => {
              failures.update((all) => ({ ...all, [id]: refusalText(error, "The gateway did not answer.") }));
              throw error;
            },
          )
      : null,
    true,
  );
  if (lists.get(id)?.state === "ready" && failures()[id] !== undefined) failures.update(({ [id]: _gone, ...rest }) => rest);
}

const beatMs = 2_000;

/** Reads the open conversation's processes now and every 2 s, for as long as the caller's scope lives. */
export function watchProcesses(): void {
  effect(() => {
    if (!chatLiveId()) return;
    untracked(() => void readProcesses());
    const timer = setInterval(() => void readProcesses(), beatMs);
    return () => clearInterval(timer);
  });
}

/** Whether a process's output shows (tracked where it is read). */
export const isProcessOpen = (id: string) => opened().has(id);

export function toggleProcess(id: string) {
  opened.update((all) => {
    const next = new Set(all);
    if (!next.delete(id)) next.add(id);
    return next;
  });
}

/** Whether a stop of the process is on its way (tracked where it is read). */
export const isStopping = (id: string) => stopping().has(id);

/** Why the last stop of the process did not go (tracked where it is read). */
export const stopFailure = (id: string): string | null => stopFailures()[id] ?? null;

/** Stops one of the open conversation's background processes, then reads the list again. */
export async function stopProcess(processId: string) {
  const id = chatLiveId();
  const rpc = client();
  if (!id || !rpc || stopping().has(processId)) return;
  stopping.update((all) => new Set(all).add(processId));
  stopFailures.update(({ [processId]: _gone, ...rest }) => rest);
  try {
    const refusal = stopRefusal(await rpc.request("process.kill", { session_id: id, process_id: processId }));
    if (refusal) stopFailures.update((all) => ({ ...all, [processId]: refusal }));
  } catch (error) {
    stopFailures.update((all) => ({ ...all, [processId]: refusalText(error, "The process could not be stopped.") }));
  } finally {
    stopping.update((all) => {
      const next = new Set(all);
      next.delete(processId);
      return next;
    });
  }
  await readProcesses();
}

onGatewayForgotten(() => {
  lists.clear();
  failures.set({});
  opened.set(new Set());
  stopFailures.set({});
});
