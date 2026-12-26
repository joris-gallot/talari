// The listeners of one kind of news a store gives: `on` to hear it (and stop), `emit` to tell them.

export interface Emitter<A extends unknown[], R = void> {
  /** Hears each news until the returned function is called. */
  on: (listener: (...args: A) => R) => () => void;
  emit: (...args: A) => void;
  /** Tells them one after another, each awaited before the next. */
  emitInTurn: (...args: A) => Promise<void>;
}

export function emitter<A extends unknown[], R = void>(): Emitter<A, R> {
  const listeners = new Set<(...args: A) => R>();
  return {
    on: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    emit: (...args) => {
      for (const listener of listeners) listener(...args);
    },
    emitInTurn: async (...args) => {
      for (const listener of listeners) await listener(...args);
    },
  };
}
