import { z } from 'zod';
import { logger } from '../lib/logger';
import { placesFor } from '../job-board/places';
import type { Contract } from '../messaging/protocol';
import { oneAtATime } from './one-at-a-time';
import { type Alarms, startRepeating } from './repeating';

/*
 * The job board's files kept up to date in the background (SPEC 4.3b): an alarm every hour, the
 * first a minute from when the background starts, and at a page's word. One refresh at a time, so
 * one for the countries chosen before never lets go of what one for the new ones brought.
 */

/**
 * What fillfree's pages tell the background: the countries changed, or there's no index yet to
 * choose them from. Answered once it's done, with whether everything it was asked for is here.
 */
export const BoardNews = {
  boardWanted: { request: z.object({}), response: z.object({ came: z.boolean() }) },
} satisfies Contract;

/** The alarm's name. */
export const BOARD_ALARM = 'board-refresh';

/** Starts the refreshes, and gives the one a page asks for: whether everything it's for is here. */
export function startBoard(
  alarms: Alarms,
  {
    chosen,
    refresh,
  }: {
    /** The countries the person chose: null until they say. */
    chosen: () => Promise<readonly string[] | null>;
    /** Refreshes these places' files: whether every one of them could be had. */
    refresh: (places: readonly string[]) => Promise<boolean>;
  },
): () => Promise<boolean> {
  const run = oneAtATime(async () => refresh(placesFor((await chosen()) ?? [])));
  const wanted = () =>
    run().catch((error: unknown) => {
      logger.warn('Job board: it couldn’t be reached', error);
      return false;
    });
  void startRepeating(alarms, BOARD_ALARM, { delayInMinutes: 1, periodInMinutes: 60 }, async () => {
    // With no country chosen there's nothing to keep up to date, so nothing's asked for.
    if (((await chosen()) ?? []).length > 0) await wanted();
  });
  return wanted;
}
