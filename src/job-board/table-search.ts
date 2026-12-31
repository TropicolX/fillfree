import { checksOf, roleWords, type AskedSearch, type Checks, type Level } from '../jobs/search';
import { sameTitle } from '../jobs/same-title';
import { once } from '../lib/once';
import { listedFrom, type ListedJob } from './listed';
import type { BoardTable } from './table';
import { levelKept, saidByTitles } from './table-levels';
import { type Saying, sayingIn, wordsIn } from './table-words';

/*
 * The Jobs page's search over a table of the board's jobs. A filter reads only a few things of a job,
 * and most jobs say those the same as many others: so each is asked of one job of every kind there is,
 * and goes for all of that kind. So a table is searched by the same rules as a list of jobs is, only
 * not job by job. The words of a role are looked for among those of the titles and the companies.
 */

/** A table's jobs by one thing a filter reads of them. */
interface Kinds {
  /** Which kind each job is. */
  of: Uint32Array;
  /** One job of each. */
  one: readonly ListedJob[];
}

/** What a filter reads that many jobs say the same: not their titles. */
type Thing = Exclude<keyof Checks, 'role' | 'title'>;
/** What a filter reads of a job: any two with the same are found by it alike. */
type Reads = Record<Thing, (at: number) => number | string>;

const readsOf = (
  { jobs, employers, isLicensedAt, wheres, length, onOthers }: BoardTable,
  levels: () => ArrayLike<number>,
): Reads => {
  const read = (column: Uint32Array, at: number) => column[at] ?? 0;
  const boardOf = (at: number) => employers[read(jobs.employer, at)]?.board ?? '';
  /** 1 for each job that's on another board too: a look at a list is quicker than one in a map. */
  const isOnOthers = once(() => {
    const is = new Uint8Array(length);
    for (const at of onOthers().keys()) is[at] = 1;
    return is;
  });
  /** The other boards a job is on: none for nearly all of them. */
  const othersOf = (at: number): readonly string[] | undefined =>
    isOnOthers()[at] === 1
      ? onOthers()
          .get(at)
          ?.map(({ board }) => board)
      : undefined;
  return {
    place: (at) =>
      (read(jobs.place, at) * wheres.length + read(jobs.where, at)) * 4 + read(jobs.workplace, at),
    level: (at): Level => {
      const years = read(jobs.years, at);
      const isOnTheList = boardOf(at) === 'new-grad' || othersOf(at)?.includes('new-grad') === true;
      return levelKept(levels()[at], years === 0 ? undefined : years - 1, isOnTheList);
    },
    moving: (at) => (read(jobs.visa, at) * 2 + read(jobs.moves, at)) * 2 + Number(isLicensedAt(at)),
    languages: (at) => read(jobs.language, at),
    pay: (at) => read(jobs.pay, at),
    company: (at) => read(jobs.employer, at),
    foundOn: (at) => {
      const others = othersOf(at);
      return others === undefined ? boardOf(at) : [boardOf(at), ...others].join();
    },
    posted: (at) => read(jobs.posted, at),
  };
};

/** One of a kind of job, by one thing a filter reads, and how many jobs of that kind there are. */
export interface OfItsKind {
  job: ListedJob;
  count: number;
}

export interface TableSearch {
  /** 1 for each of the table's jobs that a search finds, by its place there, and 0 for the rest. */
  find: (search: AskedSearch, now: number) => Uint8Array;
  /** The kinds there are, by one thing a filter reads, among the jobs with 1 at their place. */
  kindsAmong: (thing: Thing, among: Uint8Array) => OfItsKind[];
}

/**
 * Searches a table, and says what kinds of job it has. `saying`, and what its titles say of `levels`,
 * are of the same table's jobs.
 */
export function searchTable(
  table: BoardTable,
  saying: Saying = sayingIn(table, wordsIn(table)),
  levels = (): ArrayLike<number> => saidByTitles(table.jobs.title),
): TableSearch {
  const { length, jobs, employers } = table;
  const reads = readsOf(table, once(levels));
  /** The jobs this copy knows the board of: no search finds the others. */
  const known = Uint8Array.from({ length }, (_, at) =>
    Number(employers[jobs.employer[at] ?? 0] !== undefined),
  );

  // Each worked out once, for the first search that asks.
  const kinds: Partial<Record<Thing, Kinds>> = {};
  const kindsBy = (thing: Thing): Kinds => (kinds[thing] ??= sorted(thing));
  const sorted = (thing: Thing): Kinds => {
    const readIt = reads[thing];
    const places = new Map<number | string, number>();
    const of = new Uint32Array(length);
    const one: ListedJob[] = [];
    for (let at = 0; at < length; at += 1) {
      const said = readIt(at);
      let kind = places.get(said);
      if (kind === undefined) {
        const job = table.jobAt(at);
        if (job === undefined) continue;
        kind = one.push(listedFrom(job)) - 1;
        places.set(said, kind);
      }
      of[at] = kind;
    }
    return { of, one };
  };

  const find: TableSearch['find'] = (search, now) => {
    const found = known.slice();
    for (const word of roleWords(search)) {
      const has = saying(word);
      for (let at = 0; at < length; at += 1) found[at] = (found[at] ?? 0) & (has[at] ?? 0);
    }
    const { role: _, title, ...checks } = checksOf(search, now);
    for (const [name, isRight] of Object.entries(checks)) {
      const thing = name as Thing;
      const { of, one } = kindsBy(thing);
      const right = Uint8Array.from(one, (job) => Number(isRight(job)));
      for (let at = 0; at < length; at += 1)
        found[at] = (found[at] ?? 0) & (right[of[at] ?? 0] ?? 0);
    }
    // Last, as it's asked of each job there still is.
    if (title !== undefined && search.title !== undefined) {
      const asked = sameTitle(search.title);
      for (let at = 0; at < length; at += 1)
        if (found[at] === 1 && sameTitle(jobs.title[at] ?? '') !== asked) found[at] = 0;
    }
    return found;
  };
  const kindsAmong: TableSearch['kindsAmong'] = (thing, among) => {
    const { of, one } = kindsBy(thing);
    const counts = one.map(() => 0);
    for (let at = 0; at < length; at += 1) {
      const kind = of[at] ?? 0;
      if (among[at] === 1) counts[kind] = (counts[kind] ?? 0) + 1;
    }
    const some = one.map((job, kind) => ({ job, count: counts[kind] ?? 0 }));
    return some.filter(({ count }) => count > 0);
  };
  return { find, kindsAmong };
}
