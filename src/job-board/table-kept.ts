import { foundOnBoard, type Job, listedKey } from '../jobs/job';
import { companyKey } from '../jobs/match';
import {
  factsOf,
  keptElsewhere,
  listedFrom,
  sourceOf,
  type ListedJob,
  type OnBoard,
} from './listed';
import type { BoardTable } from './table';

/*
 * The jobs kept in the browser beside a table of the board's: which of them the board has too, so
 * each is listed once, as the one they kept.
 */

/** Where in a table the jobs with these listings are, each by its listing's name (`listedKey`). */
export function placesOf(
  { employers, jobs, length }: BoardTable,
  listings: Iterable<string>,
): Map<string, number> {
  const wanted = new Set(listings);
  // A name starts with its employer's, so only the jobs of those with some of them are looked at.
  const starts = new Set<string>();
  for (const name of wanted) {
    for (const end of ['|', '/']) starts.add(name.slice(0, name.indexOf(end) + 1));
  }
  const could = employers.map(
    (employer) => employer !== undefined && starts.has(listedKey(sourceOf(employer, ''))),
  );
  const places = new Map<string, number>();
  for (let at = 0; at < length; at += 1) {
    const its = jobs.employer[at] ?? 0;
    const employer = employers[its];
    if (could[its] !== true || employer === undefined) continue;
    const name = listedKey(sourceOf(employer, jobs.job[at] ?? ''));
    if (wanted.has(name)) places.set(name, at);
  }
  return places;
}

/** The kept jobs, beside a table of the board's. */
export interface KeptBeside {
  /** Those that are listed, each the board has with what it says of them. */
  kept: ListedJob[];
  /** The places in the table of the jobs that are one of those, and so aren't listed again. */
  same: ReadonlySet<number>;
  /**
   * The kept ones that were found on the board and aren't in the table, so aren't listed: taken
   * down since. None while some of the board's jobs are still to come, as they could be among them.
   */
  unlisted: ReadonlySet<Job>;
  /** The board's jobs that they've kept from another source alone, to be joined to that one. */
  elsewhere: OnBoard[];
}

/** The kept jobs beside a table that has the `whole` of the board's, or a part of them. */
export function keptBeside(table: BoardTable, kept: readonly Job[], isWhole: boolean): KeptBeside {
  const places = placesOf(
    table,
    kept.flatMap(({ listed }) => listed),
  );
  const said = (job: Job) => {
    const at = job.listed.map((name) => places.get(name)).find((one) => one !== undefined);
    const filed = at === undefined ? undefined : table.jobAt(at);
    return filed && factsOf(filed);
  };
  const isThere = ({ listed }: Job) => listed.some((name) => places.has(name));
  const unlisted = new Set(isWhole ? kept.filter((job) => foundOnBoard(job) && !isThere(job)) : []);
  const same = new Set(places.values());
  return {
    kept: kept.flatMap((job) => {
      if (unlisted.has(job)) return [];
      const facts = said(job);
      return [facts === undefined ? job : { ...job, said: facts }];
    }),
    same,
    unlisted,
    elsewhere: isWhole ? keptElsewhere(atTheirCompanies(table, kept, same), kept) : [],
  };
}

/** A table's jobs at the companies the kept ones are at, less those that are one of them. */
function atTheirCompanies(
  { employers, jobs, length, jobAt }: BoardTable,
  kept: readonly Job[],
  same: ReadonlySet<number>,
): OnBoard[] {
  const companies = new Set(kept.map(({ company }) => companyKey(company)));
  const could = employers.map(
    (employer) => employer !== undefined && companies.has(companyKey(employer.company)),
  );
  const found: OnBoard[] = [];
  for (let at = 0; at < length; at += 1) {
    if (could[jobs.employer[at] ?? 0] !== true || same.has(at)) continue;
    const job = jobAt(at);
    if (job !== undefined) found.push(listedFrom(job));
  }
  return found;
}
