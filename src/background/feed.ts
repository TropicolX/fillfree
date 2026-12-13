import { type Alarms, startRepeating } from './repeating';

/*
 * The feed's refresh in the background (SPEC 4.3): an alarm every 20 minutes, the first a minute
 * from when the background starts, and one refresh at a time.
 */

/** The alarm's name. */
export const FEED_ALARM = 'feed-refresh';

/** Starts the refresh. */
export function startFeed(alarms: Alarms, run: () => Promise<unknown>): Promise<void> {
  return startRepeating(alarms, FEED_ALARM, { delayInMinutes: 1, periodInMinutes: 20 }, run);
}
