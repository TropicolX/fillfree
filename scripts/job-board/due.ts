import { keyOf, type Held, type OnBoard } from './collect';

/*
 * Which boards a run reads, and in what order. Most employers have no software jobs, and there are
 * too many of them to ask every few hours at a pace their boards can take.
 */

/** How long a board with no software jobs is left before it's read again: daily, whatever the hour. */
const QUIET_FOR = 20 * 60 * 60 * 1000;

/**
 * The employers to ask now: those with software jobs, then the rest, each from the longest unread.
 * A run that's out of time then leaves the ones that matter least, and no board is left for good.
 */
export function dueNow<E extends OnBoard>(
  employers: readonly E[],
  before: ReadonlyMap<string, Held>,
  now: number,
): E[] {
  const last = (employer: E) => before.get(keyOf(employer));
  const readAt = (employer: E) => last(employer)?.readAt ?? 0;
  const hasJobs = (employer: E) => (last(employer)?.jobs.length ?? 0) > 0;
  return employers
    .filter((employer) => hasJobs(employer) || now - readAt(employer) >= QUIET_FOR)
    .sort((a, b) => Number(hasJobs(b)) - Number(hasJobs(a)) || readAt(a) - readAt(b));
}
