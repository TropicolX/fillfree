import { asksOf, type PostingAsks } from '../../jobs/fit/asks';
import type { KeptPosting } from '../../jobs/postings';
import { logger } from '../../lib/logger';
import type { FitInUse, PostingsOf } from '../feed/fit-scores';
import type { NewJob } from './new-jobs';

/** What a job's posting asks for, and the job and posting that's from. */
interface Worked {
  from: string;
  asks: PostingAsks | undefined;
}

/** How many postings are worked out before the page has a turn, so the panel opens smoothly. */
const AT_A_TIME = 10;

const aTurn = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

const fromOf = ({ title, company, place }: NewJob, posting: KeptPosting | undefined) =>
  JSON.stringify([title, company, place, posting?.from, posting?.stamp]);

/**
 * The fit scores of jobs, by their ids, against the profile in use, as the Jobs page works them
 * out: a job with no posting, or one that gives too little to measure, has none; none at all with
 * no profile to measure. What a posting asks, which is most of the work, is kept while the jobs
 * are, so reading them all again for each job a refresh keeps costs little.
 */
export function newJobFits({
  fitInUse,
  postingsOf,
}: {
  /** The fit against the profile in use; none where there's no profile to measure. */
  fitInUse: () => Promise<FitInUse | undefined>;
  postingsOf: PostingsOf;
}) {
  const worked = new Map<string, Worked>();
  return async (jobs: readonly NewJob[]): Promise<ReadonlyMap<string, number> | undefined> => {
    if (jobs.length === 0) return undefined;
    // Everything is read before anything is worked out, so a live read knows all it's read from.
    const [fit, postings] = await Promise.all([fitInUse(), postingsOf(jobs.map(({ id }) => id))]);
    if (fit === undefined) return undefined;
    const scores = new Map<string, number>();
    let fresh = 0;
    for (const [at, job] of jobs.entries()) {
      const posting = postings[at];
      const from = fromOf(job, posting);
      // One posting that can't be measured leaves that job without a score, not the rest.
      try {
        if (worked.get(job.id)?.from !== from) {
          worked.set(job.id, { from, asks: undefined });
          if (posting !== undefined && posting.parts.length > 0) {
            fresh += 1;
            if (fresh % AT_A_TIME === 0) await aTurn();
            worked.set(job.id, { from, asks: asksOf(job, posting.parts) });
          }
        }
        const asks = worked.get(job.id)?.asks;
        const score = asks === undefined ? undefined : fit.of(asks)?.score;
        if (score !== undefined) scores.set(job.id, score);
      } catch (error) {
        logger.warn('Side panel: a new job’s fit wasn’t worked out', error);
      }
    }
    const here = new Set(jobs.map(({ id }) => id));
    for (const id of worked.keys()) if (!here.has(id)) worked.delete(id);
    return scores;
  };
}
