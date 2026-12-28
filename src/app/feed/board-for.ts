import { countryOfProfile } from '../../jobs/other-boards';
import { logger } from '../../lib/logger';
import type { Profile } from '../../profiles/profile';
import type { SettingsRepository } from '../../storage/settings';

/**
 * Where someone can work, by code: the countries they said they can already, which may be all of the
 * EU, else the one their profile says they live in, else none.
 */
export function countriesFor(
  profile: Profile | undefined,
  workIn: readonly string[] | null,
): readonly string[] {
  if (workIn !== null && workIn.length > 0) return workIn;
  const home = profile && countryOfProfile(profile);
  return home === undefined ? [] : [home];
}

/** The same, from what's kept: nothing where that can't be read. */
export async function theirCountries(
  profile: () => Promise<Profile | undefined>,
  settings: Pick<SettingsRepository, 'get'>,
): Promise<readonly string[] | undefined> {
  try {
    const [theirs, workIn] = await Promise.all([profile(), settings.get('workIn')]);
    return countriesFor(theirs, workIn);
  } catch (error) {
    logger.warn('Jobs: the countries they can work in couldn’t be read', error);
    return undefined;
  }
}
