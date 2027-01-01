// eslint-disable-next-line no-restricted-imports -- the one place that hands it an async function
import { liveQuery } from 'dexie';

/*
 * A value read from fillfree's database and kept up to date as what it's read from changes, for
 * a dashboard page to show as the background works: the queue, and the first jobs of all.
 */

/**
 * Reads `query` now, and again each time what it read changes. Dexie follows a function's awaits
 * only where the function itself is async: given a plain one that returns a promise, it loses its
 * place at the first of them, and that of a save going on beside it. The save's write then lands
 * outside its own transaction, which says it failed though the write was kept.
 */
export const readLive = <T>(query: () => Promise<T>) => liveQuery(async () => query());

/** A value kept read, for `useSyncExternalStore`. */
export interface Live<T> {
  subscribe: (listener: () => void) => () => void;
  /** The value as last read: `initial` until it's first read. */
  value: () => T;
  /** Whether it couldn't be read, before a read has first succeeded. */
  isUnread?: () => boolean;
}

/**
 * Reads `query` while anyone's showing it, and again as what it read changes. A live query that
 * fails is over for good (the database closed under the page, as an update does), so it's
 * started again a moment later while anyone still is, rather than left showing its last value.
 * Until a read first succeeds, a failed one shows `failed` where there's one, not `initial`.
 */
export function live<T>(
  query: () => Promise<T>,
  initial: T,
  {
    retry = 1_000,
    failed,
  }: {
    /** How long after a failed read it's read again, in milliseconds. */
    retry?: number;
    /** What's shown while the reads fail, before one has succeeded. */
    failed?: { value: T };
  } = {},
): Live<T> {
  let value = initial;
  let readOnce = false;
  let isUnread = false;
  const listeners = new Set<() => void>();
  const read = readLive(query);
  let watching: { unsubscribe: () => void } | undefined;
  const watch = () => {
    watching = read.subscribe({
      next: (next) => {
        value = next;
        readOnce = true;
        isUnread = false;
        for (const each of listeners) each();
      },
      error: () => {
        watching = undefined;
        if (!readOnce && !isUnread) {
          isUnread = true;
          if (failed !== undefined) value = failed.value;
          for (const each of listeners) each();
        }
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
    isUnread: () => isUnread,
  };
}
