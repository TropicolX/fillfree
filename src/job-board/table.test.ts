import { describe, expect, it } from 'vitest';
import type { Term } from '../jobs/fit/asks';
import type { Asked } from '../jobs/fit/score';
import type { BoardJob, EmployerJobs } from './job';
import { type FiledJob, needsIn, openTable, TableFile, tableOf } from './table';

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
/** Each thing a job can say, alone, that's read again as it was. */
const AS_SAID: Partial<BoardJob>[] = [
  { places: ['Ystad'] },
  { places: ['Ystad, Sweden', 'Kiel'] },
  { countries: ['SE'], remote: true },
  { regions: ['anywhere'] },
  {
    also: [
      { board: 'work-at-a-startup', name: 'harbour', job: '4021' },
      { board: 'himalayas', name: 'harbour-ferries', job: 'night-purser' },
    ],
  },
  { also: [{ board: 'new-grad', name: 'harbour', job: '4k2' }] },
  ...(['remote', 'hybrid', 'onsite'] as const).map((workplace) => ({ workplace })),
  ...(['yes', 'no'] as const).map((visa) => ({ visa })),
  ...(['year', 'month', 'week', 'day', 'hour'] as const).flatMap((per) => [
    { pay: { currency: 'EUR', min: 30, per } },
    { pay: { currency: 'GBP', max: 900.5, per } },
  ]),
];
/** And the ones that aren't: a time is to the hour, and its employer's licences are said with it. */
const READ_OTHERWISE: { said: Partial<BoardJob>; read: Partial<FiledJob> }[] = [
  {
    said: { postedAt: Date.parse('2027-03-01T09:59:59Z') },
    read: { postedAt: Date.parse('2027-03-01T09:00:00Z') },
  },
  ...[
    { countries: ['NL'], licensed: { NL: 'Harbour Ferries B.V.' } },
    { countries: ['SE', 'GB'], licensed: { GB: 'Harbour Ferries UK Ltd' } },
    { countries: ['GB', 'NL'], licensed: HARBOUR.licensed },
  ].map((read) => ({ said: { countries: read.countries }, read })),
];
const EACH = [...AS_SAID.map((said) => ({ said, read: said })), ...READ_OTHERWISE];
const HELD: EmployerJobs[] = [
  { employer: NORTHWIND, jobs: [PLAIN, FULL] },
  { employer: HARBOUR, jobs: EACH.map(({ said }, at) => ({ ...PLAIN, ...said, job: String(at) })) },
  { employer: { ...NORTHWIND, name: 'empty' }, jobs: [] },
  { employer: NORTHWIND, jobs: [{ ...FULL, job: 'again' }] },
];

/** A table once it's been a file and back. */
const through = (held: readonly EmployerJobs[]) =>
  openTable(TableFile.parse(JSON.parse(JSON.stringify(tableOf(held)))));
const every = <T>({ length }: { length: number }, read: (at: number) => T) =>
  Array.from({ length }, (_, at) => read(at));

