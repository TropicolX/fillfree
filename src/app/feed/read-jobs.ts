import type { Job } from '../../jobs/job';
import { logger } from '../../lib/logger';
import { type AskedJobs, JobsHere } from './asked-jobs';
import { type BoardFits, type FitInUse, FitScores, type PostingsOf } from './fit-scores';
import { type BoardRead, feedAlone } from './job-board';

/*
 * Reads every job there is, for the Jobs page to ask of (`AskedJobs`): the ones the feed kept, and
 * the job board's in the countries they chose.
 */

/** What the jobs are read for. */
export interface ReadAs {
  /** When they'd last looked at the feed, before this look. */
  since: number;
  /** The fit against the profile in use, once a look: none where there's no profile. */
  fit?: FitInUse | undefined;
  /**
   * Gives the ones shown now, where these take their place in the same look: what's new is still what
   * came since the one before it, and the list goes on in the order by fit it has. Asked once these
   * are read, as others can be shown while they are.
   */
  before?: (() => Pick<AskedJobs, 'read' | 'hasOrder'> | undefined) | undefined;
}

export type ReadJobs = (as: ReadAs) => Promise<AskedJobs>;

/** The scores by each fit, so the ones worked out in a look are kept for the rest of it. */
export function scoresBy(postings: PostingsOf, board?: BoardFits): (fit: FitInUse) => FitScores {
  const worked = new WeakMap<FitInUse, FitScores>();
  return (fit) => {
    const scores = worked.get(fit) ?? new FitScores(fit.of, postings, board);
    worked.set(fit, scores);
    return scores;
  };
}

export function jobsReader({
  jobs,
  board,
  postings,
}: {
  /** Every job the feed kept, the newest first. */
  jobs: () => Promise<Job[]>;
  board?: BoardRead | undefined;
  /** Each job's posting as kept, for its fit. */
  postings: PostingsOf;
}): ReadJobs {
  const scoresOf = scoresBy(postings, board);
  return async ({ since, fit, before }) => {
    const kept = await jobs();
    // The feed's are still listed where the board's can't be read.
    const every =
      (await board?.read(kept).catch((error: unknown) => {
        logger.warn('Jobs: the job board couldn’t be read', error);
        return undefined;
      })) ?? feedAlone(kept);
    const last = before?.();
    return new JobsHere(
      every,
      {
        look: last?.read.look ?? { feed: since, ...every.seenAt },
        readAt: Date.now(),
        scores: fit && scoresOf(fit),
        board,
      },
      last,
    );
  };
}
