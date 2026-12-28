import { careersPage } from '../boards/careers';
import { himalayasPage } from '../boards/himalayas';
import { newGradPage } from '../boards/new-grad';
import { startupJobsId, startupJobsPage } from '../boards/startup-jobs';
import { pageOf } from '../feed/employer-board';
import type { PostingAsks } from '../jobs/fit/asks';
import { boardId, canBeOne, foundOnBoard, type Job, listedKey, LONGEST_WORDS } from '../jobs/job';
import { companyKey, matchOf } from '../jobs/match';
import { asksIn, type BoardFile, type FiledJob, jobsIn } from './file';
import type { BoardEmployer, BoardFacts } from './job';
import { isLeftOut } from './places';

/*
 * The board's jobs as the Jobs page lists them, beside the ones kept in the browser. None is kept
 * until it's opened, applied to or saved: until then it's drawn from its file, by a name of its own.
 */

/** What the board says of a job, what its posting asks for, and its employer's licences. */
export type Said = BoardFacts & Pick<FiledJob, 'years' | 'languages' | 'licensed'>;

/** A job as the page lists it: where the board has it too, with what the board says of it. */
export interface ListedJob extends Job {
  said?: Said;
}

/** A job the page has from the board alone. */
export interface OnBoard extends ListedJob, Pick<FiledJob, 'foundAt'> {
  onBoard: true;
  said: Said;
}

export const isOnBoard = (job: Job): job is OnBoard => 'onBoard' in job;

/**
 * As the feed names a job from the same employer's board, so one in both is known as one. One on
 * Startup Jobs goes by its number, as its feed and its API write its address differently.
 */
export const sourceOf = ({ board, name }: BoardEmployer, job: string) => ({
  source: board,
  sourceId: board === 'startup-jobs' ? (startupJobsId(job) ?? job) : `${name}/${job}`,
});

/** A job's own page on its board, or its employer's where a list only links to that. */
function listingOf({ board, ...employer }: BoardEmployer, job: string): string {
  if (board === 'himalayas') return himalayasPage(employer.name, job);
  if (board === 'new-grad') return newGradPage(job);
  if (board === 'startup-jobs') return startupJobsPage(job);
  if (board === 'careers') return careersPage(employer.name, job);
  return pageOf({ board, ...employer }, job);
}

/** What the board says of a job. */
export const factsOf = (filed: FiledJob): Said => {
  const { countries, regions, remote, visa, relocation, years, languages, licensed } = filed;
  return {
    ...{ countries, regions, remote },
    ...(visa !== undefined && { visa }),
    ...(relocation !== undefined && { relocation }),
    ...(years !== undefined && { years }),
    ...(languages !== undefined && { languages }),
    ...(licensed !== undefined && { licensed }),
  };
};

/** A job in the board's files as the page lists it. */
export function listedFrom(filed: FiledJob): OnBoard {
  const { employer, job, title, places, postedAt = 0, workplace, pay, foundAt } = filed;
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
    listing: listingOf(employer, job),
    ...(postedAt > 0 && { postedAt }),
    ...(workplace !== undefined && { workplace }),
    ...(pay !== undefined && { pay }),
    ...(foundAt !== undefined && { foundAt }),
    onBoard: true,
    said: factsOf(filed),
    application: { state: 'unknown' },
    alsoOn: [],
    // For finding it again once it's kept, which works it out then.
    match: '',
    listed: [key],
  };
}

/**
 * The board's jobs that they've kept from another source: the ones that would be joined to one kept
 * (`JobsRepository.join`). None where there are two it could be, as a job shown twice only repeats
 * it, and one taken for another is hidden.
 */
export function keptElsewhere(jobs: readonly OnBoard[], kept: readonly Job[]): OnBoard[] {
  // One with no company is never known as another (`matchOf`), nor is one of the board's not kept.
  const named = kept.filter(({ match }) => match !== '');
  const byMatch = Map.groupBy(named, ({ match }) => match);
  // Working out a title's key for every job on the board would be slow: few are at these companies.
  const companies = new Set(named.map(({ company }) => companyKey(company)));
  const same = jobs.flatMap((job) => {
    if (!companies.has(companyKey(job.company))) return [];
    const [one, ...more] = (byMatch.get(matchOf(job)) ?? []).filter((each) => canBeOne(each, job));
    return one === undefined || more.length > 0 ? [] : [{ one, job }];
  });
  const once = [...Map.groupBy(same, ({ one }) => one).values()].filter(({ length }) => length < 2);
  return once.flat().map(({ job }) => job);
}

/** The board's jobs, beside the ones kept. */
export interface ListedOnBoard {
  /** Those not kept already, each once: one in two countries is in the file of each. */
  jobs: OnBoard[];
  /** Those they've kept from another source, and not from the board, to be joined to that one. */
  elsewhere: OnBoard[];
  /** The kept ones that are listed, those on the board with what it says of them. */
  kept: ListedJob[];
  /**
   * The kept ones that were found on the board and aren't in these files now, so aren't listed: taken
   * down since, or somewhere that's no longer chosen. None while a file is still to come, as they
   * could be in it.
   */
  unlisted: ReadonlySet<Job>;
  /** What a job on the board asks, kept or not, by any listing it's kept as. */
  asks: (job: Pick<Job, 'listed'>) => PostingAsks | undefined;
}

/**
 * The jobs in the files of the places chosen, each its file or `undefined` where that hasn't come,
 * beside the ones kept already, less those only in places left `out` of everywhere.
 */
export function listedOnBoard(
  files: readonly (BoardFile | undefined)[],
  kept: readonly Job[],
  out: ReadonlySet<string> = new Set(),
): ListedOnBoard {
  const mine = new Set(kept.flatMap((job) => job.listed));
  /** What the board says of each kept one it has, by its name there. */
  const said = new Map<string, Said>();
  const from = new Map<string, () => PostingAsks | undefined>();
  const found = files.flatMap((file) => {
    if (file === undefined) return [];
    const asks = asksIn(file);
    return jobsIn(file).flatMap((filed) => {
      if (isLeftOut(filed, out)) return [];
      const key = listedKey(sourceOf(filed.employer, filed.job));
      const id = boardId(key);
      const again = from.has(id);
      from.set(id, () => asks(filed.at));
      if (again) return [];
      if (!mine.has(key)) return [listedFrom(filed)];
      said.set(key, factsOf(filed));
      return [];
    });
  });
  const whole = files.every((file) => file !== undefined);
  // A listing in a file still to come could be the one too.
  const elsewhere = whole ? keptElsewhere(found, kept) : [];
  const known = new Set(elsewhere);
  const isThere = (job: Job) => job.listed.some((key) => from.has(boardId(key)));
  const unlisted = new Set(whole ? kept.filter((job) => foundOnBoard(job) && !isThere(job)) : []);
  return {
    jobs: known.size === 0 ? found : found.filter((job) => !known.has(job)),
    elsewhere,
    kept: kept.flatMap((job) => {
      if (unlisted.has(job)) return [];
      const facts = job.listed.map((key) => said.get(key)).find((one) => one !== undefined);
      return [facts === undefined ? job : { ...job, said: facts }];
    }),
    unlisted,
    asks: ({ listed: its }) =>
      its.map((key) => from.get(boardId(key))?.()).find((one) => one !== undefined),
  };
}

/** Jobs with the newest first, the order the page reads them in. */
export const newestFirst = (jobs: readonly Job[]): Job[] =>
  jobs.toSorted((one, other) => other.createdAt - one.createdAt);
