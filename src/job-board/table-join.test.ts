import { describe, expect, it } from 'vitest';
import type { BoardEmployer, BoardJob, EmployerJobs } from './job';
import { type BoardTable, openTable, readTable, tableOf } from './table';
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
const saidIn = (table: BoardTable) =>
  Array.from({ length: table.length }, (_, at) => {
    const { at: _place, ...job } = table.jobAt(at) ?? { at };
    return { job, asks: table.asksAt(at) };
  });

const on = (job: string): Partial<BoardJob> => ({
  also: [{ board: 'himalayas', name: 'northwind', job }],
});

describe('tables joined into one', () => {
  const [first, second, third] = [tableOf(FIRST), tableOf(SECOND), tableOf(THIRD)];

  it('say of each job what its own said, in their order', () => {
    const { table } = joined([
      { table: first, gone: [] },
      { table: second, gone: [] },
      { table: third, gone: [] },
    ]);
    const all = openTable(tableOf([...FIRST, ...SECOND, ...THIRD]));
    expect(saidIn(readTable(table))).toEqual(saidIn(all));
    expect(all).toHaveLength(7);
  });

  it('leave out the jobs that are gone from each', () => {
    const { table } = joined([
      { table: first, gone: [2, 0] },
      { table: second, gone: [1] },
      { table: third, gone: [0, 1] },
    ]);
    const [one, other] = [first, second].map((each) => saidIn(openTable(each)));
    expect(saidIn(readTable(table))).toEqual([one?.[1], other?.[0]]);
  });

  it('say where else each job is, wherever the ones before it have gone', () => {
    const tables = [
      [full('1'), full('2', on('two')), full('3'), full('4', on('four')), full('5', on('five'))],
      [bare('6')],
      [full('7', on('seven')), full('8'), full('9', on('nine'))],
    ].map((jobs) => tableOf([by(NORTHWIND, ...jobs)]));
    const alsoIn = (...gone: number[][]) => {
      const { table } = joined(tables.map((one, at) => ({ table: one, gone: gone[at] ?? [] })));
      const read = readTable(table);
      return Array.from({ length: read.length }, (_, at) => {
        const { job, also = [] } = read.jobAt(at) ?? {};
        return [job, ...also.map((its) => its.job)].join(' ');
      });
    };
    expect(alsoIn()).toEqual([
      ...['1', '2 two', '3', '4 four', '5 five', '6', '7 seven', '8', '9 nine'],
    ]);
    expect(alsoIn([0, 2, 4], [], [1])).toEqual(['2 two', '4 four', '6', '7 seven', '9 nine']);
    expect(alsoIn([1], [0], [0])).toEqual(['1', '3', '4 four', '5 five', '8', '9 nine']);
  });

  it('put together what’s known of each table’s jobs, for the ones that are left', () => {
    const { together } = joined([
      { table: first, gone: [1] },
      { table: second, gone: [] },
    ]);
    const known = together([Uint32Array.of(10, 20, 30), Uint32Array.of(40, 50)]);
    expect(known).toEqual(Uint32Array.of(10, 30, 40, 50));
    // Nothing is known of a table that nothing's said of.
    expect(together([Uint32Array.of(10, 20, 30)])).toEqual(Uint32Array.of(10, 30, 0, 0));
  });

  it('are a table with no jobs where there are none', () => {
    expect(saidIn(readTable(joined([]).table))).toEqual([]);
    expect(joined([]).together([])).toEqual(new Uint32Array());
  });
});
