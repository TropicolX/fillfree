import type { Job } from '../../jobs/job';

/**
 * Jobs with the best fit first: the highest score first, those with equal ones in the order
 * given (newest first, as the list is read), and jobs with no score last, in that order too.
 */
export function byFit<T extends Pick<Job, 'id'>>(
  jobs: readonly T[],
  scoreOf: (id: string) => number | undefined,
): T[] {
  return jobs
    .map((job, at) => ({ job, at, score: scoreOf(job.id) ?? -1 }))
    .sort((one, other) => other.score - one.score || one.at - other.at)
    .map(({ job }) => job);
}
