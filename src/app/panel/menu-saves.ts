import { browser } from 'wxt/browser';
import { z } from 'zod';
import { ERRORS } from '../../errors/errors';
import { Pay } from '../../jobs/facts';
import { STAGES } from '../../tracker/record';
import type { Saved } from './saving';

/*
 * How a press of the page menu's "Save this job to fillfree" has got on in each tab (SPEC 4.11),
 * kept by the background, which saves the job, for the side panel beside that tab, which may
 * open after: in the browser's session storage, kept while the background sleeps and gone when
 * the browser closes. Each press is kept with the address it was pressed at, so the panel shows
 * it only while the tab still shows that page.
 */

/** How a press of the menu item has got on. */
export type MenuSave = { is: 'saving' } | Saved;

/** The browser's session storage, as this uses it, so a test can stand in for it. */
export interface MenuSaveStorage {
  get: (key: string) => Promise<Record<string, unknown>>;
  set: (items: Record<string, unknown>) => Promise<void>;
  remove: (key: string) => Promise<void>;
}

/** Calls `heard` with the names of what changed in session storage. Returns how to stop. */
export type SessionChanges = (heard: (keys: readonly string[]) => void) => () => void;

/** The ways a save fails, kept by name. */
const UNSAVED = ['jobUnread', 'jobUnfound', 'jobUnsaved'] as const;

const Kept = z.object({
  /** The tab's address as it was pressed in, where the browser said it. */
  address: z.string().exactOptional(),
  save: z.discriminatedUnion('is', [
    z.object({ is: z.literal('saving') }),
    z.object({
      is: z.literal('saved'),
      job: z.object({
        id: z.string(),
        title: z.string(),
        company: z.string(),
        place: z.string(),
        pay: Pay.exactOptional(),
        // A save makes a new application, at Saved, as one kept before this was said was.
        stage: z.enum(STAGES).default('saved'),
      }),
    }),
    z.object({ is: z.literal('failed'), error: z.enum(UNSAVED) }),
  ]),
});
type Kept = z.infer<typeof Kept>;

const keyOf = (tabId: number) => `menuSave ${String(tabId)}`;

/** A save as it's kept: a failure by its error's name, so what's read back is fillfree's own. */
function keptOf(save: MenuSave): Kept['save'] {
  if (save.is !== 'failed') return save;
  const named = UNSAVED.find((name) => ERRORS[name].code === save.error.code) ?? 'jobUnsaved';
  return { is: 'failed', error: named };
}

function saveOf(kept: Kept['save']): MenuSave {
  return kept.is === 'failed' ? { is: 'failed', error: ERRORS[kept.error] } : kept;
}

export interface MenuSaves {
  /** Keeps how a press in a tab has got on, with the address it was pressed at. */
  set: (tabId: number, address: string | undefined, save: MenuSave) => Promise<void>;
  /**
   * How the last press in a tab got on, while the tab shows the page it was pressed on: `address`
   * is the tab's as the browser says it now. Where the browser no longer says it, the page has
   * changed: the press let fillfree see the tab only until then.
   */
  shownAt: (tabId: number, address: string | undefined) => Promise<MenuSave | undefined>;
  /** Forgets the press in a tab, once the person is done with it. */
  drop: (tabId: number) => Promise<void>;
  /** Calls `heard` whenever the press in a tab changes. Returns how to stop. */
  watch: (tabId: number, heard: () => void) => () => void;
}

/** The presses kept in `area`, with `changes` hearing what changes in it. */
export function menuSavesIn(area: MenuSaveStorage, changes: SessionChanges): MenuSaves {
  return {
    set: (tabId, address, save) =>
      area.set({
        [keyOf(tabId)]: { ...(address === undefined ? {} : { address }), save: keptOf(save) },
      }),
    shownAt: async (tabId, address) => {
      const key = keyOf(tabId);
      const kept = Kept.safeParse((await area.get(key))[key]);
      if (!kept.success) return undefined;
      const pressedAt = kept.data.address;
      return pressedAt === undefined || pressedAt === address ? saveOf(kept.data.save) : undefined;
    },
    drop: (tabId) => area.remove(keyOf(tabId)),
    watch: (tabId, heard) =>
      changes((keys) => {
        if (keys.includes(keyOf(tabId))) heard();
      }),
  };
}

/** The presses as the side panel shows them: a tab's last, while it shows the page pressed on. */
export interface MenuSavesBeside {
  shown: (tabId: number) => Promise<MenuSave | undefined>;
  drop: (tabId: number) => Promise<void>;
  watch: (tabId: number, heard: () => void) => () => void;
}

/** The presses, with `addressOf` saying a tab's address as the browser says it now. */
export function besideTabs(
  saves: MenuSaves,
  addressOf: (tabId: number) => Promise<string | undefined>,
): MenuSavesBeside {
  return {
    // A tab that's gone, or can't be asked, says no address: its press isn't shown.
    shown: async (tabId) => saves.shownAt(tabId, await addressOf(tabId).catch(() => undefined)),
    drop: (tabId) => saves.drop(tabId),
    watch: (tabId, heard) => saves.watch(tabId, heard),
  };
}

/** What changes in the browser's own session storage, which fillfree's pages share. */
export const sessionChanges: SessionChanges = (heard) => {
  const changed = (changes: Record<string, unknown>, area: string) => {
    if (area === 'session') heard(Object.keys(changes));
  };
  browser.storage.onChanged.addListener(changed);
  return () => {
    browser.storage.onChanged.removeListener(changed);
  };
};

/** The presses kept in the browser's own session storage. */
export function sessionMenuSaves(): MenuSaves {
  return menuSavesIn(browser.storage.session, sessionChanges);
}
