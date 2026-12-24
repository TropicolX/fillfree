import type { NoAiChoice } from '../../companies/no-ai-choice';
import type { QueueItem } from '../../queue/item';
import type { QueueRepository } from '../../queue/queue-repository';
import type { QueueSession } from '../../queue/runner';
import type { QueueControl } from './queue-control';

/*
 * The person's ways on with a queued application that needs them (SPEC 4.9): going
 * to its tab, to do what only they can or to check it and submit it, carrying it on once
 * they've done their part, and skipping it. A tab is gone to only where the queue opened it in
 * its window this browser session, as the runner checks: a row's tab ID can be
 * another's. It's gone to wherever it is now, as the person may have moved it, but closed only
 * while it's still in the queue's window.
 */

/** What the person can do with a queued application. */
export interface QueueActions {
  /** Brings its tab to the front; false where it has none of the queue's any more. */
  goTo: (item: QueueItem) => Promise<boolean>;
  /** Whether skipping it would close its tab: only one the queue's still in its window. */
  closes: (item: QueueItem) => Promise<boolean>;
  /** Ends it as skipped, its tab closed where it's the queue's. */
  skip: (item: QueueItem) => Promise<unknown>;
  /** The person has done their part: it waits its turn again, in its tab, the queue on. */
  carryOn: (item: QueueItem) => Promise<unknown>;
  /**
   * Asks the browser to let fillfree work on the site it paused at, and carries it on where the
   * person says yes; where they say no, it's skipped as `not-allowed`, keeping the site, its tab
   * closed as a skip's is (SPEC 2.7). Says whether they said yes. Called straight from the press.
   * Where that skip isn't kept, it fails with `SkipUnkept`, so the row says the skip didn't take.
   */
  allow: (item: QueueItem) => Promise<boolean>;
  /**
   * The person sent it themselves, from its tab: its record in the tracker stands as sent by
   * them, then it's over, as sent by them. Its tab stays, on the site's own word that it went.
   */
  sent: (item: QueueItem) => Promise<unknown>;
  /**
   * What the person chose where its employer asks for no AI (SPEC 2.4), kept for the company
   * where it's known, as the side panel keeps it: their AI, and it carries on with it; or their
   * own answers, and it's theirs to finish in its tab.
   */
  chooseNoAi: (item: QueueItem, choice: NoAiChoice) => Promise<unknown>;
  /** Takes out one fillfree hasn't started on, and returns it; else says why it's not there to take. */
  takeOut: (item: QueueItem) => Promise<QueueItem | 'started' | 'gone'>;
  /** Puts one taken out back where it was. */
  putBack: (item: QueueItem) => Promise<unknown>;
}

/** Where the person said no to a site and the skip that follows wasn't kept: it still asks. */
export class SkipUnkept extends Error {
  override name = 'SkipUnkept';
  constructor(cause: unknown) {
    super('The skip after a no to a site couldn’t be kept.', { cause });
  }
}

/** The browser's windows and tabs, as far as these go. */
export interface ActionsBrowser {
  windowOf: (tabId: number) => Promise<number | undefined>;
  show: (place: { windowId: number; tabId: number }) => Promise<unknown>;
  close: (tabId: number) => Promise<unknown>;
}

export function queueActions(
  queue: Pick<QueueRepository, 'end' | 'carryOn' | 'chooseNoAi' | 'takeOut' | 'putBack'>,
  session: Pick<QueueSession, 'read'>,
  browser: ActionsBrowser,
  resume: QueueControl['resume'],
  /** Asks the browser to let fillfree work on a site, as `SiteAccess.request` does. */
  request: (address: string) => Promise<boolean>,
  /** Keeps a choice where an employer asks for no AI for its company, as `keepNoAiChoice` does. */
  keep: (company: string, choice: NoAiChoice) => Promise<unknown>,
  /** Marks the record at a page as sent by the person, as `RecordsRepository.sentByThem` does. */
  sentByThem: (address: string) => Promise<unknown>,
): QueueActions {
  /** The application's tab and the window it's in now, where the queue opened that tab. */
  const placeOf = async ({ tabId, windowId }: QueueItem) => {
    if (tabId === undefined) return undefined;
    const kept = await session.read();
    if (kept.windowId !== windowId || !kept.tabIds.includes(tabId)) return undefined;
    const now = await browser.windowOf(tabId);
    return now === undefined ? undefined : { windowId: now, tabId, moved: now !== windowId };
  };
  /** The tab a skip closes: the queue's, still in its window. */
  const closing = async (item: QueueItem) => {
    const place = await placeOf(item);
    return place === undefined || place.moved ? undefined : place.tabId;
  };
  /** Over as skipped, for that reason, its tab closed where it's the queue's. */
  const skipped = async (item: QueueItem, why: string, kept: { site?: string } = {}) => {
    const tabId = await closing(item);
    await queue.end(item.id, why, kept);
    if (tabId !== undefined) await browser.close(tabId).catch(() => undefined);
  };
  const carryOn = (item: QueueItem) => {
    const waiting = queue.carryOn(item.id);
    // On once it waits its turn, so the runner's look finds it.
    resume(waiting);
    return waiting;
  };
  return {
    goTo: async (item) => {
      const place = await placeOf(item);
      if (place === undefined) return false;
      await browser.show({ windowId: place.windowId, tabId: place.tabId });
      return true;
    },
    closes: async (item) => (await closing(item).catch(() => undefined)) !== undefined,
    carryOn,
    // The tracker first: where that fails, it's still ready for them to say again.
    sent: async (item) => {
      await sentByThem(item.address);
      return queue.end(item.id, 'you-sent');
    },
    chooseNoAi: async (item, choice) => {
      // For the company first, so its run on reads it, and the company's next application too.
      const company = item.noAi?.company;
      if (company !== undefined) await keep(company, choice);
      const chosen = queue.chooseNoAi(item.id, choice);
      // On once it waits its turn, so the runner's look finds it.
      if (choice === 'their-ai') resume(chosen);
      return chosen;
    },
    // Asked before anything is awaited: browsers show their prompt only while they handle the
    // person's press, and Firefox stops counting it as theirs after the first await.
    allow: (item) =>
      request(item.site ?? item.address).then(async (allowed) => {
        if (allowed) await carryOn(item);
        else
          await skipped(item, 'not-allowed', { site: item.site ?? item.address }).catch(
            (cause: unknown) => {
              throw new SkipUnkept(cause);
            },
          );
        return allowed;
      }),
    skip: (item) => skipped(item, 'skipped'),
    takeOut: ({ id }) => queue.takeOut(id),
    putBack: (item) => queue.putBack(item),
  };
}
