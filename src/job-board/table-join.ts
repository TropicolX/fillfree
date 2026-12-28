import { TABLE, type TableFile } from './table';

/*
 * A shelf's jobs are written as a few tables: a big one, and a small one for each day since, so only
 * what's new is fetched. Here they're one table again, less the jobs that are gone since.
 */

/** A table as it was written, and the places in it of the jobs that are gone since. */
export interface Written {
  table: TableFile;
  gone: readonly number[];
}

export interface Joined {
  table: TableFile;
  /** Something known of each job of each table, by their places in those, for the jobs of this one. */
  together: (each: readonly Uint32Array[]) => Uint32Array;
}

type Lists = Omit<TableFile, 'version' | 'jobs'>;
type NumberColumn = Exclude<keyof TableFile['jobs'], 'job' | 'title'>;

/** The list each of these columns has places in: from 0, or from 1 where a job can have none. */
const PLACES_IN: Partial<Record<NumberColumn, { list: keyof Lists; from: 0 | 1 }>> = {
  employer: { list: 'employers', from: 0 },
  place: { list: 'places', from: 0 },
  where: { list: 'wheres', from: 0 },
  found: { list: 'times', from: 1 },
  pay: { list: 'pays', from: 1 },
  language: { list: 'languages', from: 1 },
};

export function joined(written: readonly Written[]): Joined {
  const tables = written.map(({ table, gone }) => {
    const left = new Set(gone);
    const stay = table.jobs.job.flatMap((_, at) => (left.has(at) ? [] : [at]));
    return { table, stay };
  });
  const numbers = (column: NumberColumn): number[] => {
    const into = PLACES_IN[column];
    // Each table's places are into its own list, which comes after those of the tables before it.
    let before = 0;
    return tables.flatMap(({ table, stay }) => {
      const its = table.jobs[column];
      const moved = before;
      before += into === undefined ? 0 : table[into.list].length;
      return stay.map((at) => {
        const one = its[at] ?? 0;
        return into === undefined || one < into.from ? one : one + moved;
      });
    });
  };
  const texts = (column: 'job' | 'title') =>
    tables.flatMap(({ table, stay }) => stay.map((at) => table.jobs[column][at] ?? ''));
  return {
    table: {
      version: TABLE,
      employers: written.flatMap(({ table: { employers } }) => employers),
      places: written.flatMap(({ table: { places } }) => places),
      wheres: written.flatMap(({ table: { wheres } }) => wheres),
      times: written.flatMap(({ table: { times } }) => times),
      pays: written.flatMap(({ table: { pays } }) => pays),
      languages: written.flatMap(({ table: { languages } }) => languages),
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
    together: (each) =>
      Uint32Array.from(
        tables.flatMap(({ stay }, which) => stay.map((at) => each[which]?.[at] ?? 0)),
      ),
  };
}
