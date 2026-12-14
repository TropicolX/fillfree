import { compared, flat } from '../ai/backed';
import type { Profile } from './profile';

/*
 * What's true of the person is shared across their resume profiles (SPEC 4.14): a question code
 * answers by counting the resume's jobs, such as "how many years of Python?", counts the jobs on
 * all of them, so a profile that leaves Python out still gets the years another gives. What's
 * emphasised stays each profile's own: this is for counting, never for what a form is shown.
 */

type Job = Profile['experience'][number];

/** A job's name as compared: one case, one space, one kind of quote and of dash. */
const named = (words: string) => compared(flat(words));

/**
 * One job held by two profiles: one id, as a copied profile's jobs keep theirs whatever was
 * edited in either since; or the same title at the same company, from the same start, as two
 * resumes read apart give it. The first held is the one counted, so a copy's older dates never
 * add years to the profile in use's.
 */
const sameJob = (a: Job, b: Job) =>
  a.id === b.id ||
  (a.start === b.start &&
    named(a.title) === named(b.title) &&
    named(a.company) === named(b.company));

/**
 * The profile in use, holding every job on their other profiles that it doesn't, each once, its
 * own first; itself where it holds them all. Nothing where there's no profile in use: a form then
 * gets nothing from a resume.
 */
export function withEveryJob(
  profile: Profile | undefined,
  profiles: readonly Profile[] = [],
): Profile | undefined {
  if (profile === undefined) return undefined;
  const experience = [...profile.experience];
  for (const other of profiles) {
    if (other.id === profile.id) continue;
    for (const job of other.experience) {
      if (!experience.some((held) => sameJob(held, job))) experience.push(job);
    }
  }
  return experience.length === profile.experience.length ? profile : { ...profile, experience };
}
