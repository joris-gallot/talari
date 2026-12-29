// Values kept by key in one signal (an agent's tools, a profile's models, a stored image...), and the reads that fill them.
import { signal } from "nsh";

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
}

/** A value read from the gateway: on its way, failed, or there. */
export type Loaded<T> = { state: "loading" } | { state: "failed" } | ({ state: "ready" } & T);

/** A line under a section: what was just done (muted), or what was refused. */
export type Note = { text: string; tone: "muted" | "destructive" };

/**
 * Reads `key` into `store` with `read` (`null`: no gateway), unless it is on its way or there; `again` reads it over
 * what is shown. A value shown stays while it is read again, and when that read fails.
 */
export async function load<T extends object>(store: Keyed<Loaded<T>>, key: string, read: (() => Promise<T>) | null, again = false) {
  const known = store.get(key);
  if (!read || known?.state === "loading" || (known?.state === "ready" && !again)) return;
  if (known?.state !== "ready") store.put(key, { state: "loading" });
  const latest = store.read(key);
  try {
    const value = await read();
    if (latest()) store.put(key, { ...value, state: "ready" } as Loaded<T>);
  } catch {
    if (latest() && store.get(key)?.state !== "ready") store.put(key, { state: "failed" });
  }
}

/** The key of one of `agent`'s things (a period of its usage, a schedule, a hub skill...). */
export const agentKey = (agent: string, thing: string | number) => `${agent}\n${thing}`;

/** Whether `key` is `agent`'s: the agent itself, or one of its things (`agent\n…`, as usage, schedules and the hub key them). */
export const keyOfAgent = (agent: string) => (key: string) => key === agent || key.startsWith(`${agent}\n`);

export function keyed<T>(): Keyed<T> {
  const values = signal<Record<string, T>>({});
  const reads = new Map<string, number>();
  let epoch = 0;
  const bump = (key: string) => {
    const next = (reads.get(key) ?? 0) + 1;
    reads.set(key, next);
    return next;
  };
  const put = (key: string, value: T) => values.update((all) => ({ ...all, [key]: value }));
  const drop = (match: (key: string) => boolean) => {
    const dropped = new Set([...Object.keys(values()), ...reads.keys()].filter(match));
    if (!dropped.size) return;
    for (const key of dropped) bump(key);
    values.update((all) => Object.fromEntries(Object.entries(all).filter(([key]) => !dropped.has(key))));
  };
  const remove = (key: string) => {
    bump(key);
    if (key in values()) values.update(({ [key]: _gone, ...rest }) => rest);
  };
  return {
    get: (key) => values()[key] ?? null,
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
      values.set({});
    },
    read(key) {
      const mine = bump(key);
      const at = epoch;
      return () => reads.get(key) === mine && epoch === at;
    },
  };
}
