import { useEffect, useState } from 'react';
import { logger } from '../../lib/logger';
import type { SettingsRepository } from '../../storage/settings';

/** One of the panel's LinkedIn states: on a job's page, or on someone's. */
export type UsedOn = 'job' | 'person';

/**
 * Whether the person has used the panel's LinkedIn states, kept between visits: a job's "Read
 * this form" or "Save this job", a person's "Add them".
 */
export interface LinkedInUse {
  used: (on: UsedOn) => Promise<boolean>;
  use: (on: UsedOn) => Promise<void>;
}

/** Their use, kept in settings (`linkedInUsed`). */
export const linkedInUseIn = (
  settings: Pick<SettingsRepository, 'get' | 'update'>,
): LinkedInUse => ({
  used: async (on) => (await settings.get('linkedInUsed')).includes(on),
  use: async (on) => {
    await settings.update('linkedInUsed', (now) => (now.includes(on) ? now : [...now, on]));
  },
});

/**
 * Whether a LinkedIn state explains itself: until the person has used it once (DESIGN 7, "The
 * panel's LinkedIn states, once used"). Undefined while that's first read, so the state can wait
 * rather than show a sentence and take it away; with nowhere to keep it, always. A use is kept at
 * once but changes nothing on this page: the sentence never goes from under them. From the next
 * page (`at`) it's gone at once, as a use is never taken back; and it's read again there, for a
 * use made in another window.
 */
export function useExplained(use: LinkedInUse | undefined, on: UsedOn, at?: string) {
  const [read, setRead] = useState<boolean | undefined>(use === undefined ? true : undefined);
  // The page they used it on here, if they have.
  const [usedAt, setUsedAt] = useState<{ at: string | undefined }>();
  const explain = usedAt !== undefined && usedAt.at !== at ? false : read;
  useEffect(() => {
    if (use === undefined) return undefined;
    let live = true;
    use.used(on).then(
      (used) => {
        if (live) setRead(!used);
      },
      (error: unknown) => {
        logger.warn('Panel: whether its LinkedIn state was used wasn’t read', error);
        if (live) setRead(true);
      },
    );
    return () => {
      live = false;
    };
  }, [use, on, at]);
  return {
    explain,
    used: () => {
      if (use === undefined) return;
      setUsedAt((was) => was ?? { at });
      void use.use(on).catch((error: unknown) => {
        logger.warn('Panel: a use of its LinkedIn state wasn’t kept', error);
      });
    },
  };
}
