import { browser } from 'wxt/browser';
import { z } from 'zod';

/*
 * The sites the person said yes to in fillfree (SPEC 2.7), each by its match pattern. The browser
 * keeps what it lets fillfree reach, which can be more than they were asked for, as where they allow
 * every site at once: so a yes to one is kept here as well. It's this browser's own, so it's in no
 * backup.
 */

const KEY = 'sitesAllowed';
const Patterns = z.array(z.string()).catch([]);

export interface AllowedSites {
  all: () => Promise<readonly string[]>;
  add: (pattern: string) => Promise<void>;
  remove: (patterns: readonly string[]) => Promise<void>;
  clear: () => Promise<void>;
  /** Calls back whenever they change, here or on another of fillfree's pages. */
  onChange: (listener: () => void) => () => void;
}

/** The part of the browser's storage they're kept in. */
interface Area {
  get: (key: string) => Promise<Record<string, unknown>>;
  set: (items: Record<string, unknown>) => Promise<void>;
  remove: (key: string) => Promise<void>;
  onChanged: {
    addListener: (listener: (changes: Record<string, unknown>) => void) => void;
    removeListener: (listener: (changes: Record<string, unknown>) => void) => void;
  };
}

export function allowedSites(area: () => Area = () => browser.storage.local): AllowedSites {
  const all = async () => Patterns.parse((await area().get(KEY))[KEY]);
  return {
    all,
    async add(pattern) {
      const before = await all();
      if (!before.includes(pattern)) await area().set({ [KEY]: [...before, pattern] });
    },
    async remove(patterns) {
      const before = await all();
      const left = before.filter((each) => !patterns.includes(each));
      if (left.length < before.length) await area().set({ [KEY]: left });
    },
    clear: () => area().remove(KEY),
    onChange(listener) {
      const changed = (changes: Record<string, unknown>) => {
        if (KEY in changes) listener();
      };
      const { onChanged } = area();
      onChanged.addListener(changed);
      return () => {
        onChanged.removeListener(changed);
      };
    },
  };
}
