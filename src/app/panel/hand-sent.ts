import { browser } from 'wxt/browser';
import { z } from 'zod';
import { pageOf } from '../../tracker/records-repository';
import { sessionChanges, type MenuSaveStorage, type SessionChanges } from './menu-saves';

/*
 * An application the person has just sent by hand in a tab (SPEC 4.11), kept by the background,
 * which keeps the application, for the side panel beside that tab, which may open after: in the
 * browser's session storage, as the page menu's presses are. Each is kept with the tab's address
 * as the page said it went, so the panel says so only while the tab still shows that page
 * (DESIGN 7, "Sent by hand").
 */

/** An application kept as sent by hand: its ID, and whether one was kept for it before. */
export interface HandSent {
  id: string;
  was: 'none' | 'unsent';
}

const Kept = z.object({
  address: z.string(),
  id: z.string(),
  was: z.enum(['none', 'unsent']),
});

const keyOf = (tabId: number) => `handSent ${String(tabId)}`;

/** One page however it was reached, as the tracker keeps it; nothing for an address that isn't. */
function pageAt(address: string | undefined): string | undefined {
  if (address === undefined) return undefined;
  try {
    return pageOf(address);
  } catch {
    return undefined;
  }
}

export interface HandSents {
  /** Keeps an application sent by hand in a tab, with the tab's address as the page said it went. */
  set: (tabId: number, address: string, sent: HandSent) => Promise<void>;
  /** The application sent by hand in a tab, while `address`, the tab's now, is the same page. */
  shownAt: (tabId: number, address: string | undefined) => Promise<HandSent | undefined>;
  /** Forgets the application kept for a tab, as a new send there begins. */
  forget: (tabId: number) => Promise<void>;
  /** Calls `heard` whenever what's kept for a tab changes. Returns how to stop. */
  watch: (tabId: number, heard: () => void) => () => void;
}

/** The applications sent by hand kept in `area`, with `changes` hearing what changes in it. */
export function handSentsIn(area: MenuSaveStorage, changes: SessionChanges): HandSents {
  return {
    set: (tabId, address, { id, was }) => area.set({ [keyOf(tabId)]: { address, id, was } }),
    shownAt: async (tabId, address) => {
      const key = keyOf(tabId);
      const kept = Kept.safeParse((await area.get(key))[key]);
      if (!kept.success) return undefined;
      const now = pageAt(address);
      if (now === undefined || now !== pageAt(kept.data.address)) return undefined;
      return { id: kept.data.id, was: kept.data.was };
    },
    forget: (tabId) => area.remove(keyOf(tabId)),
    watch: (tabId, heard) =>
      changes((keys) => {
        if (keys.includes(keyOf(tabId))) heard();
      }),
  };
}

/** The applications sent by hand kept in the browser's own session storage. */
export function sessionHandSents(): HandSents {
  return handSentsIn(browser.storage.session, sessionChanges);
}

/** As the side panel shows them: a tab's, while it shows the page that said it went. */
export interface HandSentsBeside {
  shown: (tabId: number) => Promise<HandSent | undefined>;
  watch: (tabId: number, heard: () => void) => () => void;
}

/** The applications sent by hand, with `addressOf` saying a tab's address as the browser says it now. */
export function handSentsBeside(
  sents: HandSents,
  addressOf: (tabId: number) => Promise<string | undefined>,
): HandSentsBeside {
  return {
    // A tab that's gone, or can't be asked, says no address: nothing is shown for it.
    shown: async (tabId) => sents.shownAt(tabId, await addressOf(tabId).catch(() => undefined)),
    watch: (tabId, heard) => sents.watch(tabId, heard),
  };
}
