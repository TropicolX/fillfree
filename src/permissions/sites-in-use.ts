import { browser } from 'wxt/browser';
import { allowedSites, type AllowedSites } from './allowed-sites';

/** The part of the browser's permissions API the overview uses. Tests pass a fake. */
interface Permissions {
  contains(permissions: { origins: string[] }): Promise<boolean>;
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
  /**
   * Every site it may use now, as match patterns: those it came with, those allowed since, and any
   * they said yes to where the browser let fillfree in already.
   */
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

export function sitesInUse(
  permissions: Permissions = browser.permissions,
  kept: AllowedSites = allowedSites(),
): SitesInUse {
  const letIn = async () => (await permissions.getAll()).origins ?? [];
  return {
    async allowed() {
      const origins = await letIn();
      const asked = await kept.all();
      const still = await Promise.all(asked.map((one) => permissions.contains({ origins: [one] })));
      return [...new Set([...origins, ...asked.filter((_, at) => still[at])])];
    },
    async remove(pattern) {
      await kept.remove([pattern]);
      // One the browser lets it into only among others isn't the browser's to give back.
      if (!(await letIn()).includes(pattern)) return;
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
      const stop = kept.onChange(changed);
      return () => {
        stop();
        permissions.onAdded.removeListener(changed);
        permissions.onRemoved.removeListener(changed);
      };
    },
  };
}
