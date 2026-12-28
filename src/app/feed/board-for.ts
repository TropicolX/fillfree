import { isSoftware } from '../../job-board/software';
import { countryOfProfile } from '../../jobs/other-boards';
import { logger } from '../../lib/logger';
import type { Profile } from '../../profiles/profile';
import type { SettingsRepository } from '../../storage/settings';

/** Who the board is offered to. */
export interface BoardFor {
  /** Whether their work is in software, as the board's jobs are, or there's no profile to say. */
  software: boolean;
  /** Where they can work already, by code, which may be all of the EU; else where they live. */
  theirs: readonly string[];
}

/** Who someone is to the board: from their profile, and the countries they said they can work in. */
export function boardFor(profile: Profile | undefined, workIn: readonly string[] | null): BoardFor {
  const home = profile && countryOfProfile(profile);
  const roles = [profile?.headline ?? '', profile?.experience[0]?.title ?? ''].filter(Boolean);
  return {
    software: roles.length === 0 || roles.some(isSoftware),
    theirs: workIn !== null && workIn.length > 0 ? workIn : home === undefined ? [] : [home],
  };
}

/** Who the board is for: nothing where that can't be read. */
export async function whoFor(
  profile: () => Promise<Profile | undefined>,
  settings: Pick<SettingsRepository, 'get'>,
): Promise<BoardFor | undefined> {
  try {
    const [theirs, workIn] = await Promise.all([profile(), settings.get('workIn')]);
    return boardFor(theirs, workIn);
  } catch (error) {
    logger.warn('Jobs: who the job board is for couldn’t be read', error);
    return undefined;
  }
}
