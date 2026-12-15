import { useEffect, useReducer, useSyncExternalStore } from 'react';
import type { KeptInterviews } from '../calendars/kept-interviews';
import { logger } from '../lib/logger';
import { ApplicationRecord } from '../tracker/record';
import type { RecordsRepository } from '../tracker/records-repository';
import { dayOf } from './applications/next-steps';
import { live, type Live } from './live';

/*
 * What's waiting on the Applications and Interviews pages, as the dashboard's rail counts it
 * beside them (DESIGN 7, "The rail"): the next steps due today or before and not done, and the
 * interviews not over yet. Read again as what's kept changes, and counted against the clock as
 * the rail is drawn, as a day ends or an interview does while nothing kept changes.
 */

/** What the rail counts from, as it's kept. */
export interface Waiting {
  /** The day each next step not done is due by, of those that have one ("2026-12-18"). */
  due: readonly string[];
  /** When each interview the Interviews page shows ends. */
  ends: readonly number[];
}

/** Nothing waiting, as before the first read. */
export const NOTHING: Waiting = { due: [], ends: [] };

/** How many steps are due by the day of `now`, and how many interviews aren't over at it. */
export function countsAt({ due, ends }: Waiting, now: number): { due: number; coming: number } {
  const today = dayOf(now);
  return {
    due: due.filter((day) => day <= today).length,
    coming: ends.filter((end) => end > now).length,
  };
}

/**
 * Every next step not done that has a day, and when each interview ends, as the Applications and
 * Interviews pages show them: an application that can't be read is left out, and so is an
 * interview on one, as there's nothing to name it by; one on none ("Not on your board") isn't.
 */
export async function readWaiting(
  records: Pick<RecordsRepository, 'list'>,
  kept: Pick<KeptInterviews, 'all'>,
): Promise<Waiting> {
  const [rows, interviews] = await Promise.all([records.list(), kept.all()]);
  const read = rows.flatMap((row) => {
    const parsed = ApplicationRecord.safeParse(row);
    return parsed.success ? [parsed.data] : [];
  });
  const on = new Set(read.map(({ id }) => id));
  return {
    due: read.flatMap(({ steps }) =>
      steps.flatMap(({ due, doneAt }) => (doneAt === undefined && due !== undefined ? [due] : [])),
    ),
    ends: interviews.flatMap(({ recordId, end }) =>
      recordId === undefined || on.has(recordId) ? [end] : [],
    ),
  };
}

/**
 * What's waiting, kept read: nothing while it can't be, read again a moment later (`live`); each
 * run of failures is logged once.
 */
export function waitingView(
  records: Pick<RecordsRepository, 'list'>,
  kept: Pick<KeptInterviews, 'all'>,
  retry?: number,
): Live<Waiting> {
  let failing = false;
  return live(
    async () => {
      try {
        const waiting = await readWaiting(records, kept);
        failing = false;
        return waiting;
      } catch (error) {
        if (!failing) logger.error('Dashboard: what the rail counts couldn’t be read', error);
        failing = true;
        throw error;
      }
    },
    NOTHING,
    retry === undefined ? {} : { retry },
  );
}

/**
 * How often the rail looks at the clock again. A timer set for midnight, or for an interview's
 * end, can ring hours late after the computer sleeps; one each minute is late by a minute at most.
 */
export const LOOK_AGAIN = 60_000;

/** What's waiting, counted now, and again each minute and as what's kept changes. */
export function useWaiting(
  read: Live<Waiting>,
  clock: () => number,
): { due: number; coming: number } {
  const waiting = useSyncExternalStore(read.subscribe, read.value);
  const [, look] = useReducer((times: number) => times + 1, 0);
  useEffect(() => {
    const timer = setInterval(look, LOOK_AGAIN);
    return () => {
      clearInterval(timer);
    };
  }, []);
  return countsAt(waiting, clock());
}
