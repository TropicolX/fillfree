import type { FitAgainst } from '../../jobs/fit/against';
import type { Job } from '../../jobs/job';
import { logger } from '../../lib/logger';
import { type AskedJobs, JobsHere, type TableHere } from './asked-jobs';
import { type FitInUse, FitScores, type PostingsOf } from './fit-scores';
import { type EveryJob, feedAlone } from './job-board';

/*
 * Reads every job there is, for the Jobs page to ask of (`AskedJobs`): the ones the feed kept, and
 * the job board's in the countries they chose.
 */

/** The jobs that others take the place of. */
type Before = Pick<AskedJobs, 'read' | 'hasOrder'>;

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
  before?: (() => Before | undefined | Promise<Before | undefined>) | undefined;
  /** Whether the fits that aren't here have been asked for, so there's nothing more to wait for. */
  lastly?: boolean | undefined;
}

export type ReadJobs = (as: ReadAs) => Promise<AskedJobs>;

/** The kept jobs with the job board's beside them, as they were at a moment. */
export interface WithBoard {
  every: EveryJob;
  /** The board's own. */
  over: TableHere;
  /** How many jobs the board has now that aren't among the ones listed. */
  newBeside: (listed: readonly Job[]) => Promise<number>;
}

/** Has the job board's jobs put beside the kept ones, with the fits against a profile. */
export type ReadBoard = (
  kept: readonly Job[],
  against: FitAgainst | undefined,
) => Promise<WithBoard>;

export function jobsReader({
  jobs,
  board,
  postings,
}: {
  /** Every job the feed kept, the newest first. */
  jobs: () => Promise<Job[]>;
  board?: ReadBoard | undefined;
  /** Each job's posting as kept, for its fit. */
  postings: PostingsOf;
}): ReadJobs {
  /** The scores by each fit, so the ones worked out in a look are kept for the rest of it. */
  const worked = new WeakMap<FitInUse, FitScores>();
  const scoresBy = (fit: FitInUse): FitScores => {
    const scores = worked.get(fit) ?? new FitScores(fit.of, postings);
    worked.set(fit, scores);
    return scores;
  };
  return async ({ since, fit, before, lastly }) => {
    const kept = await jobs();
    // The feed's are still listed where the board's can't be read.
    const read = await board?.(kept, fit?.against).catch((error: unknown) => {
      logger.warn('Jobs: the job board couldn’t be read', error);
      return undefined;
    });
    const every = read?.every ?? feedAlone(kept);
    const last = await before?.();
    return new JobsHere(
      { ...every, ...(lastly === true && { lacksFits: false, lacksFitsElsewhere: false }) },
      {
        look: last?.read.look ?? { feed: since, ...every.seenAt },
        readAt: Date.now(),
        scores: fit && scoresBy(fit),
        ...read,
      },
      last,
    );
  };
}
