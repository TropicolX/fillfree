import type { Page } from '@playwright/test';

/**
 * Reads one of the extension's IndexedDB stores from one of its pages: the record under `key`, or
 * every key in the store. A database or store that doesn't exist yet reads as undefined, and
 * looking doesn't create it.
 */
export function readStore(
  page: Page,
  database: string,
  store: string,
  key?: string | number,
): Promise<unknown> {
  return page.evaluate(
    ({ database, store, key }) =>
      new Promise<unknown>((resolve) => {
        const opening = indexedDB.open(database);
        opening.onupgradeneeded = () => {
          opening.transaction?.abort();
        };
        opening.onerror = () => {
          resolve(undefined);
        };
        opening.onsuccess = () => {
          const db = opening.result;
          if (!db.objectStoreNames.contains(store)) {
            db.close();
            resolve(undefined);
            return;
          }
          const records = db.transaction(store).objectStore(store);
          const request = key === undefined ? records.getAllKeys() : records.get(key);
          request.onsuccess = () => {
            resolve(request.result);
            db.close();
          };
        };
      }),
    { database, store, key },
  );
}

/** A job's record with the name of its listing, as the jobs table keeps every one: others as is. */
function asKept(store: string, record: unknown): unknown {
  if (store !== 'jobs') return record;
  const { source, sourceId } = record as { source: string; sourceId: string };
  return { listed: [`${source}|${sourceId}`], ...(record as object) };
}

/** Writes `record` into one of the extension's IndexedDB stores, from one of its pages. */
export function putRecord(
  page: Page,
  database: string,
  store: string,
  record: unknown,
): Promise<void> {
  return page.evaluate(
    ({ database, store, record }) =>
      new Promise<void>((resolve, reject) => {
        const opening = indexedDB.open(database);
        opening.onerror = () => {
          reject(new Error(String(opening.error)));
        };
        opening.onsuccess = () => {
          const db = opening.result;
          const writing = db.transaction(store, 'readwrite');
          writing.objectStore(store).put(record);
          writing.oncomplete = () => {
            db.close();
            resolve();
          };
          writing.onerror = () => {
            db.close();
            reject(new Error(String(writing.error)));
          };
        };
      }),
    { database, store, record: asKept(store, record) },
  );
}

/** Empties one of the extension's IndexedDB stores, from one of its pages. */
export function clearStore(page: Page, database: string, store: string): Promise<void> {
  return page.evaluate(
    ({ database, store }) =>
      new Promise<void>((resolve, reject) => {
        const opening = indexedDB.open(database);
        opening.onerror = () => {
          reject(new Error(String(opening.error)));
        };
        opening.onsuccess = () => {
          const db = opening.result;
          const clearing = db.transaction(store, 'readwrite');
          clearing.objectStore(store).clear();
          clearing.oncomplete = () => {
            db.close();
            resolve();
          };
          clearing.onerror = () => {
            db.close();
            reject(new Error(String(clearing.error)));
          };
        };
      }),
    { database, store },
  );
}

/**
 * Counts the records in each store of one of the extension's IndexedDB databases, from one of its
 * pages. A database that doesn't exist has no stores, and looking doesn't create it.
 */
export function recordCounts(page: Page, database: string): Promise<Record<string, number>> {
  return page.evaluate(
    (database) =>
      new Promise<Record<string, number>>((resolve, reject) => {
        const opening = indexedDB.open(database);
        opening.onupgradeneeded = () => {
          opening.transaction?.abort();
        };
        opening.onerror = () => {
          resolve({});
        };
        opening.onsuccess = () => {
          const db = opening.result;
          const names = [...db.objectStoreNames];
          if (names.length === 0) {
            db.close();
            resolve({});
            return;
          }
          const counts: Record<string, number> = {};
          const reading = db.transaction(names);
          for (const name of names) {
            const counting = reading.objectStore(name).count();
            counting.onsuccess = () => {
              counts[name] = counting.result;
            };
          }
          reading.oncomplete = () => {
            db.close();
            resolve(counts);
          };
          reading.onerror = () => {
            db.close();
            reject(new Error(String(reading.error)));
          };
        };
      }),
    database,
  );
}

/**
 * Puts one record in every store of one of the extension's IndexedDB databases, from one of its
 * pages, keyed `mark` where the store's key is the record's own. Straight into IndexedDB, so no
 * page that has the database open hears of it.
 */
export function markEveryStore(page: Page, database: string, mark: string): Promise<void> {
  return page.evaluate(
    ({ database, mark }) =>
      new Promise<void>((resolve, reject) => {
        const opening = indexedDB.open(database);
        opening.onerror = () => {
          reject(new Error(String(opening.error)));
        };
        opening.onsuccess = () => {
          const db = opening.result;
          const names = [...db.objectStoreNames];
          const writing = db.transaction(names, 'readwrite');
          for (const name of names) {
            const store = writing.objectStore(name);
            const record: Record<string, unknown> = { mark };
            const paths = store.keyPath === null ? [] : [store.keyPath].flat();
            // A key the database numbers itself is left for it to give.
            if (!store.autoIncrement) for (const path of paths) record[path] = mark;
            if (paths.length === 0 && !store.autoIncrement) store.add(record, mark);
            else store.add(record);
          }
          writing.oncomplete = () => {
            db.close();
            resolve();
          };
          writing.onerror = () => {
            db.close();
            reject(new Error(String(writing.error)));
          };
        };
      }),
    { database, mark },
  );
}

/** Today's totals, as fillfree's database holds them (SPEC 2.9): a row a day, none yet as {}. */
export async function countsToday(page: Page): Promise<Record<string, number>> {
  const [day] = ((await readStore(page, 'fillfree', 'totals')) as string[] | undefined) ?? [];
  if (day === undefined) return {};
  const { counts } = (await readStore(page, 'fillfree', 'totals', day)) as {
    counts: Record<string, number>;
  };
  return counts;
}
