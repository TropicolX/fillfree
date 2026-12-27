import { describe, expect, it } from 'vitest';
import { asksOf } from '../jobs/fit/asks';
import { asksIn, BoardFile, jobsIn, packed } from './file';
import type { BoardJob, EmployerJobs } from './job';

const NORTHWIND = { board: 'ashby' as const, name: 'northwind', company: 'Northwind Freight' };
const HARBOUR = {
  board: 'lever' as const,
  name: 'Harbour Ferries',
  company: 'Harbour Ferries',
  eu: true as const,
};

/** A job that says nothing but its title and that its posting couldn't be read. */
const PLAIN: BoardJob = {
  job: '1',
  title: 'Software Engineer',
  places: [],
  countries: [],
  regions: [],
  remote: false,
};
const asks = asksOf({ title: 'Senior Software Engineer', company: 'Harbour', place: 'Ystad' }, [
  {
    headings: ['What you’ll bring'],
    lines: [
      'Route-planning and GraphQL',
      '5 years of experience',
      'A Master’s degree',
      'Fluent Danish',
    ],
  },
  { headings: ['The job'], lines: ['Sonar, GraphQL and tidal models'] },
]);
/** One that says everything. */
const FULL: BoardJob = {
  job: 'b7a0',
  title: 'Senior Software Engineer',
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
  ...(asks && { asks }),
};

/** Employers' jobs once they've been in a file and back. */
function through(held: readonly EmployerJobs[]) {
  const file = BoardFile.parse(JSON.parse(JSON.stringify(packed(held))));
  return jobsIn(file).map(({ at, ...job }) => {
    const read = asksIn(file)(at);
    return read === undefined ? job : { ...job, asks: read };
  });
}
const alone = (job: BoardJob) => through([{ employer: NORTHWIND, jobs: [job] }]);

