import { REGIONS } from '../../bank/standing';
import { shelvesHere } from '../../job-board/kept-shelves';
import { EVERYWHERE } from '../../job-board/places';
import { countryOfProfile } from '../../jobs/other-boards';
import { logger } from '../../lib/logger';
import type { Profile } from '../../profiles/profile';
import type { AppDb } from '../../storage/db';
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

/**
 * The places whose jobs they see until they choose some: where they can work, a region as each of
 * its countries, or everywhere where nothing says.
 */
export function placesUntilChosen(theirs: readonly string[] = []): readonly string[] {
  const countries = new Set(theirs.flatMap((one) => REGIONS[one]?.members ?? [one]));
  return countries.size === 0 ? [EVERYWHERE] : [...countries];
}

/** The places whose jobs they see, as things are kept now: none where they turned the board off. */
export async function placesSeen(
  profile: () => Promise<Profile | undefined>,
  settings: Pick<SettingsRepository, 'get'>,
): Promise<readonly string[]> {
  const chosen = await settings.get('boardPlaces');
  return chosen ?? placesUntilChosen(await theirCountries(profile, settings));
}

/** Whether the board is kept up to date: they've chosen countries for it, or opened the Jobs page. */
export async function isBoardInUse(
  db: AppDb,
  settings: Pick<SettingsRepository, 'get'>,
): Promise<boolean> {
  const chosen = await settings.get('boardPlaces');
  return (chosen ?? []).length > 0 || (await shelvesHere(db)) !== undefined;
}

/** The places whose jobs they see, where the board is in use: none where it isn't. */
export const placesInUse = async (
  db: AppDb,
  profile: () => Promise<Profile | undefined>,
  settings: Pick<SettingsRepository, 'get'>,
): Promise<readonly string[]> =>
  (await isBoardInUse(db, settings)) ? placesSeen(profile, settings) : [];
