// Values kept by key in one signal (an agent's tools, a profile's models, a stored image...), and the reads that fill them.
import { batch, type Signal, signal, untracked } from "nsh";
import { type Agent, gatewayOf } from "../gateway/agent";
import { refusalText } from "../gateway/errors";

/** A store's values by key, tracked where they are read, with a fence for the reads that fill them. */
export interface Keyed<T> {
  /** The value of `key`, `null` before one was put (tracked where it is read). */
  get(key: string): T | null;
  /** Every value, by key (tracked where it is read). */
  all(): Readonly<Record<string, T>>;
  put(key: string, value: T): void;
  /** Puts `value`, or removes the key's value when it is `null`. */
  set(key: string, value: T | null): void;
  /** Changes the value of `key`, when there is one. */
  update(key: string, change: (value: T) => T): void;
  /** Keeps only the values `keep` accepts; a read of a key it drops, started before, lands nowhere. */
  keep(keep: (value: T, key: string) => boolean): void;
  /** Drops the values of the keys `match` names, and every read of them started before. */
  drop(match: (key: string) => boolean): void;
  /** Drops the value of `key`; a read of it started before lands nowhere. */
  remove(key: string): void;
  /** Drops every value; every read started before lands nowhere. */
  clear(): void;
  /** Starts a read of `key`: the check it returns says whether it is still the latest, so its answer may be put. */
  read(key: string): () => boolean;
  /** Marks every value (those of the keys `match` names) as possibly out of date: still shown, and read again by the next `load` of its key. */
  stale(match?: (key: string) => boolean): void;
  /** Whether `key`'s value was marked out of date and not put since (not tracked). */
  isStale(key: string): boolean;
}

/** A value read from the gateway: on its way, failed (and why, when `load` read it), or there. */
export type Loaded<T> = { state: "loading" } | { state: "failed"; reason?: string } | ({ state: "ready" } & T);

/** Why a value could not be read, `null` unless its read failed. */
export const failureOf = (value: Loaded<object> | null | undefined): string | null => (value?.state === "failed" ? (value.reason ?? null) : null);

/** Where a read from the gateway stands. */
export type LoadPhase = Loaded<object>["state"];

/** A line under a section: what was just done (muted), or what was refused. */
export type Note = { text: string; tone: "muted" | "destructive" };

/**
 * Reads `key` into `store` with `read` (`null`: no gateway), unless it is on its way or there (and not stale); `again`
 * reads it over what is shown. A value shown stays while it is read again, and when that read fails.
 */
export async function load<T extends object>(store: Keyed<Loaded<T>>, key: string, read: (() => Promise<T>) | null, again = false) {
  const known = store.get(key);
  if (!read || known?.state === "loading" || (known?.state === "ready" && !again && !store.isStale(key))) return;
  if (known?.state !== "ready") store.put(key, { state: "loading" });
  const latest = store.read(key);
  try {
    const value = await read();
    if (latest()) store.put(key, { ...value, state: "ready" } as Loaded<T>);
  } catch (error) {
    if (latest() && store.get(key)?.state !== "ready") store.put(key, { state: "failed", reason: refusalText(error, "The gateway did not answer.") });
  }
}

/** The key of one of `agent`'s things (a period of its usage, a schedule, a hub skill...). */
export const agentKey = (agent: Agent, thing: string | number) => `${agent}\n${thing}`;

/** Whether `key` is `agent`'s: the agent itself, or one of its things (`agent\n…`, as usage, schedules and the hub key them). */
export const keyOfAgent = (agent: Agent) => (key: string) => key === agent || key.startsWith(`${agent}\n`);

/** Whether `key` is one of the gateway `gateway`'s agents' (the agent, or one of its things). */
export const keyOfGateway = (gateway: string) => (key: string) => gatewayOf(key.split("\n", 1)[0] as Agent) === gateway;

/** Values by key; `dispose` lets go of what a value holds (an object URL) once the store no longer keeps it: replaced, removed, dropped or cleared. */
export function keyed<T>(dispose?: (value: T) => void): Keyed<T> {
  const values = signal<Record<string, T>>({});
  // Each key read so far in a signal of its own, so a put reruns only the readers of its key.
  const cells = new Map<string, Signal<T | null>>();
  const write = (next: Record<string, T>) => {
    const before = now();
    batch(() => {
      values.set(next);
      for (const [key, cell] of cells) cell.set(next[key] ?? null);
    });
    if (dispose) for (const [key, value] of Object.entries(before)) if (next[key] !== value) dispose(value);
  };
  const reads = new Map<string, number>();
  const outdated = new Set<string>();
  let epoch = 0;
  const bump = (key: string) => {
    const next = (reads.get(key) ?? 0) + 1;
    reads.set(key, next);
    return next;
  };
  const now = () => untracked(values);
  const put = (key: string, value: T) => {
    outdated.delete(key);
    write({ ...now(), [key]: value });
  };
  const drop = (match: (key: string) => boolean) => {
    const dropped = new Set([...Object.keys(now()), ...reads.keys()].filter(match));
    if (!dropped.size) return;
    for (const key of dropped) {
      bump(key);
      outdated.delete(key);
    }
    write(Object.fromEntries(Object.entries(now()).filter(([key]) => !dropped.has(key))));
  };
  const remove = (key: string) => {
    bump(key);
    outdated.delete(key);
    if (!(key in now())) return;
    const { [key]: _gone, ...rest } = now();
    write(rest);
  };
  return {
    get(key) {
      let cell = cells.get(key);
      if (!cell) cells.set(key, (cell = signal(now()[key] ?? null)));
      return cell();
    },
    all: () => values(),
    put,
    set(key, value) {
      if (value === null) remove(key);
      else put(key, value);
    },
    update(key, change) {
      const value = values()[key];
      if (value !== undefined) put(key, change(value));
    },
    keep(keep) {
      const all = values();
      drop((key) => key in all && !keep(all[key]!, key));
    },
    drop,
    remove,
    clear() {
      epoch++;
      outdated.clear();
      write({});
    },
    read(key) {
      const mine = bump(key);
      const at = epoch;
      return () => reads.get(key) === mine && epoch === at;
    },
    stale(match) {
      for (const key of Object.keys(now())) if (!match || match(key)) outdated.add(key);
    },
    isStale: (key) => outdated.has(key),
  };
}
