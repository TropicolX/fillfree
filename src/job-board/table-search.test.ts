import { describe, expect, it, vi } from 'vitest';
import { finder, LEVELS, MOVING, POSTED, type JobSearch } from '../jobs/search';
import type { BoardJob, EmployerJobs } from './job';
import { listedFrom } from './listed';
import { openTable, TableFile, tableOf } from './table';
import { tableFinder } from './table-search';

const NOW = Date.parse('2027-03-01T12:00:00Z');
const daysAgo = (days: number) => NOW - days * 24 * 60 * 60 * 1000;

/** Picks one after another in an order that's always the same, and in no step with anything else. */
function picker(seed: number) {
  let last = seed;
  return <T>(of: readonly T[]): T => {
    last = (Math.imul(last, 1_103_515_245) + 12_345) & 0x7fffffff;
    return of[(last >>> 8) % of.length] as T;
  };
}

/** What the made-up jobs say, each picked by itself, so any two things are said together somewhere. */
const TITLES = [
  ...['Fleet Planner', 'Senior Fleet Planner', 'Föhr Harbour Pilot', 'Graduate Purser', 'Pilot'],
  ...['Software Engineer II', 'Deckhand (Night)', 'C++ Developer', '航海士', 'Purser Trainee'],
  ...['Harbour Intern', 'Lead Deckhand', 'Director of Tides'],
];
const PLACES: Pick<BoardJob, 'places' | 'countries' | 'regions' | 'remote'>[] = [
  { places: ['Ystad'], countries: ['SE'], regions: [], remote: false },
  { places: ['Ystad'], countries: ['PL'], regions: [], remote: false },
  { places: ['Ystad'], countries: ['SE'], regions: [], remote: true },
  { places: ['Kiel, Germany', 'Remote, EU'], countries: ['DE'], regions: ['EU'], remote: true },
  { places: ['Hybrid - Leeds, Scotland Road'], countries: ['GB'], regions: [], remote: false },
  { places: ['Remote, worldwide'], countries: [], regions: ['anywhere'], remote: true },
  {
    places: ['Remote, worldwide except Sweden'],
    countries: [],
    regions: ['anywhere'],
    remote: true,
  },
  { places: [], countries: [], regions: [], remote: false },
];
const asking = (years: number | undefined, languages: string[]): BoardJob['asks'] => ({
  ...{ title: [], terms: [], languages },
  ...(years !== undefined && { years }),
});
const PAY: BoardJob['pay'][] = [
  undefined,
  { currency: 'SEK', min: 45_000, max: 60_000, per: 'month' },
  { currency: 'EUR', min: 50, per: 'hour' },
  { currency: 'EUR', max: 50_000, per: 'year' },
];
const EMPLOYERS: EmployerJobs['employer'][] = [
  { board: 'ashby', name: 'northwind', company: 'Northwind Freight' },
  {
    ...{ board: 'lever', name: 'harbour', company: 'Harbour Ferries' },
    licensed: { GB: 'Harbour Ferries Ltd' },
  },
  { board: 'new-grad', name: 'pilot', company: 'Pilot & Söner' },
];

/** Many jobs at each of the employers, as they are after being a file and back. */
function madeUp(count: number) {
  const pick = picker(7);
  const held = EMPLOYERS.map((employer) => ({
    employer,
    jobs: Array.from({ length: count }, (_, at): BoardJob => {
      const [days, workplace, visa, moves, pay] = [
        pick([undefined, 0.5, 2, 5, 20, 90]),
        pick([undefined, 'remote', 'hybrid', 'onsite'] as const),
        pick([undefined, 'yes', 'no'] as const),
        pick([false, false, true]),
        pick(PAY),
      ];
      const asks = asking(
        pick([undefined, 0, 1, 5]),
        pick([[], ['Swedish'], ['German', 'Danish']]),
      );
      return {
        ...{ job: String(at), title: pick(TITLES), ...pick(PLACES) },
        ...(days !== undefined && { postedAt: daysAgo(days) }),
        ...(workplace !== undefined && { workplace }),
        ...(visa !== undefined && { visa }),
        ...(moves && { relocation: true as const }),
        ...(pay !== undefined && { pay }),
        ...(pick([true, true, false]) && { asks }),
      };
    }),
  }));
  return TableFile.parse(JSON.parse(JSON.stringify(tableOf(held))));
}

