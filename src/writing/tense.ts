import type { BankEntry } from '../bank/entry';
import type { Profile } from '../profiles/profile';

/*
 * The tense a story is told in (SPEC 4.14: "tense comes from each entry's 'when' and from where
 * they work now").
 */

/** Why a story takes its tense, as the request says it: past where it's over, present where not. */
export type Timing = 'left' | 'over' | 'their job now' | 'going on';

/** The companies on their profile: those they work at now, and those they've left. */
export interface Jobs {
  now: readonly string[];
  left: readonly string[];
}

/** A company as compared with another: one case, one space. */
const evened = (name: string): string => name.toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * Why a story takes the tense it does, from when it happened and the jobs on their profile:
 * - at a job they've left, it's over, whatever its dates say;
 * - with an end to its dates, it's over: a moment at the job they're in, too ("last March");
 * - at the job they're in, with no end to its dates or none at all, it's their job now;
 * - begun and not ended anywhere else, a job their profile doesn't have among them, it's going on;
 * - otherwise nothing says, and the model tells it as their words do.
 */
export function timingOf(
  { where, when }: Pick<BankEntry, 'where' | 'when'>,
  jobs: Jobs | undefined,
): Timing | undefined {
  const ended = when?.end != null;
  if (where?.kind === 'job' && jobs !== undefined) {
    const among = (companies: readonly string[]) =>
      companies.some((company) => evened(company) === evened(where.name));
    if (among(jobs.now)) return ended ? 'over' : 'their job now';
    if (among(jobs.left)) return 'left';
  }
  if (ended) return 'over';
  return when?.start != null ? 'going on' : undefined;
}

/**
 * The companies on a profile: those of the jobs they're in now, and of those that ended. A job
 * with neither "current" nor an end, as an import leaves undated ones, is in neither: nothing
 * says they've left it, as `years.ts` counts it unknown too.
 */
export function jobsOf({ experience }: Profile): Jobs {
  const now = experience.filter(({ current }) => current).map(({ company }) => company);
  const left = experience
    .filter(({ current, end }) => !current && end !== null)
    .map(({ company }) => company)
    .filter((one) => !now.includes(one));
  return { now, left };
}
