import { describe, expect, it, vi } from 'vitest';
import {
  currenciesAmong,
  finder,
  LEVELS,
  MOVING,
  movingAmong,
  POSTED,
  sourcesAmong,
  type AskedSearch,
} from '../jobs/search';
import type { BoardJob, EmployerJobs } from './job';
import { listedFrom, type ListedJob } from './listed';
import { openTable, TableFile, tableOf } from './table';
import { saidByTitles } from './table-levels';
import { searchTable } from './table-search';
import { sayingIn, wordsIn } from './table-words';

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
const ALSO: BoardJob['also'][] = [
  ...[undefined, undefined, undefined],
  [{ board: 'new-grad', name: 'freight', job: '4k2' }],
  [
    { board: 'work-at-a-startup', name: 'freight', job: '4021' },
    { board: 'himalayas', name: 'freight', job: 'pilot' },
  ],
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
      const also = pick(ALSO);
      return {
        ...{ job: String(at), title: pick(TITLES), ...pick(PLACES) },
        ...(days !== undefined && { postedAt: daysAgo(days) }),
        ...(workplace !== undefined && { workplace }),
        ...(visa !== undefined && { visa }),
        ...(moves && { relocation: true as const }),
        ...(pay !== undefined && { pay }),
        ...(pick([true, true, false]) && { asks }),
        ...(also !== undefined && { also }),
      };
    }),
  }));
  return TableFile.parse(JSON.parse(JSON.stringify(tableOf(held))));
}

/** Each thing a search can ask, every way. */
const EACH: { [K in keyof AskedSearch]-?: readonly AskedSearch[K][] } = {
  company: ['northwind freight', 'pilot and soner', 'northwind'],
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
  title: ['Pilot', 'senior FLEET planner', ' c++ developer ', '航海士', 'Purser', 'Fleet'],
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
  foundOn: ['Ashby', 'Lever', 'New Grad list', 'Himalayas', 'Work at a Startup', 'Remote OK'],
  posted: Object.keys(POSTED) as (keyof typeof POSTED)[],
};
const alone = Object.entries(EACH).flatMap(([thing, asked]) =>
  asked.map((one): AskedSearch => ({ [thing]: one })),
);