describe('a table of the board’s jobs', () => {
  it('gives each job back as it was, with whose it is and its place', () => {
    const table = through(HELD);
    const { asks, ...said } = FULL;
    const full = { ...said, employer: NORTHWIND, years: asks?.years, languages: asks?.languages };
    const each = EACH.map(({ read }, at) => ({ ...PLAIN, ...read, job: String(at) }));
    expect(every(table, table.jobAt)).toStrictEqual(
      [
        { ...PLAIN, employer: NORTHWIND },
        full,
        ...each.map((one) => ({ ...one, employer: HARBOUR })),
        { ...full, job: 'again' },
      ].map((one, at) => ({ ...one, at })),
    );
  });

  it('says what a job asks, with what its words earn in place of them', () => {
    const asking = (asks: Partial<BoardJob['asks']>) => ({
      ...PLAIN,
      asks: { title: [], terms: [], languages: [], ...asks },
    });
    const one = [term('tide', 0.75, false)];
    const jobs = [
      ...[PLAIN, FULL, asking({}), asking({ years: 0, languages: ['Danish'] })],
      ...(['associate', 'bachelor', 'master', 'doctorate'] as const).map((degree) =>
        asking({ terms: one, degree }),
      ),
    ];
    const table = through([{ employer: NORTHWIND, jobs }]);
    // The title's words are worked out from the title.
    const plain: Asked = { title: ['night', 'purser'], total: 0, languages: [] };
    expect(every(table, table.asksAt)).toStrictEqual([
      undefined,
      // Two words of 36 and one of 24: "tide" isn't asked for, where others are.
      {
        title: ['fleet', 'planner'],
        total: 96,
        years: 5,
        degree: 'master',
        languages: ['Danish', 'German'],
      },
      plain,
      { ...plain, years: 0, languages: ['Danish'] },
      { ...plain, total: 18, degree: 'associate' },
      { ...plain, total: 18, degree: 'bachelor' },
      { ...plain, total: 18, degree: 'master' },
      { ...plain, total: 18, degree: 'doctorate' },
    ]);
    // The fewest years and the languages are said with the job too, without reading all it asks.
    expect(every(table, (at) => table.jobAt(at)?.years)).toEqual([
      ...[undefined, 5, undefined, 0],
      ...[undefined, undefined, undefined, undefined],
    ]);
  });

  it('says what jobs ask beside their title and words once for all that ask the same', () => {
    const { of, each } = needsIn(tableOf(HELD));
    expect(each).toStrictEqual([
      { languages: [] },
      { years: 5, degree: 'master', languages: ['Danish', 'German'] },
    ]);
    expect([...of]).toEqual([0, 1, ...EACH.map(() => 0), 1]);
  });

  it('says whether its employer can sponsor where the job is, as the job itself does', () => {
    const by = { board: 'ashby' as const, name: 'kelpline', company: 'Kelpline' };
    const licensed = [undefined, {}, { GB: 'Kelpline Ltd' }, { GB: 'Kelpline', NL: 'Kelpline BV' }];
    const jobs = [[], ['SE'], ['GB'], ['SE', 'NL'], ['NL', 'GB']].map((countries, at) => ({
      ...PLAIN,
      ...{ job: String(at), countries },
    }));
    const held = licensed.map((its) => ({
      employer: { ...by, ...(its && { licensed: its }) },
      jobs,
    }));
    const table = through(held);
    const is = every(table, table.isLicensedAt);
    expect(is).toEqual(every(table, (at) => table.jobAt(at)?.licensed !== undefined));
    expect(is.flatMap((its, at) => (its ? [at] : []))).toEqual([12, 14, 17, 18, 19]);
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

  it('says where else a job is but for a board this copy doesn’t know', () => {
    const also = [{ board: 'himalayas' as const, name: 'northwind', job: 'night-purser' }];
    const file = tableOf([{ employer: NORTHWIND, jobs: [PLAIN, { ...PLAIN, also }] }]);
    expect(file.also).toEqual([[1, 'himalayas', 'northwind', 'night-purser']]);
    const newer = { ...file, also: [[1, 'newest', 'northwind', '7'], ...(file.also ?? [])] };
    const table = openTable(TableFile.parse(newer));
    expect(table.jobAt(1)?.also).toEqual(also);
    expect([...table.onOthers()]).toEqual([[1, also]]);
    // Nothing's said of it where none is, as in the files from before there was any.
    expect(tableOf([{ employer: NORTHWIND, jobs: [PLAIN] }])).not.toHaveProperty('also');
  });

  it('has where jobs are open to once for all that are open to the same', () => {
    const at = ({ countries }: { countries: string[] }) => ({ ...PLAIN, places: [], countries });
    const jobs = [['SE'], ['SE'], ['NL']].map((countries) => at({ countries }));
    const { placeAt } = openTable(tableOf([{ employer: NORTHWIND, jobs }]));
    expect(placeAt(0).countries).toEqual(['SE']);
    expect(placeAt(1).countries).toBe(placeAt(0).countries);
    expect(placeAt(2).countries).toEqual(['NL']);
  });

  it('has no pay for a job paid by a span this copy doesn’t know', () => {
    const file = tableOf([{ employer: NORTHWIND, jobs: [FULL] }]);
    const table = openTable({ ...file, pays: [['SEK', 45_000, 0, 9]] });
    expect(table.jobAt(0)).not.toHaveProperty('pay');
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

  it('isn’t read where an employer has no board, no name, or isn’t called anything', () => {
    const file = tableOf(HELD);
    for (const broken of [{ board: undefined }, { name: '' }, { company: undefined }]) {
      const employers = [{ ...NORTHWIND, ...broken }, ...file.employers.slice(1)];
      expect(TableFile.safeParse({ ...file, employers }).success).toBe(false);
    }
  });

  it('keeps an employer’s own facts, and passes over a licence of a country it doesn’t know', () => {
    const licensed = { ...HARBOUR.licensed, SE: 'Harbour Ferries AB' };
    const site = { ...NORTHWIND, board: 'careers' as const, name: 'careers.northwind.example' };
    const jobs = [{ ...PLAIN, countries: ['SE'] }];
    const table = through([
      { employer: { ...HARBOUR, licensed }, jobs },
      { employer: site, jobs: [] },
    ]);
    expect(table.employers).toEqual([{ ...HARBOUR, licensed }, site]);
    expect(table.jobAt(0)).not.toHaveProperty('licensed');
  });
});
