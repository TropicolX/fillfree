import { whichBrowser, type Browser } from '../app/onboarding/pin-words';
import { live } from '../app/live';
import { logger } from '../lib/logger';
import type { SettingsRepository } from '../storage/settings';
import type { RecordsRepository } from '../tracker/records-repository';
import { type Ask, LISTINGS, SENT_BEFORE_RATING, STORES } from './asks';

/** An ask in the rail, with what it says and where it leads. */
export interface Showing {
  ask: Ask;
  /** The store the browser's listing is on, by its own name. */
  store: string;
  listing: string;
}

/** The ask the dashboard's rail shows, for `useSyncExternalStore`. */
export interface RailAsk {
  subscribe: (listener: () => void) => () => void;
  /** The ask showing now, if one is. */
  showing: () => Showing | undefined;
  /** One of its actions was pressed: it closes. */
  answered: () => void;
}

/** What the asks are worked out from. */
interface Read {
  sent: number;
  shown: readonly Ask[];
}

/**
 * The rating ask, where it's due: a few applications gone out, a listing for this browser, and
 * not shown before (SPEC 4.16).
 */
export function ratingDue(
  { sent, shown }: Read,
  browser: Browser,
  listings: Readonly<Partial<Record<Browser, string>>> = LISTINGS,
): Showing | undefined {
  const listing = listings[browser];
  if (listing === undefined || shown.includes('rating') || sent < SENT_BEFORE_RATING) return;
  return { ask: 'rating', store: STORES[browser], listing };
}

/**
 * The rail's ask, kept as shown the moment it shows, so it never shows again, whether it's
 * answered or not. It stays until one of its actions is pressed or the dashboard closes.
 */
export function railAsk({
  settings,
  records,
  browser = whichBrowser(),
  listings = LISTINGS,
}: {
  settings: Pick<SettingsRepository, 'get' | 'update'>;
  records: Pick<RecordsRepository, 'sentCount'>;
  browser?: Browser;
  listings?: Readonly<Partial<Record<Browser, string>>>;
}): RailAsk {
  const read = live<Read | undefined>(
    async () => ({ sent: await records.sentCount(), shown: await settings.get('asksShown') }),
    undefined,
  );
  let showing: Showing | undefined;
  // Each ask shown here, so it isn't shown again though keeping it as shown failed.
  const shownHere = new Set<Ask>();
  const listeners = new Set<() => void>();
  const tell = () => {
    for (const each of listeners) each();
  };
  const show = (due: Showing) => {
    showing = due;
    tell();
  };
  const check = () => {
    const now = read.value();
    if (showing !== undefined || now === undefined) return;
    const due = ratingDue({ ...now, shown: [...now.shown, ...shownHere] }, browser, listings);
    if (due === undefined) return;
    // Taken here before it's kept, so a check while it's being kept doesn't take it again.
    shownHere.add(due.ask);
    // Kept as shown in one transaction, and shown only by the dashboard that kept it, so two
    // dashboards open as it falls due don't both show it.
    let claimed = false;
    settings
      .update('asksShown', (current) => {
        if (current.includes(due.ask)) return current;
        claimed = true;
        return [...current, due.ask];
      })
      .then(() => {
        if (claimed) show(due);
      })
      .catch((error: unknown) => {
        logger.error('Asks: the rating ask couldn’t be kept as shown', error);
        show(due);
      });
  };
  return {
    subscribe: (listener) => {
      listeners.add(listener);
      const stop = read.subscribe(check);
      return () => {
        listeners.delete(listener);
        stop();
      };
    },
    showing: () => showing,
    answered: () => {
      showing = undefined;
      tell();
    },
  };
}
