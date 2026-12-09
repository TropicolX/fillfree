import { browser } from 'wxt/browser';

/** The part of the browser's permissions API the overview uses. Tests pass a fake. */
interface Permissions {
  getAll(): Promise<{ origins?: string[] }>;
  remove(permissions: { origins: string[] }): Promise<boolean>;
  request(permissions: { origins: string[] }): Promise<boolean>;
  onAdded: Listened;
  onRemoved: Listened;
}

interface Listened {
  addListener(listener: () => void): void;
  removeListener(listener: () => void): void;
}

/** The sites fillfree may use, as Settings lists them (SPEC 2.5 and 2.7). */
export interface SitesInUse {
  /** Every site it may use now, as match patterns: those it came with and those allowed since. */
  allowed: () => Promise<readonly string[]>;
  /** Gives a site back to the browser. Rejects where the browser kept it. */
  remove: (pattern: string) => Promise<void>;
  /**
   * Asks for a site again. Call it straight from the press, before any `await`: browsers only
   * show their prompt while handling the person's input.
   */
  request: (pattern: string) => Promise<boolean>;
  /** Calls back whenever the list changes, here or in the browser's own settings. */
  onChange: (listener: () => void) => () => void;
}

export function sitesInUse(permissions: Permissions = browser.permissions): SitesInUse {
  return {
    allowed: async () => (await permissions.getAll()).origins ?? [],
    async remove(pattern) {
      if (!(await permissions.remove({ origins: [pattern] }))) {
        throw new Error(`The browser kept ${pattern}.`);
      }
    },
    request: (pattern) => permissions.request({ origins: [pattern] }),
    onChange(listener) {
      const changed = () => {
        listener();
      };
      permissions.onAdded.addListener(changed);
      permissions.onRemoved.addListener(changed);
      return () => {
        permissions.onAdded.removeListener(changed);
        permissions.onRemoved.removeListener(changed);
      };
    },
  };
}
