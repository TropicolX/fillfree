import { plain } from '../engine/fit';
import {
  checksOf,
  levelIn,
  roleWords,
  type Checks,
  type JobSearch,
  type Level,
} from '../jobs/search';
import { listedFrom, type ListedJob } from './listed';
import type { BoardTable } from './table';

/*
 * The Jobs page's search over a table of the board's jobs. A filter reads only a few things of a job,
 * and most jobs say those the same as many others: so each is asked of one job of every kind there is,
 * and goes for all of that kind. So a table is searched by the same rules as a list of jobs is, only
 * not job by job. The words of a role are looked for in one text of every title and company.
 */

/** A table's jobs by one thing a filter reads of them. */
interface Kinds {
  /** Which kind each job is. */
  of: Uint32Array;
  /** One job of each. */
  one: readonly ListedJob[];
}

/** Every job's title and company as words are compared, and where each job's start. */
interface Text {
  words: string;
  starts: Uint32Array;
}

/** What a filter reads of a job: any two with the same are found by it alike. */
type Reads = Record<Exclude<keyof Checks, 'role'>, (at: number) => number | string>;

const readsOf = ({ jobs, employers, jobAt, wheres }: BoardTable): Reads => {
  const read = (column: Uint32Array, at: number) => column[at] ?? 0;
  const employerOf = (at: number) => employers[read(jobs.employer, at)];
  return {
    place: (at) =>
      (read(jobs.place, at) * wheres.length + read(jobs.where, at)) * 4 + read(jobs.workplace, at),
    level: (at): Level => {
      const years = read(jobs.years, at);
      const isOnTheList = employerOf(at)?.board === 'new-grad';
      return levelIn(jobs.title[at] ?? '', years === 0 ? undefined : years - 1, isOnTheList);
    },
    moving: (at) => {
      const isLicensed = jobAt(at)?.licensed !== undefined;
      return (read(jobs.visa, at) * 2 + read(jobs.moves, at)) * 2 + Number(isLicensed);
    },
    languages: (at) => read(jobs.language, at),
    pay: (at) => read(jobs.pay, at),
    foundOn: (at) => employerOf(at)?.board ?? '',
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
  find: (search: JobSearch, now: number) => Uint8Array;
  /** The kinds there are, by one thing a filter reads, among the jobs with 1 at their place. */
  kindsAmong: (thing: Exclude<keyof Checks, 'role'>, among: Uint8Array) => OfItsKind[];
}

/** Searches a table, and says what kinds of job it has. */
export function searchTable(table: BoardTable): TableSearch {
  const { length, jobs, employers } = table;
  const reads = readsOf(table);
  /** The jobs this copy knows the board of: no search finds the others. */
  const known = Uint8Array.from({ length }, (_, at) =>
    Number(employers[jobs.employer[at] ?? 0] !== undefined),
  );

  // Each worked out once, for the first search that asks.
  const kinds: Partial<Record<keyof Reads, Kinds>> = {};
  const kindsBy = (thing: keyof Reads): Kinds => (kinds[thing] ??= sorted(thing));
  const sorted = (thing: keyof Reads): Kinds => {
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
  let text: Text | undefined;
  const textOf = (): Text => {
    const companies = employers.map((employer) => plain(employer?.company ?? ''));
    const starts = new Uint32Array(length);
    const lines: string[] = [];
    let long = 0;
    for (let at = 0; at < length; at += 1) {
      const line = ` ${plain(jobs.title[at] ?? '')} ${companies[jobs.employer[at] ?? 0] ?? ''}`;
      starts[at] = long;
      long += line.length;
      lines.push(line);
    }
    return { words: lines.join(''), starts };
  };
  /** Leaves out the jobs with no word that starts with this one. */
  const keepWith = (found: Uint8Array, word: string) => {
    text ??= textOf();
    const { words, starts } = text;
    const its = ` ${word}`;
    let next = words.indexOf(its);
    for (let at = 0; at < length; at += 1) {
      const end = starts[at + 1] ?? words.length;
      if (next === -1 || next >= end) found[at] = 0;
      else next = words.indexOf(its, end);
    }
  };

  const find: TableSearch['find'] = (search, now) => {
    const found = known.slice();
    for (const word of roleWords(search)) keepWith(found, word);
    const { role: _, ...checks } = checksOf(search, now);
    for (const [name, isRight] of Object.entries(checks)) {
      const thing = name as keyof Reads;
      const { of, one } = kindsBy(thing);
      const right = Uint8Array.from(one, (job) => Number(isRight(job)));
      for (let at = 0; at < length; at += 1)
        found[at] = (found[at] ?? 0) & (right[of[at] ?? 0] ?? 0);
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
