import type { Page } from '@playwright/test';

/** What a page's database can refuse, as one that's broken or has no room does. */
type Refused = 'reads' | 'writes';

/**
 * Has the database of every page `page` opens from now on refuse `what`, until `allowed`: each
 * ask of its stores fails as the browser's own do. For what a page says where it can't read or keep
 * something.
 */
export const refusing = (page: Page, what: Refused) =>
  page.addInitScript((what) => {
    const held = window as unknown as { refuses?: string };
    held.refuses = sessionStorage.getItem('e2e-allowed') === null ? what : '';
    const refuse = (proto: object, names: readonly string[], of: string, name: string) => {
      for (const each of names) {
        const was = (proto as Record<string, (...given: unknown[]) => unknown>)[each];
        if (was === undefined) continue;
        Object.defineProperty(proto, each, {
          configurable: true,
          writable: true,
          value(this: unknown, ...given: unknown[]) {
            if (held.refuses === of) throw new DOMException('Refused by the test.', name);
            return was.apply(this, given);
          },
        });
      }
    };
    const reads = ['get', 'getAll', 'getAllKeys', 'openCursor', 'openKeyCursor', 'count'];
    refuse(IDBObjectStore.prototype, reads, 'reads', 'UnknownError');
    refuse(IDBIndex.prototype, reads, 'reads', 'UnknownError');
    refuse(IDBObjectStore.prototype, ['put', 'add', 'delete'], 'writes', 'QuotaExceededError');
  }, what);

/** Has it refuse nothing any more, after a load of the page too. */
export const allowed = (page: Page) =>
  page.evaluate(() => {
    sessionStorage.setItem('e2e-allowed', '');
    (window as unknown as { refuses?: string }).refuses = '';
  });
