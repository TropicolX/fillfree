import type { JobsRepository } from '../jobs/jobs-repository';
import type { SettingsRepository } from '../storage/settings';
import { live } from './live';

/*
 * The feed's new jobs (SPEC 4.3: "a new-jobs badge shows what's new"): how many were
 * first kept since the person last looked at the feed, kept up to date as the background's
 * refresh keeps more, and looked at as they open it.
 */

/** The feed's new jobs, as the dashboard's rail counts them. */
export interface NewJobs {
  subscribe: (listener: () => void) => () => void;
  /** How many there are now; nothing until they're first counted. */
  count: () => number;
  /**
   * The person has looked at the feed, as it was at a moment: none kept by then is new now, and
   * every one kept after is. Now, unless it's said.
   */
  seen: (at?: number) => void;
}

/** The new jobs, counted from what's kept, and kept counted as it changes. */
export function newJobs(
  settings: Pick<SettingsRepository, 'get' | 'set'>,
  jobs: Pick<JobsRepository, 'newSince'>,
  now: () => number = Date.now,
  /** How long after a failed count it's counted again, in milliseconds. */
  retry = 1_000,
): NewJobs {
  const counted = live(async () => jobs.newSince(await settings.get('feedSeenAt')), 0, { retry });
  return {
    subscribe: counted.subscribe,
    count: counted.value,
    seen: (at) => {
      void settings.set('feedSeenAt', at ?? now()).catch(() => undefined);
    },
  };
}
