import { logger } from '../lib/logger';
import { oneAtATime } from './one-at-a-time';
import { type Alarms, startRepeating } from './repeating';
import { type Timer, workerAwake } from './worker-awake';

/*
 * Startup Jobs' jobs kept up to date in the background (SPEC 4.3b): an alarm every 20 minutes, the
 * first a minute from when the background starts, and as what they chose changes. A reading can take
 * minutes at the pace it asks for, so the service worker is kept awake for it, and one that's cut
 * short all the same goes on at the next.
 */

/** The alarm's name. */
export const STARTUP_JOBS_ALARM = 'startup-jobs';

/** Starts the readings, and gives one more, for when what they chose has changed. */
export function startStartupJobs(
  alarms: Alarms,
  read: () => Promise<void>,
  ping: () => Promise<unknown>,
  repeat?: Timer,
): () => Promise<void> {
  const run = oneAtATime(async () => {
    const stop = workerAwake(ping, repeat);
    await read().finally(stop);
  });
  const readOn = () =>
    run().catch((error: unknown) => {
      logger.warn('Startup Jobs: the reading stopped', error);
    });
  void startRepeating(
    alarms,
    STARTUP_JOBS_ALARM,
    { delayInMinutes: 1, periodInMinutes: 20 },
    readOn,
  );
  return readOn;
}
