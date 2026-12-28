import { describe, expect, it } from 'vitest';
import type { BoardEmployer, BoardJob, EmployerJobs } from './job';
import { openTable, TABLE, tableOf } from './table';
import { joined } from './table-join';

const NORTHWIND = { board: 'ashby' as const, name: 'northwind', company: 'Northwind Freight' };
const HARBOUR = { ...NORTHWIND, name: 'harbour', company: 'Harbour Ferries' };
const by = (employer: BoardEmployer, ...jobs: BoardJob[]): EmployerJobs => ({ employer, jobs });

/** Jobs that each say everything a table can hold, or nothing it needn't. */
const full = (job: string, over: Partial<BoardJob> = {}): BoardJob => ({
  ...{ job, title: `Purser ${job}`, places: ['Ystad'], countries: ['SE'], regions: ['EU'] },
  ...{ remote: true, postedAt: 7_200_000, foundAt: 1_000 + Number(job), workplace: 'hybrid' },
  ...{ visa: 'no', relocation: true, pay: { currency: 'SEK', min: 40_000, per: 'month' } },
  asks: {
    ...{ title: ['purser'], years: Number(job), degree: 'bachelor', languages: [`Kelp ${job}`] },
    terms: [{ key: 'tide', shown: 'tide', weight: Number(job), asked: true }],
  },
  ...over,
});
const bare = (job: string): BoardJob => ({
  ...{ job, title: `Cook ${job}`, places: [], countries: [], regions: [], remote: false },
});

const FIRST = [by(NORTHWIND, full('1'), bare('2'), full('3'))];
const SECOND = [
  by(HARBOUR, full('4', { places: ['Ystad', 'Kiel'], countries: ['SE', 'DE'] }), bare('5')),
];
const THIRD = [
  by(NORTHWIND, bare('6'), full('7', { countries: ['NO'], pay: { currency: 'NOK', per: 'hour' } })),
];

/** What a table says of each of its jobs, less where it is there. */
const saidIn = (held: ReturnType<typeof tableOf>) => {
  const table = openTable(held);
  return Array.from({ length: table.length }, (_, at) => {
    const { at: _place, ...job } = table.jobAt(at) ?? { at };
    return { job, asks: table.asksAt(at) };
  });
};

describe('tables joined into one', () => {
  const [first, second, third] = [tableOf(FIRST), tableOf(SECOND), tableOf(THIRD)];

  it('say of each job what its own said, in their order', () => {
    const { table } = joined([
      { table: first, gone: [] },
      { table: second, gone: [] },
      { table: third, gone: [] },
    ]);
    expect(saidIn(table)).toEqual(saidIn(tableOf([...FIRST, ...SECOND, ...THIRD])));
    expect(saidIn(table)).toHaveLength(7);
  });

  it('leave out the jobs that are gone from each', () => {
    const { table } = joined([
      { table: first, gone: [2, 0] },
      { table: second, gone: [1] },
      { table: third, gone: [0, 1] },
    ]);
    expect(saidIn(table)).toEqual([saidIn(first)[1], saidIn(second)[0]]);
  });

  it('put together what’s known of each table’s jobs, for the ones that are left', () => {
    const { together } = joined([
      { table: first, gone: [1] },
      { table: second, gone: [] },
    ]);
    const known = together([Uint32Array.of(10, 20, 30), Uint32Array.of(40, 50)]);
    expect(known).toEqual(Uint32Array.of(10, 30, 40, 50));
  });

  it('are a table with no jobs where there are none', () => {
    expect(joined([]).table).toEqual(tableOf([]));
    expect(joined([]).table.version).toBe(TABLE);
    expect(joined([]).together([])).toEqual(new Uint32Array());
  });
});