describe('searching a table of the board’s jobs', () => {
  const table = openTable(madeUp(300));
  const jobs = Array.from({ length: table.length }, (_, at) => {
    const job = table.jobAt(at);
    if (job === undefined) throw new Error('A made-up job is on a board there is');
    return listedFrom(job);
  });
  const { find, kindsAmong } = searchTable(table);
  const asList = (search: AskedSearch) => {
    const isFound = finder(search, NOW);
    return jobs.map((job) => Number(isFound(job)));
  };

  it('finds what a search of the same jobs as a list does, for each thing asked alone', () => {
    for (const search of alone) {
      expect([...find(search, NOW)], JSON.stringify(search)).toEqual(asList(search));
    }
    // All but eleven of those tell some of the jobs from others.
    const telling = alone.filter((search) => new Set(asList(search)).size === 2);
    expect(telling).toHaveLength(alone.length - 11);
  });

  it('finds what a list’s search does for several things together', () => {
    const pick = picker(11);
    for (let tried = 0; tried < 200; tried += 1) {
      const search: AskedSearch = Object.assign({}, pick(alone), pick(alone), pick(alone));
      expect([...find(search, NOW)], JSON.stringify(search)).toEqual(asList(search));
    }
  });

  it('looks for a search’s words all in one go, or for as many at once as it can', () => {
    const words = Array.from(
      { length: 33 },
      (_, at) => `${String.fromCharCode(97 + (at % 26))}quay${at < 26 ? 's' : 'x'}`,
    );
    // Every word, and then each time without one of them.
    const titles = [words, ...words.map((_, at) => words.toSpliced(at, 1))];
    const its = openTable(
      tableOf([
        {
          employer: { board: 'ashby', name: 'northwind', company: 'Northwind Freight' },
          jobs: titles.map((title, at) => ({
            ...{ job: String(at), title: title.join(' '), places: [], countries: [], regions: [] },
            remote: false,
          })),
        },
      ]),
    );
    const saying = vi.fn(sayingIn(its, wordsIn(its)));
    const { find: findHere } = searchTable(its, saying);
    const found = (some: readonly string[]) => {
      saying.mockClear();
      const theirs = [...findHere({ role: some.join(' ') }, NOW)];
      return {
        titles: titles.filter((_, at) => theirs[at] === 1),
        looks: saying.mock.calls.length,
      };
    };
    const having = (some: readonly string[]) =>
      titles.filter((title) => some.every((word) => title.includes(word)));
    for (const [count, looks] of [
      [2, 1],
      [16, 1],
      [17, 2],
      [32, 2],
      [33, 3],
    ] as const) {
      const some = words.slice(0, count);
      expect(found(some)).toEqual({ titles: having(some), looks });
    }
  });

  it('finds every job where nothing’s asked, and is asked again as if for the first time', () => {
    expect([...find({}, NOW)]).toEqual(jobs.map(() => 1));
    const [once, again] = [find({ role: 'pilot' }, NOW), find({ role: 'pilot' }, NOW)];
    once.fill(0);
    expect([...again]).toEqual(asList({ role: 'pilot' }));
    expect([...find({ posted: 'day' }, NOW + 60 * 24 * 60 * 60 * 1000)]).toEqual(jobs.map(() => 0));
  });

  it('goes by what the titles say of levels, read once, for the first search that asks', () => {
    const levels = vi.fn(() => saidByTitles(jobs.map(() => 'Senior')));
    const { find: findHere } = searchTable(table, undefined, levels);
    expect([...findHere({ role: 'pilot' }, NOW)]).toEqual(asList({ role: 'pilot' }));
    expect(levels).not.toHaveBeenCalled();
    // They're all of one kind by those, so each is found where the first is.
    const its = LEVELS.filter((level) => asList({ levels: [level] })[0] === 1);
    expect(its).toHaveLength(1);
    for (const level of LEVELS) {
      const is = Number(its.includes(level));
      expect([...findHere({ levels: [level] }, NOW)]).toEqual(jobs.map(() => is));
    }
    expect(levels).toHaveBeenCalledOnce();
  });

  it('asks a filter of one job of each kind, not of them all', () => {
    const own = openTable(madeUp(300));
    const [jobAt, payAt] = [vi.fn(own.jobAt), vi.fn(own.payAt)];
    const { find: findHere, kindsAmong: kindsHere } = searchTable({ ...own, jobAt, payAt });
    findHere({ pay: { atLeast: 1, currency: 'EUR' } }, NOW);
    expect(payAt).toHaveBeenCalledTimes(PAY.length);
    findHere({ showsPay: true }, NOW);
    findHere({ role: 'pilot' }, NOW);
    expect(payAt).toHaveBeenCalledTimes(PAY.length);
    findHere({ foundOn: 'Lever' }, NOW);
    // Each job’s own board, alone or with either of the lists of other boards.
    const kinds = kindsHere('foundOn', findHere({}, NOW));
    expect(kinds).toHaveLength(9);
    expect(jobAt).toHaveBeenCalledTimes(kinds.length);
  });

  it('reads no whole job for what jobs can say in hundreds of thousands of ways', () => {
    const own = openTable(madeUp(300));
    const [jobAt, placeAt] = [vi.fn(own.jobAt), vi.fn(own.placeAt)];
    const { find: findHere, kindsAmong: kindsHere } = searchTable({ ...own, jobAt, placeAt });
    findHere({ work: 'remote' }, NOW);
    const read = placeAt.mock.calls.length;
    expect(read).toBeLessThan(300);
    findHere({ where: 'Sweden' }, NOW);
    expect(placeAt).toHaveBeenCalledTimes(read);
    findHere({ company: 'northwind freight', showsPay: true, posted: 'week' }, NOW);
    expect(jobAt).not.toHaveBeenCalled();
    const all = findHere({}, NOW);
    for (const thing of ['place', 'pay', 'posted'] as const)
      for (const { job } of kindsHere(thing, all)) expect(job).not.toHaveProperty('title');
  });

  it('never finds a job of an employer on a board this copy doesn’t know', () => {
    const file = madeUp(40);
    const [first, ...rest] = file.employers;
    const newer = { ...file, employers: [{ ...first, board: 'newest' }, ...rest] };
    const { find: some } = searchTable(openTable(TableFile.parse(newer)));
    const { find: all } = searchTable(openTable(file));
    for (const search of [{}, ...alone]) {
      const wanted = [...all(search, NOW)].map((isFound, at) => (at < 40 ? 0 : isFound));
      expect([...some(search, NOW)], JSON.stringify(search)).toEqual(wanted);
    }
  });

  it('finds nothing in a table with no jobs', () => {
    const none = searchTable(openTable(tableOf([])));
    expect(none.find({ role: 'pilot', work: 'remote' }, NOW)).toEqual(new Uint8Array());
    expect(none.kindsAmong('pay', new Uint8Array())).toEqual([]);
  });

  it('says how many jobs there are of each kind, which is what a count of them all comes to', () => {
    for (const search of [{}, { role: 'pilot' }, { work: 'hybrid', showsPay: true }] as const) {
      const among = find(search, NOW);
      const found = jobs.filter((_, at) => among[at] === 1);
      const counted = <Of, T>(
        kinds: readonly { job: Of; count: number }[],
        count: (some: Of[], standsFor: (at: number) => number) => T,
      ) =>
        count(
          kinds.map(({ job }) => job),
          (at) => kinds[at]?.count ?? 0,
        );
      expect(counted(kindsAmong('foundOn', among), sourcesAmong)).toEqual(sourcesAmong(found));
      expect(counted(kindsAmong('pay', among), currenciesAmong)).toEqual(currenciesAmong(found));
      expect(counted(kindsAmong('moving', among), movingAmong)).toEqual(movingAmong(found));
      const asked = ({ said }: ListedJob) => said?.languages?.join(' and ');
      expect(
        new Map(kindsAmong('languages', among).map(({ job, count }) => [asked(job), count])),
      ).toEqual(new Map([...Map.groupBy(found, asked)].map(([its, { length }]) => [its, length])));
    }
  });

  it('gives no kind that none of the jobs asked about are', () => {
    const lever = find({ foundOn: 'Lever' }, NOW);
    const boardsOf = ({ source, alsoOn }: ListedJob) =>
      [source, ...alsoOn.map((also) => also.source)].join(' and ');
    const theirs = Map.groupBy(jobs.slice(300, 600), boardsOf);
    expect(theirs.size).toBe(3);
    const kinds = kindsAmong('foundOn', lever).map(({ job, count }) => [boardsOf(job), count]);
    expect(new Map(kinds as [string, number][])).toEqual(
      new Map([...theirs].map(([its, { length }]) => [its, length])),
    );
    expect(kindsAmong('foundOn', new Uint8Array(table.length))).toEqual([]);
  });
});
