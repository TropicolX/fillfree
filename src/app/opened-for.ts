import { browser } from 'wxt/browser';
import { z } from 'zod';
import { sessionChanges, type MenuSaveStorage, type SessionChanges } from './panel/menu-saves';

/*
 * Which job a tab was opened for, by a press of "Apply", so the side panel beside it can say so
 * before the page has loaded, and where fillfree can't see the page. Kept in the browser's session
 * storage, gone when the browser closes.
 */

/** A job as the side panel names it, with the address "Apply" went to. */
const OpenedFor = z.object({ title: z.string(), company: z.string(), address: z.string() });
export type OpenedFor = z.infer<typeof OpenedFor>;

/** A job as it's kept, with when it was. */
const Kept = z.object({ job: OpenedFor, at: z.number() });

/**
 * How long a tab is its job's, in milliseconds, while none of its pages has been read: a quarter
 * of an hour. The pages on the way to a form come soon after the press, and the browser keeps
 * the addresses of most from fillfree, so it can't see that the tab has gone on to something else.
 */
const LASTS = 15 * 60_000;

const NAMED = 'openedFor ';
const keyOf = (tabId: number) => `${NAMED}${String(tabId)}`;

export interface OpenedTabs {
  keep: (tabId: number, job: OpenedFor) => Promise<void>;
  /** The job a tab was opened for, if one was, and not long ago. */
  of: (tabId: number) => Promise<OpenedFor | undefined>;
  /** Forgets a tab's job, once its page has been read: the next page there can be any other. */
  forget: (tabId: number) => Promise<void>;
  /** Calls `heard` with a tab once its job is kept, as the panel can look at it before. */
  watch: (heard: (tabId: number) => void) => () => void;
}

export function openedTabsIn(
  area: MenuSaveStorage,
  changes: SessionChanges,
  now: () => number = Date.now,
): OpenedTabs {
  return {
    keep: (tabId, { title, company, address }) =>
      area.set({ [keyOf(tabId)]: { job: { title, company, address }, at: now() } }),
    of: async (tabId) => {
      const key = keyOf(tabId);
      const kept = Kept.safeParse((await area.get(key))[key]).data;
      return kept === undefined || now() - kept.at > LASTS ? undefined : kept.job;
    },
    forget: (tabId) => area.remove(keyOf(tabId)),
    watch: (heard) =>
      changes((keys) => {
        for (const key of keys) {
          if (key.startsWith(NAMED)) heard(Number(key.slice(NAMED.length)));
        }
      }),
  };
}

/** The tabs kept in the browser's own session storage. */
export const sessionOpenedTabs = (): OpenedTabs =>
  openedTabsIn(browser.storage.session, sessionChanges);

/** A tab as the browser tells of one just opened, with the tab whose link opened it. */
interface Created {
  id?: number;
  openerTabId?: number;
}

/** How long after a press its tab can come, in milliseconds. A later one is another link's. */
const COMES_WITHIN = 5000;

/**
 * Keeps the job of each press of "Apply" with the tab it opens: the next one opened from the tab
 * it was pressed in. The link opens it, so the press itself never learns which it is. Returns
 * what a press calls, with its own tab.
 */
export function keepOpened(
  tabs: OpenedTabs,
  created: { addListener: (heard: (tab: Created) => void) => void },
  now: () => number = Date.now,
): (from: number, job: OpenedFor) => void {
  let pressed: { from: number; job: OpenedFor; at: number } | undefined;
  created.addListener(({ id, openerTabId }) => {
    if (id === undefined || pressed === undefined || openerTabId !== pressed.from) return;
    if (now() - pressed.at <= COMES_WITHIN) void tabs.keep(id, pressed.job);
    pressed = undefined;
  });
  return (from, job) => {
    pressed = { from, job, at: now() };
  };
}
