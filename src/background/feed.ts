import { z } from 'zod';
import type { Contract } from '../messaging/protocol';
import { type Alarms, startRepeating } from './repeating';

/*
 * The feed's refresh in the background (SPEC 4.3): an alarm every 20 minutes, the first a minute
 * from when the background starts, one refresh at a time, and one as an employer is added.
 */

/**
 * What fillfree's pages tell the background: the employers changed, so refresh now. That reads
 * only what's due, and an employer never read is; the rest keep their pace. Answered once it's
 * done, which keeps the background awake for it.
 */
export const FeedNews = {
  employersChanged: { request: z.object({}), response: z.undefined() },
} satisfies Contract;

/** The alarm's name. */
export const FEED_ALARM = 'feed-refresh';

/** Starts the refresh. */
export function startFeed(alarms: Alarms, run: () => Promise<unknown>): Promise<void> {
  return startRepeating(alarms, FEED_ALARM, { delayInMinutes: 1, periodInMinutes: 20 }, run);
}
