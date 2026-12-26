// Values kept by key in one signal (an agent's tools, a profile's models, a stored image...), and the reads that fill them.
import { signal } from "nsh";

/** A store's values by key, tracked where they are read, with a fence for the reads that fill them. */
export interface Keyed<T> {
  /** The value of `key`, `null` before one was put (tracked where it is read). */
  get(key: string): T | null;
  /** Every value, by key (tracked where it is read). */
  all(): Readonly<Record<string, T>>;
  put(key: string, value: T): void;
  /** Changes the value of `key`, when there is one. */
  update(key: string, change: (value: T) => T): void;
  /** Keeps only the values `keep` accepts. */
  keep(keep: (value: T, key: string) => boolean): void;
  /** Drops the value of `key`; a read of it started before lands nowhere. */
  remove(key: string): void;
  /** Drops every value; every read started before lands nowhere. */
  clear(): void;
  /** Starts a read of `key`: the check it returns says whether it is still the latest, so its answer may be put. */
  read(key: string): () => boolean;
}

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
  return {
    get: (key) => values()[key] ?? null,
    all: () => values(),
    put,
    update(key, change) {
      const value = values()[key];
      if (value !== undefined) put(key, change(value));
    },
    keep(keep) {
      values.update((all) => Object.fromEntries(Object.entries(all).filter(([key, value]) => keep(value, key))));
    },
    remove(key) {
      bump(key);
      if (key in values()) values.update(({ [key]: _gone, ...rest }) => rest);
    },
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
