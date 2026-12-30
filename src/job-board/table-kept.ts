import { foundOnBoard, isKeptAs, type Job, listedKey, withListings } from '../jobs/job';
import { companyKey } from '../jobs/match';
import {
  factsOf,
  keptElsewhere,
  listedFrom,
  sourceOf,
  type ListedJob,
  type OnBoard,
} from './listed';
import type { BoardTable, FiledJob } from './table';

/*
 * The jobs kept in the browser beside a table of the board's: which of them the board has too, so
 * each is listed once, as the one they kept.
 */

/** Where in a table the jobs with these listings are, each by its listing's name (`listedKey`). */
export function placesOf(
  { employers, jobs, length, onOthers }: BoardTable,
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
  for (const [at, others] of onOthers()) {
    for (const { job, ...there } of others) {
      const name = listedKey(sourceOf(there, job));
      if (wanted.has(name)) places.set(name, at);
    }
  }
  for (let at = 0; at < length; at += 1) {
    const its = jobs.employer[at] ?? 0;
    const employer = employers[its];
    if (could[its] !== true || employer === undefined) continue;
    const name = listedKey(sourceOf(employer, jobs.job[at] ?? ''));
    if (wanted.has(name)) places.set(name, at);
  }
  return places;
}

/** What a table has of the board's jobs. */
export interface Has {
  /** Whether they're all here: until then one that isn't in it could be still to come. */
  isWhole: boolean;
  /** Whether each of its jobs is where someone looks (`THERE`): none where every one is. */
  there?: Uint8Array | undefined;
}

/**
 * Where each of a table's jobs is: in the places someone looks in, or in others, where only a search
 * that says where finds it. It's 0 for one that isn't listed at all.
 */
export const THERE = 1;
export const AWAY = 2;

/** The kept jobs, beside a table of the board's. */
export interface KeptBeside {
  /** Those that are listed, each the board has with what it says of them. */
  kept: ListedJob[];
  /** The same, of the ones found on the board that are in other places than someone looks in. */
  away: ListedJob[];
  /** Where in the table each of the kept ones it has is, by their ids. */
  places: ReadonlyMap<string, number>;
  /** The places in the table of the jobs that are one of the kept, and so aren't listed again. */
  same: ReadonlySet<number>;
  /** The kept ones that were found on the board and aren't there now, so aren't listed. */
  unlisted: ReadonlySet<Job>;
  /**
   * The board's jobs to be joined to the kept: those it has on more boards than they're kept as on,
   * and the ones, in the places someone looks in, that they've kept from another source alone.
   */
  toJoin: () => OnBoard[];
}

/** The kept jobs beside a table. */
export function keptBeside(
  table: BoardTable,
  kept: readonly Job[],
  { isWhole, there }: Has,
): KeptBeside {
  const names = new Set(kept.flatMap(({ listed }) => listed));
  const byName = placesOf(table, names);
  /** Where in the table a kept job is, by every listing it's kept as. */
  const placesIn = (job: Job): number[] => {
    const its = new Set(job.listed.flatMap((name) => byName.get(name) ?? []));
    return [...its].filter((at) => {
      const filed = table.jobAt(at);
      return filed !== undefined && isKeptAs(job, listedFrom(filed));
    });
  };
  const same = new Set<number>();
  const places = new Map<string, number>();
  const unlisted = new Set<Job>();
  const away: ListedJob[] = [];
  /** The board's that it has on more boards than any is kept as on. */
  const onMore: OnBoard[] = [];
  /** A kept job with what the board says of it, and each board it's on. */
  const besideBoard = (job: Job, filed: FiledJob): ListedJob => {
    const its = listedFrom(filed);
    const { source, sourceId, listing, alsoOn } = its;
    // Two can be kept that the board has as one now. Each listing stays the one's that has it, and
    // any more are for the one that's kept as the board's own (`JobsRepository.join`).
    const own = listedKey(its);
    const isIts = job.listed.includes(own) || !names.has(own);
    const more = [{ source, sourceId, listing }, ...alsoOn].filter(
      (one) => isIts && !names.has(listedKey(one)),
    );
    const listed = withListings(job, more);
    for (const name of listed.listed) names.add(name);
    if (listed.alsoOn.length > job.alsoOn.length) onMore.push(its);
    return { ...listed, said: factsOf(filed) };
  };
  /** The kept ones as they're listed, whether or not they are. */
  const beside: ListedJob[] = [];
  const listed = kept.flatMap((job): ListedJob[] => {
    const its = placesIn(job);
    const whereIs = (one: number) => (there === undefined ? THERE : there[one]);
    // Of two listings that are here, what's said of the one where they look.
    const at =
      its.find((one) => whereIs(one) === THERE) ??
      its.find((one) => whereIs(one) === AWAY) ??
      its[0];
    for (const one of its) same.add(one);
    if (at !== undefined) places.set(job.id, at);
    const filed = at === undefined ? undefined : table.jobAt(at);
    const listed = filed === undefined ? job : besideBoard(job, filed);
    beside.push(listed);
    if (!foundOnBoard(job)) return [listed];
    const is = at === undefined ? Number(!isWhole) : whereIs(at);
    if (is === THERE) return [listed];
    if (is === AWAY) away.push(listed);
    else unlisted.add(job);
    return [];
  });
  return {
    ...{ kept: listed, away, places, same, unlisted },
    // With every board the table has them on, as no job is one with another of the same board's.
    toJoin: () => [
      ...onMore,
      ...(isWhole ? keptElsewhere(atTheirCompanies(table, kept, same, there), beside) : []),
    ],
  };
}

/**
 * A table's jobs at the companies the kept ones are at, in the places someone looks in, less those
 * that are one of them.
 */
function atTheirCompanies(
  { employers, jobs, length, jobAt }: BoardTable,
  kept: readonly Job[],
  same: ReadonlySet<number>,
  there: Uint8Array | undefined,
): OnBoard[] {
  const companies = new Set(kept.map(({ company }) => companyKey(company)));
  const could = employers.map(
    (employer) => employer !== undefined && companies.has(companyKey(employer.company)),
  );
  const found: OnBoard[] = [];
  for (let at = 0; at < length; at += 1) {
    if (could[jobs.employer[at] ?? 0] !== true || same.has(at)) continue;
    if (there !== undefined && there[at] !== THERE) continue;
    const job = jobAt(at);
    if (job !== undefined) found.push(listedFrom(job));
  }
  return found;
}
