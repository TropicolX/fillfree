import { type Employer, pageOf } from '../feed/employer-board';
import type { PostingAsks } from '../jobs/fit/asks';
import { boardId, foundOnBoard, type Job, listedKey, LONGEST_WORDS } from '../jobs/job';
import { asksIn, type BoardFile, type FiledJob, jobsIn } from './file';
import type { Where } from './job';

/*
 * The board's jobs as the Jobs page lists them, beside the ones kept in the browser. None is kept
 * until it's opened, applied to or saved: until then it's drawn from its file, by a name of its own.
 */

/** A job on the board, as the page lists it. */
export interface OnBoard extends Job, Pick<FiledJob, 'foundAt' | 'visa' | 'relocation'> {
  /** Where it can be done, beyond its places' own words and its countries. */
  where: Pick<Where, 'regions' | 'remote'>;
}

export const isOnBoard = (job: Job): job is OnBoard => 'where' in job;

/** As the feed names a job from the same employer's board, so one in both is known as one. */
const sourceOf = ({ board, name }: Employer, job: string) => ({
  source: board,
  sourceId: `${name}/${job}`,
});

function listed(filed: FiledJob): OnBoard {
  const { employer, job, title, places, postedAt = 0, workplace, pay } = filed;
  const { foundAt, visa, relocation } = filed;
  const source = sourceOf(employer, job);
  const key = listedKey(source);
  return {
    ...source,
    id: boardId(key),
    // Where it goes among the others, the newest first: many are found long after they're posted.
    createdAt: postedAt,
    updatedAt: postedAt,
    title,
    company: employer.company,
    place: places.join('; ').slice(0, LONGEST_WORDS),
    listing: pageOf(employer, job),
    ...(postedAt > 0 && { postedAt }),
    ...(workplace !== undefined && { workplace }),
    ...(pay !== undefined && { pay }),
    ...(foundAt !== undefined && { foundAt }),
    ...(visa !== undefined && { visa }),
    ...(relocation !== undefined && { relocation }),
    countries: filed.countries,
    where: { regions: filed.regions, remote: filed.remote },
    application: { state: 'unknown' },
    alsoOn: [],
    // For finding it again once it's kept, which works it out then.
    match: '',
    listed: [key],
  };
}

/** The board's jobs, beside the ones kept. */
export interface ListedOnBoard {
  /** Those not kept already, each once: one in two countries is in the file of each. */
  jobs: OnBoard[];
  /**
   * The kept ones that were found on the board and aren't in these files now, so aren't listed: taken
   * down since, or somewhere that's no longer chosen. None while a file is still to come, as they
   * could be in it.
   */
  unlisted: ReadonlySet<Job>;
  /** What each on the board asks, by its id there, kept or not. */
  asks: (id: string) => PostingAsks | undefined;
}

/**
 * The jobs in the files of the places chosen, each its file or `undefined` where that hasn't come,
 * beside the ones kept already.
 */
export function listedOnBoard(
  files: readonly (BoardFile | undefined)[],
  kept: readonly Job[],
): ListedOnBoard {
  const seen = new Set(kept.flatMap((job) => job.listed));
  const from = new Map<string, () => PostingAsks | undefined>();
  const jobs = files.flatMap((file) => {
    if (file === undefined) return [];
    const asks = asksIn(file);
    return jobsIn(file).flatMap((filed) => {
      const key = listedKey(sourceOf(filed.employer, filed.job));
      from.set(boardId(key), () => asks(filed.at));
      if (seen.has(key)) return [];
      seen.add(key);
      return [listed(filed)];
    });
  });
  const whole = files.every((file) => file !== undefined);
  const isThere = (job: Job) => job.listed.some((key) => from.has(boardId(key)));
  return {
    jobs,
    unlisted: new Set(whole ? kept.filter((job) => foundOnBoard(job) && !isThere(job)) : []),
    asks: (id) => from.get(id)?.(),
  };
}

/** Jobs with the newest first, the order the page reads them in. */
export const newestFirst = (jobs: readonly Job[]): Job[] =>
  jobs.toSorted((one, other) => other.createdAt - one.createdAt);
