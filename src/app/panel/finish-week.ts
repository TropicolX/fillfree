import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import { logger } from '../../lib/logger';
import type { RecordsRepository } from '../../tracker/records-repository';
import { firstDayOf, sentInWeek } from '../applications/weekly-goal';
import { live, type Live } from '../live';
import type { Finish } from './run-words';
import type { Search } from './search-glance';

/*
 * The week on the finish card (DESIGN 7, "The finish", its week): this week's sends against the
 * goal, read as they change, and "I sent it" where the page has an application not yet sent, so a
 * send the page never tells fillfree of still moves the week.
 */

/** Whether the page has an application fillfree keeps, and whether it has gone. */
export type Kept = 'none' | 'kept' | 'sent';

/** Where the finish card reads the week and the page's application, and marks it sent. */
export interface Sends {
  /** The applications and the goal, kept read (`searchView`). */
  search: Live<Search | 'unread' | undefined>;
  /** The application at a page, kept read: nothing until it's first read. */
  keptAt: (address: string) => Live<Kept | undefined>;
  /** "I sent it": the application at the page sent by them (`RecordsRepository.sentByThem`). */
  sentByThem: (address: string) => Promise<unknown>;
}

/** This week's sends, and the goal where there's one. */
export interface Week {
  sent: number;
  goal: number | null;
}

/** What the finish card shows of the week, and its way to say the application went. */
export interface FinishSends {
  /** Nothing while it's read, or where it can't be. */
  week?: Week | undefined;
  /** "I sent it", where the page's application is kept and not yet sent. */
  onSent?: (() => void) | undefined;
  /** While that's being kept, and where it couldn't be. */
  sending?: boolean;
  unsent?: boolean;
  /** Sent at their press on this card. */
  sent: boolean;
}

/** The card's words once "I sent it" has kept it so. */
export const SENT_BY_THEM: Finish = {
  done: 'Sent.',
  next: 'It counts toward this week.',
  shown: { words: '', marked: 'sent.' },
};

/** The sends read from fillfree's records, as the side panel keeps them. */
export function sendsFrom(
  records: Pick<RecordsRepository, 'at' | 'sentByThem'>,
  search: Sends['search'],
): Sends {
  return {
    search,
    keptAt: (address) =>
      live<Kept | undefined>(async () => {
        try {
          const record = await records.at(address);
          if (record === undefined) return 'none';
          return record.sentAt === undefined ? 'kept' : 'sent';
        } catch (error) {
          logger.warn('Side panel: the page’s application couldn’t be read', error);
          throw error;
        }
      }, undefined),
    sentByThem: (address) => records.sentByThem(address),
  };
}

const NOTHING: Live<undefined> = { subscribe: () => () => undefined, value: () => undefined };

/**
 * The week and "I sent it" for the page at `address`, read while there's one, so both are there
 * as the finish comes rather than a moment after.
 */
export function useFinishSends(
  sends: Sends | undefined,
  address: string | undefined,
  now: () => number = Date.now,
): FinishSends {
  const [firstDay] = useState(() => firstDayOf());
  const searchView = sends?.search ?? NOTHING;
  const search = useSyncExternalStore(searchView.subscribe, searchView.value);
  const keptView = useMemo(
    () => (sends === undefined || address === undefined ? NOTHING : sends.keptAt(address)),
    [sends, address],
  );
  const kept = useSyncExternalStore(keptView.subscribe, keptView.value);
  // The page pressed at, and the last where it wasn't kept: the card says it went once it's kept.
  const [pressed, setPressed] = useState<string>();
  const [failed, setFailed] = useState<string>();
  const week =
    search === undefined || search === 'unread'
      ? undefined
      : { sent: sentInWeek(search.cards, now(), firstDay), goal: search.goal };
  const onSent =
    sends !== undefined && address !== undefined && kept === 'kept'
      ? () => {
          setPressed(address);
          setFailed(undefined);
          sends.sentByThem(address).catch((error: unknown) => {
            setPressed(undefined);
            setFailed(address);
            logger.error('Side panel: “I sent it” wasn’t kept', error);
          });
        }
      : undefined;
  const here = pressed !== undefined && pressed === address;
  return {
    week,
    onSent,
    sending: here && kept === 'kept',
    unsent: failed !== undefined && failed === address,
    sent: here && kept === 'sent',
  };
}

/**
 * Once "I sent it" is kept, its pill goes and the card's line says it went, so the keyboard goes
 * to the page's name (`to`), unless it's somewhere else by then.
 */
export function useFocusOnceSent(sent: boolean, to: RefObject<HTMLElement | null>): void {
  const was = useRef(sent);
  useEffect(() => {
    if (sent && !was.current && document.activeElement === document.body) to.current?.focus();
    was.current = sent;
  }, [sent, to]);
}
