import {
  type Asked,
  type AskedSearch,
  type Checks,
  checksOf,
  type Level,
  roleWords,
} from '../jobs/search';
import { companyAsked } from '../jobs/company-asked';
import { sameTitle } from '../jobs/same-title';
import { once } from '../lib/once';
import { listedFrom, type ListedJob, placeIn } from './listed';
import { type BoardTable, HOUR } from './table';
import { levelKept, saidByTitles } from './table-levels';
import { type Saying, sayingIn, WORDS_AT_ONCE, wordsIn } from './table-words';

/*
 * The Jobs page's search over a table of the board's jobs. A filter reads only a few things of a job,
 * and most jobs say those the same as many others: so each is asked of one job of every kind there is,
 * and goes for all of that kind. So a table is searched by the same rules as a list of jobs is, only
 * not job by job. The words of a role are looked for among those of the titles and the companies.
 */

/** A table's jobs by one thing a filter reads of them. */
interface Kinds<Is extends Thing> {
  /** Which kind each job is. */
  of: Uint32Array;
  /** What the filter reads of each. */
  one: readonly Asked[Is][];
}

/** What a filter asks of a table's jobs. */
interface FilterBy<Is extends Thing> {
  /** Worked out once, for the first search that asks. */
  kinds: () => Kinds<Is>;
  /** Takes out those found that the filter doesn't find. */
  narrow: (found: Uint8Array, checks: Checks) => void;
}

/** What a filter reads that many jobs say the same: not their titles, nor who has them. */
type Thing = Exclude<keyof Asked, 'role' | 'title' | 'company'>;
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
    foundOn: (at) => {
      const others = othersOf(at);
      return others === undefined ? boardOf(at) : [boardOf(at), ...others].join();
    },
    posted: (at) => read(jobs.posted, at),
  };
};

/** What a filter reads of a kind of job, and how many jobs of that kind there are. */
export interface OfItsKind<Is extends Thing = Thing> {
  job: Asked[Is];
  count: number;
}

/** What a filter reads of the job at a place, or nothing for one of a board this copy doesn't know. */
type Asks = { [Is in Thing]: (at: number) => Asked[Is] | undefined };

const asksOf = ({ jobs, jobAt, placeAt, payAt }: BoardTable): Asks => {
  const whole = (at: number): ListedJob | undefined => {
    const job = jobAt(at);
    return job && listedFrom(job);
  };
  return {
    ...{ level: whole, moving: whole, languages: whole, foundOn: whole },
    // These can be of hundreds of thousands of kinds.
    place: (at) => {
      const { places, workplace, ...said } = placeAt(at);
      return { place: placeIn(places), said, ...(workplace !== undefined && { workplace }) };
    },
    pay: (at) => {
      const pay = payAt(at);
      return pay === undefined ? {} : { pay };
    },
    posted: (at) => {
      const posted = jobs.posted[at] ?? 0;
      return posted === 0 ? {} : { postedAt: posted * HOUR };
    },
  };
};

export interface TableSearch {
  /** 1 for each of the table's jobs that a search finds, by its place there, and 0 for the rest. */
  find: (search: AskedSearch, now: number) => Uint8Array;
  /** The kinds there are, by one thing a filter reads, among the jobs with 1 at their place. */
  kindsAmong: <Is extends Thing>(thing: Is, among: Uint8Array) => OfItsKind<Is>[];
  /**
   * The company of each of the table's employers, as it's asked for (`companyAsked`): read once, the
   * first time they are, as most first letters typed are some company's whole name.
   */
  companies: () => readonly string[];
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
  const asks = asksOf(table);
  const companies = once(() => employers.map((employer) => companyAsked(employer?.company ?? '')));
  /** The jobs this copy knows the board of: no search finds the others. */
  const known = Uint8Array.from({ length }, (_, at) =>
    Number(employers[jobs.employer[at] ?? 0] !== undefined),
  );

  const filterBy = <Is extends Thing>(thing: Is): FilterBy<Is> => {
    const [readIt, askedAt] = [reads[thing], asks[thing]];
    const kinds = once((): Kinds<Is> => {
      const places = new Map<number | string, number>();
      const of = new Uint32Array(length);
      const one: Asked[Is][] = [];
      for (let at = 0; at < length; at += 1) {
        const said = readIt(at);
        let kind = places.get(said);
        if (kind === undefined) {
          const asked = askedAt(at);
          if (asked === undefined) continue;
          kind = one.push(asked) - 1;
          places.set(said, kind);
        }
        of[at] = kind;
      }
      return { of, one };
    });
    const narrow = (found: Uint8Array, { [thing]: isRight }: Checks) => {
      if (isRight === undefined) return;
      const { of, one } = kinds();
      const right = Uint8Array.from(one, (asked) => Number(isRight(asked)));
      for (let at = 0; at < length; at += 1)
        found[at] = (found[at] ?? 0) & (right[of[at] ?? 0] ?? 0);
    };
    return { kinds, narrow };
  };
  const filters: { [Is in Thing]: FilterBy<Is> } = {
    ...{ place: filterBy('place'), level: filterBy('level'), moving: filterBy('moving') },
    ...{ languages: filterBy('languages'), pay: filterBy('pay') },
    ...{ foundOn: filterBy('foundOn'), posted: filterBy('posted') },
  };

  const find: TableSearch['find'] = (search, now) => {
    const found = known.slice();
    const words = roleWords(search);
    for (let from = 0; from < words.length; from += WORDS_AT_ONCE) {
      const some = words.slice(from, from + WORDS_AT_ONCE);
      const all = 2 ** some.length - 1;
      const has = saying(some);
      for (let at = 0; at < length; at += 1) if (has[at] !== all) found[at] = 0;
    }
    const checks = checksOf(search, now);
    for (const { narrow } of Object.values(filters)) narrow(found, checks);
    const { company } = search;
    if (company !== undefined) {
      const isIts = Uint8Array.from(companies(), (its) => Number(its === company));
      for (let at = 0; at < length; at += 1)
        found[at] = (found[at] ?? 0) & (isIts[jobs.employer[at] ?? 0] ?? 0);
    }
    // Last, as it's asked of each job there still is.
    if (checks.title !== undefined && search.title !== undefined) {
      const asked = sameTitle(search.title);
      for (let at = 0; at < length; at += 1)
        if (found[at] === 1 && sameTitle(jobs.title[at] ?? '') !== asked) found[at] = 0;
    }
    return found;
  };
  const kindsAmong: TableSearch['kindsAmong'] = (thing, among) => {
    const { of, one }: Kinds<typeof thing> = filters[thing].kinds();
    const counts = one.map(() => 0);
    for (let at = 0; at < length; at += 1) {
      const kind = of[at] ?? 0;
      if (among[at] === 1) counts[kind] = (counts[kind] ?? 0) + 1;
    }
    const some = one.map((job, kind) => ({ job, count: counts[kind] ?? 0 }));
    return some.filter(({ count }) => count > 0);
  };
  return { find, kindsAmong, companies };
}
