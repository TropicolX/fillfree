import type { Job } from '../../jobs/job';

/** A company's name as two of its jobs are matched on: spaces round it and case aside. */
const nameOf = (company: string) => company.trim().toLocaleLowerCase();

/**
 * The feed's other jobs at the company of the job with this id, newest first: none where it
 * names no company, or isn't in the feed.
 */
export function atCompanyOf(jobs: readonly Job[], id: string): readonly Job[] {
  const job = jobs.find((each) => each.id === id);
  const company = job === undefined ? '' : nameOf(job.company);
  if (company === '') return [];
  return jobs
    .filter((each) => each.id !== id && nameOf(each.company) === company)
    .toSorted((a, b) => b.createdAt - a.createdAt);
}
