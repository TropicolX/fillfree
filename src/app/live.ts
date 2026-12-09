import { liveQuery } from 'dexie';

/*
 * A value read from fillfree's database and kept up to date as what it's read from changes, for
 * a dashboard page to show as the background works: the rail's new-jobs count, and the queue.
 */

/** A value kept read, for `useSyncExternalStore`. */
export interface Live<T> {
  subscribe: (listener: () => void) => () => void;
  /** The value as last read: `initial` until it's first read. */
  value: () => T;
}

/**
 * Reads `query` while anyone's showing it, and again as what it read changes. A live query that
 * fails is over for good (the database closed under the page, as an update does), so it's
 * started again a moment later while anyone still is, rather than left showing its last value.
 */
export function live<T>(
  query: () => Promise<T>,
  initial: T,
  /** How long after a failed read it's read again, in milliseconds. */
  retry = 1_000,
): Live<T> {
  let value = initial;
  const listeners = new Set<() => void>();
  const read = liveQuery(query);
  let watching: { unsubscribe: () => void } | undefined;
  const watch = () => {
    watching = read.subscribe({
      next: (next) => {
        value = next;
        for (const each of listeners) each();
      },
      error: () => {
        watching = undefined;
        setTimeout(() => {
          if (listeners.size > 0 && watching === undefined) watch();
        }, retry);
      },
    });
  };
  return {
    subscribe: (listener) => {
      listeners.add(listener);
      if (watching === undefined) watch();
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) {
          watching?.unsubscribe();
          watching = undefined;
        }
      };
    },
    value: () => value,
  };
}
