import type { NumberColumn, OpenedTable, TableOf } from './table';

/*
 * A shelf's jobs are written as a few tables: a big one, and a small one for each day since, so only
 * what's new is fetched. Here they're one table again, less the jobs that are gone since.
 */

/** A table as it was written, and the places in it of the jobs that are gone since. */
export interface Written {
  table: TableOf<ArrayLike<number>>;
  gone: readonly number[];
}

export interface Joined {
  table: OpenedTable;
  /** Something known of each job of each table, by their places in those, for the jobs of this one. */
  together: (each: readonly ArrayLike<number>[]) => Uint32Array;
}

type Lists = Omit<OpenedTable, 'jobs' | 'also'>;

/** The list each of these columns has places in: from 0, or from 1 where a job can have none. */
const PLACES_IN: Partial<Record<NumberColumn, { list: keyof Lists; from: 0 | 1 }>> = {
  employer: { list: 'employers', from: 0 },
  place: { list: 'places', from: 0 },
  where: { list: 'wheres', from: 0 },
  found: { list: 'times', from: 1 },
  pay: { list: 'pays', from: 1 },
  language: { list: 'languages', from: 1 },
};

/*
 * There can be over a million jobs, joined as the page is opened, so each column is made as long as
 * it will be and filled one by one: joining lists of them takes several times longer.
 */
export function joined(written: readonly Written[]): Joined {
  const tables = written.map(({ table, gone }) => {
    const { length } = table.jobs.job;
    /** 1 for each of its jobs that's gone. */
    const isGone = new Uint8Array(length);
    for (const at of gone) isGone[at] = 1;
    return { table, isGone, length, left: length - isGone.reduce((sum, is) => sum + is, 0) };
  });
  const length = tables.reduce((sum, { left }) => sum + left, 0);
  const numbers = (column: NumberColumn): Uint32Array => {
    const { list, from } = PLACES_IN[column] ?? { list: undefined, from: 0 };
    const all = new Uint32Array(length);
    let next = 0;
    // Each table's places are into its own list, which comes after those of the tables before it.
    let before = 0;
    for (const { table, isGone, length: its } of tables) {
      const said = table.jobs[column];
      for (let at = 0; at < its; at += 1) {
        if (isGone[at] === 1) continue;
        const one = said[at] ?? 0;
        all[next++] = one < from ? one : one + before;
      }
      if (list !== undefined) before += table[list].length;
    }
    return all;
  };
  const texts = (column: 'job' | 'title'): string[] => {
    const all = new Array<string>(length);
    let next = 0;
    for (const { table, isGone, length: its } of tables) {
      const said = table.jobs[column];
      for (let at = 0; at < its; at += 1) if (isGone[at] !== 1) all[next++] = said[at] ?? '';
    }
    return all;
  };
  const also: NonNullable<OpenedTable['also']> = [];
  // How many are left of the tables before.
  let before = 0;
  for (const { table, isGone, left } of tables) {
    // They're in the jobs' order, so the ones gone before each are counted in one go.
    let [next, gone] = [0, 0];
    for (const [at, ...there] of table.also ?? []) {
      for (; next < at; next += 1) gone += isGone[next] ?? 0;
      if (isGone[at] !== 1) also.push([before + at - gone, ...there]);
    }
    before += left;
  }
  return {
    table: {
      employers: written.flatMap(({ table: { employers } }) => employers),
      places: written.flatMap(({ table: { places } }) => places),
      wheres: written.flatMap(({ table: { wheres } }) => wheres),
      times: written.flatMap(({ table: { times } }) => times),
      pays: written.flatMap(({ table: { pays } }) => pays),
      languages: written.flatMap(({ table: { languages } }) => languages),
      also,
      jobs: {
        job: texts('job'),
        title: texts('title'),
        employer: numbers('employer'),
        place: numbers('place'),
        where: numbers('where'),
        posted: numbers('posted'),
        found: numbers('found'),
        workplace: numbers('workplace'),
        pay: numbers('pay'),
        visa: numbers('visa'),
        degree: numbers('degree'),
        language: numbers('language'),
        moves: numbers('moves'),
        years: numbers('years'),
        asked: numbers('asked'),
      },
    },
    together: (each) => {
      const all = new Uint32Array(length);
      let next = 0;
      for (const [which, { isGone, length: its }] of tables.entries()) {
        const known = each[which];
        for (let at = 0; at < its; at += 1) {
          if (isGone[at] !== 1) all[next++] = known?.[at] ?? 0;
        }
      }
      return all;
    },
  };
}
