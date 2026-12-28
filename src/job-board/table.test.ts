import { describe, expect, it } from 'vitest';
import type { Term } from '../jobs/fit/asks';
import { asksIn, jobsIn, packed } from './file';
import type { BoardEmployer, BoardJob, EmployerJobs } from './job';
import { openTable, TableFile, tableOf } from './table';

const NORTHWIND = { board: 'ashby' as const, name: 'northwind', company: 'Northwind Freight' };
const HARBOUR = {
  ...{ board: 'lever' as const, name: 'Harbour Ferries', company: 'Harbour Ferries' },
  eu: true as const,
  licensed: { GB: 'Harbour Ferries UK Ltd', NL: 'Harbour Ferries B.V.' },
};

/** A job that says nothing but its title, whose posting couldn't be read. */
const PLAIN: BoardJob = {
  ...{ job: '1', title: 'Night Purser', places: [], countries: [], regions: [], remote: false },
};
const term = (key: string, weight: number, asked = true): Term => ({
  ...{ key, shown: key, weight, asked },
});
/** One that says everything. */
const FULL: BoardJob = {
  job: 'b7a0',
  title: 'Senior Fleet Planner (Ystad)',
  places: ['Ystad, Sweden', 'Remote - UK'],
  countries: ['SE', 'GB'],
  regions: ['EU', 'emea'],
  remote: true,
  postedAt: Date.parse('2027-03-01T09:00:00Z'),
  foundAt: Date.parse('2027-03-01T10:23:07.123Z'),
  workplace: 'hybrid',
  pay: { currency: 'SEK', min: 45_000, max: 60_000.5, per: 'month' },
  visa: 'yes',
  relocation: true,
  asks: {
    title: ['fleet', 'planner'],
    terms: [term('route planning', 3), term('sonar', 1), term('tide', 1, false)],
    years: 5,
    degree: 'master',
    languages: ['Danish', 'German'],
  },
};
/** Each thing a job can say, alone. */
const EACH: Partial<BoardJob>[] = [
  { places: ['Ystad'] },
  { places: ['Ystad, Sweden', 'Kiel'] },
  { countries: ['NL'], remote: true },
  { regions: ['anywhere'] },
  ...(['remote', 'hybrid', 'onsite'] as const).map((workplace) => ({ workplace })),
  ...(['yes', 'no'] as const).map((visa) => ({ visa })),
  ...(['year', 'month', 'week', 'day', 'hour'] as const).flatMap((per) => [
    { pay: { currency: 'EUR', min: 30, per } },
    { pay: { currency: 'GBP', max: 900.5, per } },
  ]),
  { postedAt: Date.parse('2027-03-01T09:59:59Z') },
  { asks: { title: [], terms: [], languages: [] } },
  { asks: { title: [], terms: [], years: 0, languages: ['Danish'] } },
  ...(['associate', 'bachelor', 'master', 'doctorate'] as const).map((degree) => ({
    asks: { title: [], terms: [term('tide', 0.75, false)], degree, languages: [] },
  })),
];
const HELD: EmployerJobs[] = [
  { employer: NORTHWIND, jobs: [PLAIN, FULL] },
  { employer: HARBOUR, jobs: EACH.map((said, at) => ({ ...PLAIN, ...said, job: String(at) })) },
  { employer: { ...NORTHWIND, name: 'empty' }, jobs: [] },
  { employer: NORTHWIND, jobs: [{ ...FULL, job: 'again' }] },
];

/** A table once it's been a file and back. */
const through = (held: readonly EmployerJobs[]) =>
  openTable(TableFile.parse(JSON.parse(JSON.stringify(tableOf(held)))));
const every = <T>({ length }: { length: number }, read: (at: number) => T) =>
  Array.from({ length }, (_, at) => read(at));

describe('a table of the board’s jobs', () => {
  it('gives each job back as a file of them does', () => {
    const table = through(HELD);
    const file = packed(HELD);
    expect(table).toHaveLength(file.jobs.length);
    expect(every(table, table.jobAt)).toStrictEqual(jobsIn(file));
  });

  it('says what a job asks as a file does, with what its words earn in place of its terms', () => {
    const table = through(HELD);
    const asks = asksIn(packed(HELD));
    expect(every(table, table.asksAt)).toStrictEqual(
      every(table, (at) => {
        const said = asks(at);
        if (said === undefined) return undefined;
        const { terms, title, ...rest } = said;
        // Two words of 36 and one of 24, or one of 18; "tide" isn't asked for where others are.
        const total = terms.length === 3 ? 96 : terms.length * 18;
        return { title, total, ...rest };
      }),
    );
  });

  it('says what many jobs say the same once', () => {
    const jobs = Array.from({ length: 5 }, (_, at) => ({ ...FULL, job: String(at) }));
    const { places, wheres, times, pays, languages } = tableOf([{ employer: NORTHWIND, jobs }]);
    expect([places, wheres, times, pays, languages].map(({ length }) => length)).toEqual([
      1, 1, 1, 1, 1,
    ]);
    // One place is its words alone, as most jobs have one.
    const one = (named: string[]) => ({ ...PLAIN, places: named });
    const said = [one(['Ystad']), one([]), one(['Ystad', 'Kiel'])];
    expect(tableOf([{ employer: NORTHWIND, jobs: said }]).places).toEqual([
      ...['Ystad', ''],
      ['Ystad', 'Kiel'],
    ]);
  });

  it('has nothing for a job of an employer on a board this copy doesn’t know', () => {
    const file = tableOf(HELD);
    const [first, ...rest] = file.employers;
    const newer = { ...file, employers: [{ ...first, board: 'newest' }, ...rest] };
    const table = openTable(TableFile.parse(newer));
    expect([table.jobAt(0), table.jobAt(1)]).toEqual([undefined, undefined]);
    expect(table.jobAt(2)?.employer).toEqual(HARBOUR);
    const known = through(HELD);
    expect([-1, known.length].map(known.jobAt)).toEqual([undefined, undefined]);
  });

  it('isn’t read where its layout is another, or a column is short', () => {
    const file = tableOf(HELD);
    const isRead = (one: unknown) => TableFile.safeParse(one).success;
    expect(isRead(file)).toBe(true);
    expect(isRead({ ...file, version: 1 })).toBe(false);
    for (const [name, column] of Object.entries(file.jobs)) {
      const cut = { ...file, jobs: { ...file.jobs, [name]: column.slice(1) } };
      expect(isRead(cut), name).toBe(false);
      const wrong = { ...file, jobs: { ...file.jobs, [name]: column.map(() => null) } };
      expect(isRead(wrong), name).toBe(false);
    }
  });

  it('keeps an employer’s own facts', () => {
    const employers: BoardEmployer[] = [NORTHWIND, HARBOUR];
    expect(through(employers.map((employer) => ({ employer, jobs: [] }))).employers).toEqual(
      employers,
    );
  });
});
