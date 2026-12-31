import { careersPage } from '../boards/careers';
import { himalayasPage } from '../boards/himalayas';
import { newGradPage } from '../boards/new-grad';
import { startupJobsId, startupJobsPage } from '../boards/startup-jobs';
import { workAtAStartupPage } from '../boards/work-at-a-startup';
import { pageOf } from '../feed/employer-board';
import { boardId, canBeOne, type Job, listedKey, LONGEST_WORDS } from '../jobs/job';
import { companyKey, matchOf } from '../jobs/match';
import type { FiledJob } from './table';
import type { BoardEmployer, BoardFacts } from './job';

/*
 * The board's jobs as the Jobs page lists them, beside the ones kept in the browser. None is kept
 * until it's opened, applied to or saved: until then it's drawn from its table, by a name of its own.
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
export const sourceOf = ({ board, name }: Pick<BoardEmployer, 'board' | 'name'>, job: string) => ({
  source: board,
  sourceId: board === 'startup-jobs' ? (startupJobsId(job) ?? job) : `${name}/${job}`,
});

/** A job's own page on its board, or its employer's where a list only links to that. */
function listingOf({ board, ...employer }: BoardEmployer, job: string): string {
  if (board === 'himalayas') return himalayasPage(employer.name, job);
  if (board === 'new-grad') return newGradPage(job);
  if (board === 'startup-jobs') return startupJobsPage(job);
  if (board === 'work-at-a-startup') return workAtAStartupPage(job);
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

/** A job's place in one line, as the page has it. */
export const placeIn = (places: readonly string[]): string =>
  places.join('; ').slice(0, LONGEST_WORDS);

/** A job of the board's as the page lists it. */
export function listedFrom(filed: FiledJob): OnBoard {
  const { employer, job, title, places, postedAt = 0, workplace, pay, foundAt, also = [] } = filed;
  const source = sourceOf(employer, job);
  const key = listedKey(source);
  const alsoOn = also.map(({ job: its, ...there }) => ({
    ...sourceOf(there, its),
    listing: listingOf({ ...there, company: employer.company }, its),
  }));
  return {
    ...source,
    id: boardId(key),
    // Where it goes among the others, the newest first: many are found long after they're posted.
    createdAt: postedAt,
    updatedAt: postedAt,
    title,
    company: employer.company,
    place: placeIn(places),
    listing: listingOf(employer, job),
    ...(postedAt > 0 && { postedAt }),
    ...(workplace !== undefined && { workplace }),
    ...(pay !== undefined && { pay }),
    ...(foundAt !== undefined && { foundAt }),
    onBoard: true,
    said: factsOf(filed),
    application: { state: 'unknown' },
    alsoOn,
    // For finding it again once it's kept, which works it out then.
    match: '',
    listed: [key, ...alsoOn.map(listedKey)],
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