/** Each thing a search can ask, every way. */
const EACH: { [K in keyof JobSearch]-?: readonly JobSearch[K][] } = {
  role: [
    ...[
      'pilot',
      'pil',
      'fleet northwind',
      'PLANNER sen',
      'fohr',
      'söner pilot',
      'ilot',
      '航',
      'c++',
    ],
    ...['purser purser', 'engineer ii', 'freight fleet', 'zebra', ' '],
  ],
  where: [
    ...['Ystad', 'Sweden', 'Poland', 'Germany or UK', 'Europe', 'EU', 'Nordics', 'Scotland', 'kie'],
    ...['remote', 'Remote, Sweden', 'anywhere', 'Leeds or remote', 'worldwide', 'Harbourside', ' '],
  ],
  work: ['remote', 'hybrid', 'onsite'],
  from: ['SE', 'DE', 'KE'],
  levels: [...LEVELS.map((level) => [level]), ['mid', 'graduate'], []],
  moving: MOVING,
  languages: [['English'], ['English', 'Swedish'], ['English', 'Danish', 'German']],
  pay: [
    { atLeast: 50_000, currency: 'EUR' },
    { atLeast: 50_001, currency: 'EUR' },
    { atLeast: 700_000, currency: 'SEK' },
  ],
  showsPay: [true, false],
  foundOn: ['Ashby', 'Lever', 'New Grad list', 'Himalayas'],
  posted: Object.keys(POSTED) as (keyof typeof POSTED)[],
};
const alone = Object.entries(EACH).flatMap(([thing, asked]) =>
  asked.map((one): JobSearch => ({ [thing]: one })),
);

describe('searching a table of the board’s jobs', () => {
  const table = openTable(madeUp(300));
  const jobs = Array.from({ length: table.length }, (_, at) => {
    const job = table.jobAt(at);
    if (job === undefined) throw new Error('A made-up job is on a board there is');
    return listedFrom(job);
  });
  const find = tableFinder(table);
  const asList = (search: JobSearch) => {
    const isFound = finder(search, NOW);
    return jobs.map((job) => Number(isFound(job)));
  };

  it('finds what a search of the same jobs as a list does, for each thing asked alone', () => {
    for (const search of alone) {
      expect([...find(search, NOW)], JSON.stringify(search)).toEqual(asList(search));
    }
    // All but eight of those tell some of the jobs from others.
    const telling = alone.filter((search) => new Set(asList(search)).size === 2);
    expect(telling).toHaveLength(alone.length - 8);
  });

  it('finds what a list’s search does for several things together', () => {
    const pick = picker(11);
    for (let tried = 0; tried < 200; tried += 1) {
      const search: JobSearch = Object.assign({}, pick(alone), pick(alone), pick(alone));
      expect([...find(search, NOW)], JSON.stringify(search)).toEqual(asList(search));
    }
  });

  it('finds every job where nothing’s asked, and is asked again as if for the first time', () => {
    expect([...find({}, NOW)]).toEqual(jobs.map(() => 1));
    const [once, again] = [find({ role: 'pilot' }, NOW), find({ role: 'pilot' }, NOW)];
    once.fill(0);
    expect([...again]).toEqual(asList({ role: 'pilot' }));
    expect([...find({ posted: 'day' }, NOW + 60 * 24 * 60 * 60 * 1000)]).toEqual(jobs.map(() => 0));
  });

  it('asks a filter of one job of each kind, not of them all', () => {
    const own = openTable(madeUp(300));
    const jobAt = vi.fn(own.jobAt);
    const findHere = tableFinder({ ...own, jobAt });
    findHere({ pay: { atLeast: 1, currency: 'EUR' } }, NOW);
    expect(jobAt).toHaveBeenCalledTimes(PAY.length);
    findHere({ showsPay: true }, NOW);
    findHere({ role: 'pilot' }, NOW);
    expect(jobAt).toHaveBeenCalledTimes(PAY.length);
  });

  it('never finds a job of an employer on a board this copy doesn’t know', () => {
    const file = madeUp(40);
    const [first, ...rest] = file.employers;
    const newer = { ...file, employers: [{ ...first, board: 'newest' }, ...rest] };
    const some = tableFinder(openTable(TableFile.parse(newer)));
    const all = tableFinder(openTable(file));
    for (const search of [{}, ...alone]) {
      const wanted = [...all(search, NOW)].map((isFound, at) => (at < 40 ? 0 : isFound));
      expect([...some(search, NOW)], JSON.stringify(search)).toEqual(wanted);
    }
  });

  it('finds nothing in a table with no jobs', () => {
    expect(tableFinder(openTable(tableOf([])))({ role: 'pilot', work: 'remote' }, NOW)).toEqual(
      new Uint8Array(),
    );
  });
});
