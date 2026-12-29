import { z } from 'zod';
import { logger } from '../lib/logger';
import type { Contract } from '../messaging/protocol';
import { oneAtATime } from './one-at-a-time';
import { type Alarms, startRepeating } from './repeating';

/*
 * The job board's files kept up to date in the background (SPEC 4.3b): at a page's word, and from
 * then on an alarm every hour, the first a minute from when the background starts. One refresh at a
 * time, so one for the countries chosen before never lets go of what one for the new ones brought.
 */

/**
 * What fillfree's pages tell the background: the board's wanted, or only how many jobs each country
 * has, to choose from. Answered once it's done, with whether everything it was asked for is here.
 */
export const BoardNews = {
  boardWanted: {
    request: z.object({ only: z.literal('counts').optional() }),
    response: z.object({ came: z.boolean() }),
  },
} satisfies Contract;

/** The alarm's name. */
export const BOARD_ALARM = 'board-refresh';

/** Starts the refreshes, and gives the one a page asks for: whether everything it's for is here. */
export function startBoard(
  alarms: Alarms,
  {
    isInUse,
    refresh,
    counts,
  }: {
    /** Whether there's a board to keep up to date: not before setup or the Jobs page asks for it. */
    isInUse: () => Promise<boolean>;
    /** Refreshes what's kept of the board: whether all of it could be had. */
    refresh: () => Promise<boolean>;
    /** Brings how many jobs each place has up to date, and nothing else. */
    counts: () => Promise<void>;
  },
): (only?: 'counts') => Promise<boolean> {
  const run = oneAtATime(refresh);
  const unreached = (error: unknown) => {
    logger.warn('Job board: it couldn’t be reached', error);
    return false;
  };
  const wanted = () => run().catch(unreached);
  void startRepeating(alarms, BOARD_ALARM, { delayInMinutes: 1, periodInMinutes: 60 }, async () => {
    if (await isInUse()) await wanted();
  });
  return (only) => (only === undefined ? wanted() : counts().then(() => true, unreached));
}