describe('a file of the board’s jobs', () => {
  it('gives each job back as it was, with whose it is', () => {
    expect(asks).toMatchObject({ years: 5, degree: 'master', languages: ['Danish'] });
    expect(
      through([
        { employer: NORTHWIND, jobs: [PLAIN, FULL] },
        { employer: HARBOUR, jobs: [{ ...PLAIN, job: '2' }] },
      ]),
    ).toEqual([
      { ...PLAIN, employer: NORTHWIND },
      { ...FULL, years: 5, languages: ['Danish'], employer: NORTHWIND },
      { ...PLAIN, job: '2', employer: HARBOUR },
    ]);
  });

  it('says its employer is licensed to sponsor only of a job in that country', () => {
    const employer = {
      ...NORTHWIND,
      licensed: { GB: 'Northwind Freight UK Ltd', NL: 'Northwind Freight B.V.' },
    };
    const within = (...countries: string[]) => ({ ...PLAIN, countries });
    const jobs = [within('SE', 'GB'), within('GB', 'NL'), within('SE'), within()];
    expect(through([{ employer, jobs }]).map(({ licensed }) => licensed)).toEqual([
      { GB: 'Northwind Freight UK Ltd' },
      employer.licensed,
      undefined,
      undefined,
    ]);
    expect(alone(within('GB'))[0]).not.toHaveProperty('licensed');
  });

  it.each<[string, Partial<BoardJob>]>([
    ['refuses a visa', { visa: 'no' }],
    ['is one place alone', { places: ['Ystad'] }],
    ['is done from home', { workplace: 'remote' }],
    ['is done on site', { workplace: 'onsite' }],
    ['pays at least', { pay: { currency: 'EUR', min: 30, per: 'hour' } }],
    ['pays at most', { pay: { currency: 'GBP', max: 90_000, per: 'year' } }],
    ['asks for nothing its posting says', { asks: { title: [], terms: [], languages: [] } }],
    ['asks for no years', { asks: { title: [], terms: [], years: 0, languages: [] } }],
  ])('keeps one that %s', (_, said) => {
    const [read] = alone({ ...PLAIN, ...said });
    // The title's words are worked out from the title.
    const expected = said.asks && { ...said.asks, title: ['software', 'engineer'] };
    const years = said.asks?.years;
    expect(read).toEqual({
      ...PLAIN,
      ...said,
      ...(expected && { asks: expected }),
      // The fewest years are said with the job too, without reading all it asks.
      ...(years !== undefined && { years }),
      employer: NORTHWIND,
    });
  });

  it('keeps when it was posted to the hour', () => {
    const [read] = alone({ ...PLAIN, postedAt: Date.parse('2027-03-01T09:59:59Z') });
    expect(read?.postedAt).toBe(Date.parse('2027-03-01T09:00:00Z'));
  });

  it('says words that several jobs ask for once', () => {
    const file = packed([{ employer: NORTHWIND, jobs: [FULL, { ...FULL, job: '2' }] }]);
    expect(file.words).toEqual(asks?.terms.map(({ shown }) => shown));
    expect(asksIn(file)(1)).toEqual(asks);
  });

  it('keeps an employer on its own careers site by the site’s name', () => {
    const employer = {
      board: 'careers' as const,
      name: 'careers.northwind.example',
      company: 'Northwind Freight',
    };
    const job = { ...PLAIN, job: 'us/en/job/R7/Software-Engineer?team=2' };
    expect(through([{ employer, jobs: [job] }])).toEqual([{ ...job, employer }]);
  });

  it('isn’t read where its layout is another', () => {
    expect(BoardFile.safeParse({ ...packed([]), version: 2 }).success).toBe(false);
  });

  it('leaves out an employer on a board it doesn’t know, and has the rest as they were', () => {
    const { employers, ...rest } = packed([
      { employer: HARBOUR, jobs: [PLAIN] },
      { employer: NORTHWIND, jobs: [{ ...FULL, job: '2' }] },
    ]);
    const [first, second] = employers;
    // Another board's could have a name that isn't one here, too.
    const sent = [{ ...first, board: 'newer-board', name: 'harbour/ferries' }, second];
    const file = BoardFile.parse(JSON.parse(JSON.stringify({ ...rest, employers: sent })));
    expect(jobsIn(file)).toMatchObject([{ job: '2', at: 1, employer: NORTHWIND }]);
    expect(asksIn(file)(1)).toEqual(asks);
  });

  it('passes over a licence from a register it doesn’t know', () => {
    const licensed = { GB: 'Northwind Freight UK Ltd', SE: 'Northwind Freight AB' };
    const jobs = [
      { ...PLAIN, countries: ['SE', 'GB'] },
      { ...PLAIN, countries: ['SE'] },
    ];
    const read = through([{ employer: { ...NORTHWIND, licensed }, jobs }]);
    expect(read.map((one) => one.licensed)).toEqual([
      { GB: 'Northwind Freight UK Ltd' },
      undefined,
    ]);
  });

  it.each([
    ['says nothing of its board', { board: undefined }],
    ['has no name', { name: '' }],
    ['isn’t called anything', { company: undefined }],
  ])('isn’t read where an employer %s', (_, broken) => {
    const file = packed([{ employer: NORTHWIND, jobs: [PLAIN] }]);
    const sent = { ...file, employers: [{ ...NORTHWIND, ...broken }] };
    expect(BoardFile.safeParse(file).success).toBe(true);
    expect(BoardFile.safeParse(sent).success).toBe(false);
  });

  it('says what a job asks by its place in the file, after one that’s left out', () => {
    const { employers, jobs, ...rest } = packed([
      { employer: NORTHWIND, jobs: [PLAIN] },
      { employer: HARBOUR, jobs: [FULL] },
    ]);
    // Only the first row's employer is there, and its row comes second.
    const file = { ...rest, employers: employers.slice(0, 1), jobs: jobs.toReversed() };
    expect(jobsIn(file).map(({ job, at }) => [job, at])).toEqual([[PLAIN.job, 1]]);
    expect(asksIn(file)(1)).toBeUndefined();
    expect(asksIn(file)(0)).toEqual(asks);
  });

  it('leaves out what it can’t make sense of, and keeps the rest', () => {
    const file = packed([{ employer: NORTHWIND, jobs: [FULL, PLAIN] }]);
    expect(jobsIn({ ...file, employers: [] })).toEqual([]);
    expect(asksIn({ ...file, words: file.words.slice(0, 2) })(0)?.terms).toEqual(
      asks?.terms.slice(0, 2),
    );
    expect(asksIn(file)(5)).toBeUndefined();
  });
});
