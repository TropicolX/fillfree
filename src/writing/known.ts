import { resumeWords } from '../letters/request';
import type { Profile } from '../profiles/profile';
import { namedOn } from './people';
import { jobsOf } from './tense';
import type { FromProfile } from './write';

/**
 * What an answer is written with from the profile in use (SPEC 4.14): its jobs, for the tense; the
 * names it has, which no answer can say are anybody else's; and its resume in words, for a story's
 * request to show who's telling it. Nothing where there's no profile.
 */
export const knownOf = (profile: Profile | undefined): FromProfile =>
  profile === undefined
    ? {}
    : { jobs: jobsOf(profile), named: namedOn(profile), resume: resumeWords(profile) };
