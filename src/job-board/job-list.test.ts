import { describe, expect, it, vi } from 'vitest';
import { foundOnBoard, Job, type JobInput } from '../jobs/job';
import {
  askingOnlyFor,
  currenciesAmong,
  finder,
  type JobSearch,
  movingAmong,
  sourcesAmong,
} from '../jobs/search';
import { pageOf } from '../lib/pages';
import type { BoardJob, EmployerJobs } from './job';
import {
  type KeptRead,
  type ListFits,
  type ListOf,
  listsOver,
  type PageAsked,
  type RowOf,
  type SearchedBy,
} from './job-list';
import { isOnBoard, listedFrom, type ListedJob } from './listed';
import { HOUR, openTable, TableFile, tableOf } from './table';
import { AWAY, keptBeside, THERE } from './table-kept';
import { sayingIn, wordsIn } from './table-words';

const NOW = Date.parse('2027-03-01T12:00:00Z');
const hoursAgo = (hours: number) => NOW - hours * HOUR;
const HOW_MANY = 60;

/** Something made up for a job from its place, in no step with what else is. */
const pick = <T>(of: readonly T[], at: number, by: number): T => {
  const mixed = Math.imul(at + by, 2_654_435_761) >>> 9;
  return of[mixed % of.length] as T;
};

const EMPLOYERS: EmployerJobs['employer'][] = [
  { board: 'ashby', name: 'northwind', company: 'Northwind Freight' },
  { board: 'lever', name: 'harbour', company: ' harbour Ferries', licensed: { GB: 'Harbour' } },
  { board: 'startup-jobs', name: 'pike', company: 'Pike and Harrow' },
  { board: 'new-grad', name: 'freight', company: 'NORTHWIND FREIGHT ' },
];

const madeUp = (employer: number, at: number): BoardJob => {
  const of = <T>(some: readonly T[], by: number) => pick(some, at + employer * 1_000, by);
  const country = of(['SE', 'DE', 'GB'], 1);
  const hours = of([undefined, 3, 3, 30, 200, 900], 2);
  const visa = of([undefined, undefined, 'yes', 'no'] as const, 3);
  const pay = of([undefined, { currency: 'SEK', min: 50_000 }, { currency: 'EUR', max: 90 }], 4);
  const languages = of([[], [], ['Swedish'], ['German', 'Danish']], 5);
  return {
    job: employer === 2 ? `purser-${String(at + 1)}` : String(at),
    title: of(['Purser', 'Senior Purser', 'Night Cook', 'Harbour Pilot', 'Diver'], 6),
    places: of([['Ystad'], ['Ystad', 'Haarlem'], ['Haarlem', 'Peachquay'], ['Boise, ID'], []], 9),
    ...{ countries: [country], regions: [], remote: of([true, false], 7) },
    foundAt: hoursAgo(of([1, 50, 100], 8)),
    ...(hours !== undefined && { postedAt: hoursAgo(hours) }),
    ...(visa !== undefined && { visa }),
    ...(pay !== undefined && { pay: { ...pay, per: 'year' as const } }),
    asks: { title: [], terms: [], languages },
  };
};
const KELPLINE = { board: 'ashby', name: 'kelpline', company: 'Kelpline' } as const;
const HELD = EMPLOYERS.map((employer, its) => ({
  employer,
  jobs: Array.from({ length: HOW_MANY }, (_, at) => madeUp(its, at)),
}));
const FILE = TableFile.parse(JSON.parse(JSON.stringify(tableOf(HELD))));
const TABLE = openTable(FILE);
const onBoard = (at: number) => {
  const filed = TABLE.jobAt(at);
  if (filed === undefined) throw new Error('A made-up job is on a board there is');
  return listedFrom(filed);
};

const kept = (at: number, over: Partial<JobInput> & { id?: string; createdAt?: number } = {}) =>
  Job.parse({
    ...{ id: `mine ${String(at)}`, createdAt: hoursAgo(at * 2) + at * 1_000, updatedAt: 0 },
    ...{ source: 'remote-ok', sourceId: String(at), title: 'Diver', company: 'Kelpline' },
    ...{ place: 'Ystad', listing: 'https://example.com/diver' },
    ...over,
  });
/** One they keep that the board has too, from the board or from the feed. */
const same = (at: number, from: 'board' | 'feed') => {
  const { id, source, sourceId, title, company } = onBoard(at);
  return kept(at, { ...(from === 'board' && { id }), source, sourceId, title, company });
};
const ALSO = { source: 'hacker-news', sourceId: '7', listing: 'https://example.com/7' };
const MINE = [
  ...[kept(1), kept(2, { company: 'northwind freight' }), kept(45), kept(3, { place: 'Kiel' })],
  // Two in one hour, the later last, and one with no company.
  ...[kept(5, { alsoOn: [ALSO] }), kept(6, { createdAt: hoursAgo(10) + 9_000, company: '' })],
  ...[same(4, 'board'), same(70, 'feed'), same(130, 'board'), same(71, 'feed')],
];

const BESIDE = keptBeside(TABLE, MINE, { isWhole: true });
const LOOK = { feed: hoursAgo(40), files: hoursAgo(60), startupJobs: hoursAgo(10) };
const lacks = (languages: readonly string[]) => languages.find((one) => one !== 'German');
const scoreAt = (at: number) => pick([undefined, 0, 35, 69, 70, 71, 100], at, 9);
const read = (at: number, languages: readonly string[] | undefined): KeptRead => {
  const score = scoreAt(at + 500);
  const asksFor = score === undefined ? undefined : lacks(languages ?? []);
  return {
    ...(score !== undefined && { score }),
    ...(asksFor !== undefined && { asksFor }),
    ...(languages !== undefined && { languages }),
  };
};
const FITS: ListFits = {
  kept: new Map(
    // One says its language in its posting alone, and one has no posting to read.
    BESIDE.kept.map(({ id, said }, at) => [
      id,
      at === 1 ? {} : read(at, said?.languages ?? (at === 0 ? ['Swedish'] : undefined)),
    ]),
  ),
  known: new Set(BESIDE.kept.map(({ id }) => id)),
  table: Uint8Array.from({ length: TABLE.length }, (_, at) => (scoreAt(at) ?? -1) + 1),
  lacks,
};
const OF: ListOf = { kept: BESIDE.kept, same: BESIDE.same, look: LOOK, fits: FITS };

/** The same jobs as a list of them all, and each thing about them worked out one at a time. */
const LISTED: ListedJob[] = Array.from({ length: TABLE.length }, (_, at) => at).flatMap((at) =>
  BESIDE.same.has(at) ? [] : [onBoard(at)],
);
const newestFirst = (jobs: readonly ListedJob[]) =>
  jobs.toSorted((one, other) => other.createdAt - one.createdAt);
const ALL = newestFirst([...BESIDE.kept, ...LISTED]);
const places = new Map(Array.from({ length: TABLE.length }, (_, at) => [onBoard(at).id, at]));
const scoreOf = (job: ListedJob) =>
  isOnBoard(job) ? scoreAt(places.get(job.id) ?? -1) : FITS.kept.get(job.id)?.score;
const languagesOf = (job: ListedJob) => job.said?.languages ?? FITS.kept.get(job.id)?.languages;
const isNew = (job: ListedJob) => {
  if (!isOnBoard(job)) return job.createdAt > LOOK.feed && !foundOnBoard(job);
  const seenAt = job.source === 'startup-jobs' ? LOOK.startupJobs : LOOK.files;
  return (job.foundAt ?? 0) > seenAt;
};
const rowOf = (job: ListedJob) => {
  const score = scoreOf(job);
  const languages = languagesOf(job);
  const asksFor = score === undefined ? undefined : lacks(languages ?? []);
  return {
    ...{ job, isNew: isNew(job) },
    // Where only its own posting says them.
    ...(languages !== undefined && job.said?.languages === undefined && { languages }),
    ...(score !== undefined && { score }),
    ...(asksFor !== undefined && { asksFor }),
  };
};
const sameCompany = (one: ListedJob, other: ListedJob) =>
  one.company.trim().toLowerCase() === other.company.trim().toLowerCase();
const isOneJob = (one: ListedJob, other: ListedJob) =>
  sameCompany(one, other) && one.title.toLowerCase() === other.title.toLowerCase();
/** The jobs without those that are one before them in another place. */
const eachOnce = (jobs: readonly ListedJob[]) =>
  jobs.filter((job, at) => jobs.findIndex((one) => isOneJob(one, job)) === at);
const placesIn = ({ place }: ListedJob) => place.split('; ').filter(Boolean);
/** The rows of jobs in an order: each once with what else it is, or all of them where they're one. */
const rowsOf = (jobs: readonly ListedJob[]): RowOf[] => {
  const different = eachOnce(jobs);
  if (different.length === 1) return jobs.map(rowOf);
  return different.map((job) => {
    const its = jobs.filter((one) => isOneJob(one, job));
    const inAll = new Set(its.flatMap(placesIn));
    const there = inAll.difference(new Set(placesIn(job)));
    const others = { count: its.length - 1, places: there.size, inAll: inAll.size };
    return { ...rowOf(job), ...(its.length > 1 && { others }) };
  });
};
const BEST_FIRST = ALL.toSorted((one, other) => (scoreOf(other) ?? -1) - (scoreOf(one) ?? -1));

const SEARCHES: JobSearch[] = [
  {},
  ...[{ role: 'purser' }, { where: 'Sweden or UK' }, { work: 'remote' }, { posted: 'week' }],
  ...[{ languages: ['English'] }, { languages: ['English', 'German', 'Danish'] }],
  ...[{ foundOn: 'Remote OK' }, { foundOn: 'Lever', showsPay: true }, { moving: 'sponsors' }],
  ...([{ role: 'zebra' }, { where: 'Kiel' }, { from: 'SE' }] as const),
] as JobSearch[];
const NONE_SENT: ReadonlySet<string> = new Set();
const asked = (over: Partial<PageAsked> = {}): PageAsked => ({
  ...{ search: {}, now: NOW, order: 'newest', page: 1, size: 25, sent: NONE_SENT },
  ...over,
});

describe('a table made ready for a search', () => {
  /** The made-up table, and how often a job's own is read of it since it was last asked. */
  const counted = () => {
    let reads = 0;
    const jobs = new Proxy(TABLE.jobs, {
      get: (of, name) => {
        reads += 1;
        return Reflect.get(of, name) as unknown;
      },
    });
    const placeAt = (at: number) => {
      reads += 1;
      return TABLE.placeAt(at);
    };
    const payAt = (at: number) => {
      reads += 1;
      return TABLE.payAt(at);
    };
    const sinceThen = () => {
      const those = reads;
      reads = 0;
      return those;
    };
    return { table: { ...TABLE, jobs, placeAt, payAt }, sinceThen };
  };
  const WAYS: [SearchedBy, JobSearch][] = [
    ['role', { role: 'pilot' }],
    ['where', { where: 'haarlem' }],
    ['work', { work: 'onsite' }],
    ['levels', { levels: ['senior'] }],
    ['moving', { moving: 'sponsors' }],
    ['languages', { languages: ['English', 'Swedish'] }],
    ['pay', { pay: { atLeast: 40_000, currency: 'SEK' } }],
    ['posted', { posted: 'month' }],
    ['foundOn', { foundOn: 'Lever' }],
  ];

  it.each(WAYS)(
    'has all that’s asked of each job by “%s” read once, before it is',
    (by, search) => {
      const { table, sinceThen } = counted();
      const lists = listsOver(table);
      /** A list with its first page drawn. */
      const drawn = () => {
        const list = lists(OF);
        list.page(asked({ size: 0 }));
        sinceThen();
        return list;
      };
      const list = drawn();
      list.ready(by);
      expect(sinceThen()).toBeGreaterThanOrEqual(TABLE.length);
      // Asked again, it's as it is the second time: all that's read then is of what it found.
      const reads = [1, 2].map(() => {
        list.page(asked({ search, size: 0 }));
        return sinceThen();
      });
      expect(reads[0]).toBe(reads[1]);
      // It's of the table, so it's there for the list that takes this one's place.
      const next = drawn();
      next.ready(by);
      expect(sinceThen()).toBe(0);
      const without = listsOver(TABLE)(OF).page(asked({ search }));
      expect(next.page(asked({ search }))).toEqual(without);
    },
  );
});

describe('the list over the board’s table', () => {
  const list = listsOver(TABLE)(OF);

  it('has each page of what a search finds, in each order, as a list of them all does', () => {
    for (const search of SEARCHES) {
      const isFound = finder(search, NOW, languagesOf);
      for (const [order, jobs] of [
        ['newest', ALL],
        ['fit', BEST_FIRST],
      ] as const) {
        const found = jobs.filter(isFound);
        const rows = rowsOf(found);
        const pages = [1, 2, 3].map((page) => list.page(asked({ search, order, page })));
        const said = JSON.stringify({ search, order });
        expect(
          pages.map(({ rows }) => rows),
          said,
        ).toEqual(pages.map(({ at }) => rows.slice(at.from, at.to)));
        for (const [before, page] of pages.entries()) {
          expect(page, said).toMatchObject({
            ...{ at: pageOf(before + 1, rows.length, 25), rowCount: rows.length },
            ...{ found: found.length, elsewhere: 0 },
          });
        }
      }
    }
    // Each but the first and the one for a zebra tells some of the jobs from others.
    const few = SEARCHES.filter((search) => {
      const { length } = ALL.filter(finder(search, NOW, languagesOf));
      return length > 0 && length < ALL.length;
    });
    expect(few).toHaveLength(SEARCHES.length - 2);
  });

  it('has one row for a job in many places, and says how many others there are of those found', () => {
    const night = (at: number, places: string[], over: Partial<BoardJob> = {}) => ({
      ...{ job: String(at), title: 'Night Cook', places, countries: ['SE'], regions: [] },
      ...{ remote: false, postedAt: hoursAgo(at), ...over },
    });
    const jobs = [
      ...[night(1, ['Ystad', 'Haarlem']), night(2, ['Haarlem'], { title: 'NIGHT cook' })],
      ...[night(3, ['Peachquay', 'Ystad']), night(4, ['Peachquay', 'Saltwell'])],
      ...[night(5, ['Ystad'], { title: 'Purser' }), night(6, ['Ystad'], { title: 'Purser' })],
      ...[night(7, []), night(8, ['Ystad'], { title: 'Diver' })],
    ];
    const some = listsOver(openTable(tableOf([{ employer: KELPLINE, jobs }])));
    const mine = kept(9, { title: 'Night Cook', place: 'Kiel; Ystad', company: 'Kelpline B.V.' });
    const its = some({ kept: [mine], same: new Set(), look: LOOK });
    const rows = (over: Partial<PageAsked> = {}) =>
      its.page(asked(over)).rows?.map(({ job, others }) => [job.sourceId.split('/').pop(), others]);
    expect(rows()).toEqual([
      ['1', { count: 5, places: 3, inAll: 5 }],
      ['5', { count: 1, places: 0, inAll: 1 }],
      ['8', undefined],
    ]);
    // Its pages are of rows, and the count of jobs.
    const second = its.page(asked({ page: 2, size: 2 }));
    expect(second).toMatchObject({ at: pageOf(2, 3, 2), found: 9, rowCount: 3 });
    expect(second.rows?.map(({ job }) => job.title)).toEqual(['Diver']);
    // On a job's own page it's the same, whichever of them it is.
    const own = (id: string) => its.othersOf(`board|ashby|kelpline/${id}`);
    expect(own('1')).toEqual({ count: 5, places: 3, inAll: 5 });
    expect(own('2')).toEqual({ count: 5, places: 4, inAll: 5 });
    expect(own('6')).toEqual({ count: 1, places: 0, inAll: 1 });
    expect([own('8'), its.othersOf('gone')]).toEqual([undefined, undefined]);
    // The first of those found, with what else was.
    expect(rows({ search: { where: 'Peachquay or Kiel', role: 'k' } })).toEqual([
      ['3', undefined],
      ['4', undefined],
      ['9', undefined],
    ]);
    expect(rows({ search: { where: 'Ystad' } })).toEqual([
      ['1', { count: 2, places: 2, inAll: 4 }],
      ['5', { count: 1, places: 0, inAll: 1 }],
      ['8', undefined],
    ]);
  });

  it('counts every place of a job that’s in more than there’s room to name', () => {
    const at = { countries: ['SE'], regions: [], remote: false };
    const forty = Array.from({ length: 40 }, (_, pier) => `Pier ${String(pier + 1)}, Harbourside`);
    const jobs = [
      { job: '1', title: 'Night Cook', places: forty, postedAt: NOW, ...at },
      { job: '2', title: 'Night Cook', places: ['Ystad'], postedAt: hoursAgo(1), ...at },
      { job: '3', title: 'Purser', places: ['Ystad'], postedAt: hoursAgo(2), ...at },
    ];
    const table = openTable(tableOf([{ employer: KELPLINE, jobs }]));
    const [row] =
      listsOver(table)({ kept: [], same: new Set(), look: LOOK }).page(asked()).rows ?? [];
    expect(row?.job.place.split('; ').length).toBeLessThan(20);
    expect(row?.others).toEqual({ count: 1, places: 1, inAll: 41 });
  });

  it('has a row for each place of the one job there is, which has no other to make room for', () => {
    const jobs = Array.from({ length: 40 }, (_, at) => ({
      ...{ ...madeUp(0, at), job: String(at), title: 'Night Cook', postedAt: hoursAgo(at) },
    }));
    const some = listsOver(openTable(tableOf([{ employer: KELPLINE, jobs }])));
    const list = some({ kept: [], same: new Set(), look: LOOK });
    const { rows, ...page } = list.page(asked({ page: 2 }));
    expect(rows?.map(({ job }) => job.sourceId)).toEqual(
      jobs.slice(25).map(({ job }) => `kelpline/${job}`),
    );
    expect(rows?.some(({ others }) => others !== undefined)).toBe(false);
    expect(page).toMatchObject({ at: pageOf(2, 40, 25), found: 40, rowCount: 40 });
    const table = new Uint8Array(40).fill(91);
    const fitting = some({ ...OF, kept: [], same: new Set(), fits: { ...FITS, table } });
    const best = (sent: string[]) =>
      fitting
        .page(asked({ order: 'fit', sent: new Set(sent) }))
        .best?.split('/')
        .pop();
    expect([best([]), best(['board|ashby|kelpline/0'])]).toEqual(['0', '1']);
  });

  it('has a job whose board has its date wrong before or after the others', () => {
    const YEAR = 365 * 24 * HOUR;
    const posted = [undefined, NOW, NOW + 100 * YEAR, NOW - HOUR, NOW + 90 * YEAR, NOW + YEAR];
    const jobs = posted.map((at, which) => ({
      ...madeUp(0, which),
      ...{ job: String(which), title: `Purser ${String(which)}`, postedAt: at },
    }));
    const some = listsOver(openTable(tableOf([{ employer: KELPLINE, jobs }])));
    const early = kept(0, { title: 'Early', createdAt: 0 });
    const list = some({ ...OF, kept: [early], same: new Set(), fits: undefined });
    const titles = list.page(asked()).rows?.map(({ job }) => job.title);
    expect(titles?.map((title) => title.replace('Purser ', ''))).toEqual([
      ...['2', '4', '5', '1', '3'],
      ...['Early', '0'],
    ]);
  });

  it('says which is the best of a page’s search: the first that fits well and isn’t sent', () => {
    const strong = eachOnce(BEST_FIRST)
      .filter((job) => (scoreOf(job) ?? 0) >= 70)
      .map(({ id }) => id);
    const best = (sent: readonly string[], over: Partial<PageAsked> = {}) =>
      list.page(asked({ order: 'fit', sent: new Set(sent), ...over })).best;
    expect(best([])).toBe(strong[0]);
    // On any page, and the next of them once it's sent, till there's none.
    expect(best([], { page: 3 })).toBe(strong[0]);
    expect(best(strong.slice(0, 2))).toBe(strong[2]);
    expect(best(strong.slice(0, -1))).toBe(strong.at(-1));
    expect(best(strong)).toBeUndefined();
    expect(best([], { search: { role: 'zebra' } })).toBeUndefined();
    // Newest first none is, though the newest fits well.
    const table = new Uint8Array(TABLE.length).fill(101);
    const alike = listsOver(TABLE)({ ...OF, kept: [], fits: { ...FITS, table } });
    expect(alike.page(asked({ order: 'fit' })).best).toBeDefined();
    expect(alike.page(asked()).best).toBeUndefined();
  });

  it('counts what there is among them all, as the page’s own counts do', () => {
    const { languages, ...all } = list.all();
    expect(list.all().languages).toBe(languages);
    const scored = ALL.flatMap((job) => scoreOf(job) ?? []);
    expect(all).toEqual({
      ...{ count: ALL.length, everywhere: ALL.length },
      tally: { scored: scored.length, strong: scored.filter((score) => score >= 70).length },
      hasKept: true,
      boards: 6,
      sources: sourcesAmong(ALL),
      currencies: currenciesAmong(ALL),
      moving: movingAmong(ALL),
    });
    for (const theirs of [[], ['Swedish'], ['German', 'Danish']]) {
      const onlyThose = ALL.filter((job) =>
        (languagesOf(job) ?? []).every((one) => theirs.includes(one)),
      );
      expect(askingOnlyFor(languages, theirs)).toBe(onlyThose.length);
    }
    expect(languages).toHaveLength(3);
  });

  it('counts the languages of the jobs like one they keep by what the board says of those', () => {
    // The first in the table that says none stands for all that say none, and its own posting does.
    const first = Array.from({ length: TABLE.length }, (_, at) => at).find(
      (at) => onBoard(at).said.languages === undefined,
    );
    const mine = same(first ?? -1, 'board');
    const { kept: its, same: places } = keptBeside(TABLE, [mine], { isWhole: true });
    const known = {
      known: new Set([mine.id]),
      kept: new Map([[mine.id, { languages: ['Finnish'] }]]),
    };
    const of = { kept: its, same: places, look: LOOK, fits: { ...FITS, ...known } };
    const { languages } = listsOver(TABLE)(of).all();
    const silent = Array.from({ length: TABLE.length }, (_, at) => onBoard(at).said.languages);
    expect(languages).toContainEqual({ asked: ['Finnish'], count: 1 });
    expect(languages).toContainEqual({
      count: silent.filter((asked) => asked === undefined).length - 1,
    });
  });

  it('finds a job by its address: its id, or one of the listings it’s kept as', () => {
    for (const job of ALL) expect(list.jobAt(job.id)).toEqual(rowOf(job));
    // One kept from the feed that the board has is at its address there too.
    const fromFeed = BESIDE.kept.find(({ id }) => id === 'mine 70');
    expect(fromFeed?.said).toBeDefined();
    expect(list.jobAt(onBoard(70).id)?.job).toBe(fromFeed);
    for (const none of ['mine 9', '70', 'board|ashby|northwind/900', 'remote-ok|1']) {
      expect(list.jobAt(none)).toBeUndefined();
    }
  });

  it('finds each of two they keep that the board has as one job', () => {
    const there = { source: 'work-at-a-startup', sourceId: 'freight/7' };
    const also = [{ board: 'work-at-a-startup' as const, name: 'freight', job: '7' }];
    const [employer] = EMPLOYERS;
    if (employer === undefined) throw new Error('No employer');
    const both = openTable(tableOf([{ employer, jobs: [{ ...madeUp(0, 7), also }] }]));
    const { source, sourceId } = onBoard(7);
    const [own, other] = [{ source, sourceId }, there].map((listing, at) =>
      kept(at, { ...listing, id: `board|${listing.source}|${listing.sourceId}` }),
    );
    if (own === undefined || other === undefined) throw new Error('None kept');
    const mine = keptBeside(both, [own, other], { isWhole: true });
    // Neither takes the other's listing for its own.
    expect(mine.kept.map(({ listed }) => listed.length)).toEqual([1, 1]);
    expect(mine.toJoin()).toEqual([]);
    const list = listsOver(both)({ ...mine, look: LOOK });
    for (const { id } of [own, other]) expect(list.jobAt(id)?.job.id).toBe(id);
    // One of them kept is at the other's address too.
    const { kept: alone, same: its } = keptBeside(both, [own], { isWhole: true });
    const less = listsOver(both)({ kept: alone, same: its, look: LOOK });
    expect(less.jobAt(other.id)?.job.id).toBe(own.id);
  });

  it('finds one they keep that isn’t listed by its address alone', () => {
    const [gone, also] = [kept(9), kept(8, { alsoOn: [{ ...ALSO, sourceId: '8' }] })];
    const some = listsOver(TABLE)({ ...OF, unlisted: [gone, also, kept(1, { title: 'Cook' })] });
    expect(some.jobAt('mine 9')).toEqual({ job: gone, isNew: false });
    expect(some.jobAt('board|remote-ok|9')?.job).toBe(gone);
    expect(some.jobAt('board|hacker-news|8')?.job).toBe(also);
    expect(some.jobAt('mine 1')).toEqual(list.jobAt('mine 1'));
    expect(some.jobAt('mine 10')).toBeUndefined();
    expect(some.all()).toEqual(list.all());
    expect(some.page(asked({ size: 500 }))).toEqual(list.page(asked({ size: 500 })));
    expect(some.atCompanyOf(gone, 9)).toEqual(list.atCompanyOf(gone, 9));
  });

  it('finds one they keep as they keep it, where the table has it and it isn’t listed', () => {
    const { source, sourceId } = onBoard(7);
    const mine = kept(7, { source, sourceId, title: 'Night Purser' });
    const there = new Uint8Array(TABLE.length).fill(1).with(7, 0);
    const some = listsOver(TABLE)({ ...OF, there, unlisted: [mine] });
    expect(some.jobAt(onBoard(7).id)).toEqual({ job: mine, isNew: false });
    expect(some.jobAt(mine.id)?.job).toBe(mine);
    // One of the table's alone is found as it is there, listed or not.
    const alone = listsOver(TABLE)({ ...OF, there }).jobAt(onBoard(7).id);
    expect(alone?.job).toEqual(onBoard(7));
  });

  it('answers the same with the board’s jobs given beside the kept ones, over no table', () => {
    const none = listsOver(openTable(tableOf([])));
    const reads = ALL.map(
      (job) => [job.id, { ...rowOf(job), languages: languagesOf(job) }] as const,
    );
    const kept = new Map(reads);
    const fits = { known: new Set(kept.keys()), kept, table: new Uint8Array(), lacks };
    const beside = none({ kept: ALL, same: new Set(), look: LOOK, fits });
    for (const search of SEARCHES) {
      for (const order of ['newest', 'fit'] as const) {
        const page = asked({ search, order, page: 2 });
        expect(beside.page(page), JSON.stringify({ search, order })).toEqual(list.page(page));
      }
    }
    const { languages, ...all } = beside.all();
    const { languages: asking, ...rest } = list.all();
    expect(all).toEqual(rest);
    expect(new Set(languages)).toEqual(new Set(asking));
    for (const job of ALL) {
      expect(beside.jobAt(job.id)).toEqual(list.jobAt(job.id));
      expect(beside.atCompanyOf(job, 4)).toEqual(list.atCompanyOf(job, 4));
    }
    // With none but the board's, none is theirs.
    expect(none({ kept: LISTED, same: new Set(), look: LOOK }).all().hasKept).toBe(false);
  });

  it('finds the jobs at a company named after “at” alone, and those with the words where none is', () => {
    const rowsFor = (role: string, search: JobSearch = {}) =>
      list.page(asked({ search: { ...search, role }, size: 500 })).rows;
    const at = (name: string) => ALL.filter(({ company }) => company.trim().toLowerCase() === name);
    const northwind = at('northwind freight');
    expect(rowsFor('at Northwind Freight')).toEqual(rowsOf(northwind));
    expect(rowsFor('Purser at NORTHWIND FREIGHT, Inc')).toEqual(
      rowsOf(northwind.filter(({ title }) => title.includes('Purser'))),
    );
    expect(rowsFor('at northwind freight', { foundOn: 'Ashby' })).toEqual(
      rowsOf(northwind.filter(({ source }) => source === 'ashby')),
    );
    // One only they keep a job of.
    expect(rowsFor('at Kelpline')).toEqual(rowsOf(at('kelpline')));
    expect(at('kelpline')).not.toEqual([]);
    // Nobody's called Northwind, and there's no word that starts with "at".
    expect(rowsFor('at Northwind')).toEqual([]);
    const sea = [
      ...[kept(1, { title: 'Cook at Sea' }), kept(2, { title: 'Sea Cook' })],
      ...[kept(3, { company: 'Fjørdvik' }), kept(4, { company: 'Fjordvik AS' })],
    ];
    const some = listsOver(TABLE)({ ...OF, kept: sea });
    const found = some.page(asked({ search: { role: 'cook at sea' } })).rows;
    expect(found?.map(({ job }) => job)).toEqual([sea[0]]);
    // In plain letters, as the search's words are.
    expect(some.page(asked({ search: { role: 'at fjordvik' } })).found).toBe(2);
    expect(some.page(asked({ search: { role: 'at Fjørdvik' } })).found).toBe(2);
    expect(some.atCompanyOf({ id: 'gone', company: 'Fjordvik' }, 9).count).toBe(2);
    // One only the board has jobs of.
    const { found: count } = some.page(asked({ search: { role: 'at Harbour Ferries' } }));
    expect(count).toBe(HOW_MANY - [...BESIDE.same].filter((at) => at >= 60 && at < 120).length);
  });

  it('says which company the words name, its jobs however they’re looked for, and if others have the words', () => {
    const others = kept(9, { title: 'Diver for Kelpline', company: 'Pike and Harrow' });
    const some = listsOver(TABLE)({ ...OF, kept: [...BESIDE.kept, others] });
    const named = (search: JobSearch) => some.page(asked({ search })).company;
    const count = ALL.filter(({ company }) => company === 'Kelpline').length;
    const none = { name: 'Kelpline', count };
    const kelpline = { ...none, foundAt: 'here' };
    expect(named({ role: 'kelpline' })).toEqual({ ...kelpline, isMixed: true });
    expect(named({ role: ' KELPLINE, Ltd ' })).toEqual({ ...kelpline, isMixed: false });
    expect(named({ role: 'at kelpline' })).toEqual({ ...kelpline, isMixed: false });
    expect(named({ role: 'cook at Kelpline' })).toEqual({ ...none, isMixed: false });
    // With only its own jobs found, or none of them.
    expect(named({ role: 'kelpline', where: 'Kiel' })).toEqual({ ...kelpline, isMixed: false });
    expect(named({ role: 'kelpline', levels: ['intern'] })).toEqual({ ...none, isMixed: false });
    // Fewer of its own than it has, and of others' with them; or others' only in other countries.
    const inKiel = { search: { role: 'kelpline', where: 'Kiel' } };
    const mixed = { title: 'Kelpline Diver', company: 'Pike and Harrow', place: 'Kiel' };
    const two = listsOver(TABLE)({ ...OF, kept: [...BESIDE.kept, kept(9, mixed)] });
    expect(two.page(asked(inKiel))).toMatchObject({ found: 2, company: { count, isMixed: true } });
    const away = listsOver(TABLE)({ ...OF, away: [others] });
    const { found, company } = away.page(asked({ search: { role: 'kelpline' } }));
    expect([found, company]).toEqual([count, { ...kelpline, isMixed: true }]);
    // Its own only in countries they don't look in, or none at all with the rest of the search.
    const abroad = kept(8, { title: 'Diver', company: 'Tidewater', place: 'Kiel' });
    const tide = listsOver(TABLE)({
      ...OF,
      kept: [kept(9, { title: 'Tidewater Diver', company: 'Kelpline', place: 'Ystad' })],
      away: [abroad],
    });
    const tidewater = { name: 'Tidewater', count: 1, isMixed: true };
    const at = (search: JobSearch) =>
      tide.page(asked({ search: { role: 'tidewater', ...search } })).company;
    expect(at({})).toEqual({ ...tidewater, foundAt: 'elsewhere' });
    expect(at({ where: 'Ystad' })).toEqual(tidewater);
    expect(at({ where: 'Kiel' })).toEqual({ ...tidewater, isMixed: false, foundAt: 'here' });
    // The board's, by the name it has there.
    const harbour = ALL.filter(({ company }) => company.trim() === 'harbour Ferries').length;
    expect(named({ role: 'Harbour ferries' })).toEqual({
      ...{ name: 'harbour Ferries', count: harbour, isMixed: false, foundAt: 'here' },
    });
    // In plain letters, by the name it's written with.
    const sea = listsOver(TABLE)({ ...OF, kept: [kept(9, { company: 'Fjørdvik' })] });
    for (const role of ['fjordvik', 'Fjørdvik']) {
      expect(sea.page(asked({ search: { role } })).company, role).toEqual({
        ...{ name: 'Fjørdvik', count: 1, isMixed: false, foundAt: 'here' },
      });
    }
    for (const role of ['', ' ', '!', 'diver', 'kelp', 'at kelp', 'kelpline diver']) {
      expect(named({ role }), role).toBeUndefined();
    }
    expect(named({})).toBeUndefined();
  });

  it('finds a company’s jobs however its name is typed, with the rest of the search', () => {
    const its = [
      ...[
        kept(1, { company: 'Kelpline' }),
        kept(2, { company: 'Kelpline B.V.', title: 'Cook', place: 'Kiel' }),
      ],
      ...[kept(3, { company: 'AT&Tide' }), kept(4, { company: 'Pike and Harrow' })],
      kept(5, { title: 'Purser for Kelpline Ltd', company: 'Fjordvik' }),
    ];
    const some = listsOver(openTable(tableOf([])))({ kept: its, same: new Set(), look: LOOK });
    const found = (search: JobSearch) =>
      some.page(asked({ search })).rows?.map(({ job }) => job.sourceId);
    // The words find the last one alone, whose title has them all.
    expect(found({ role: 'Kelpline Ltd' })).toEqual(['1', '2', '5']);
    expect(found({ role: 'Kelpline Ltd', where: 'Kiel' })).toEqual(['2']);
    expect(found({ role: 'at and tide' })).toEqual(['3']);
    expect(found({ role: 'at & tide' })).toEqual(['3']);
    expect(found({ role: 'Pike & Harrow Limited' })).toEqual(['4']);
    // Words that are more than a name, or none that's there, are only looked for.
    expect(found({ role: 'purser kelpline ltd' })).toEqual(['5']);
    expect(found({ role: 'Tidewater Ltd' })).toEqual([]);
    // The board's own, as well as those they keep.
    const named = { ...madeUp(0, 0), title: 'Purser for Pike & Harrow Ltd' };
    const held = [...HELD, { employer: { ...KELPLINE, name: 'more' }, jobs: [named] }];
    const board = listsOver(openTable(tableOf(held)))({ kept: [], same: new Set(), look: LOOK });
    const pike = board.page(asked({ search: { role: 'Pike & Harrow Ltd' } }));
    expect(pike).toMatchObject({
      found: HOW_MANY + 1,
      company: { count: HOW_MANY, isMixed: true, foundAt: 'here' },
    });
  });

  it('says how many jobs words find by themselves, wherever they are, where it’s few and no company’s', () => {
    const few = Array.from({ length: 25 }, (_, at) => kept(at, { title: 'Lamplighter' }));
    const inKiel = kept(30, { title: 'Lamplighter', place: 'Kiel' });
    const alone = (search: JobSearch, over: Partial<ListOf> = {}) =>
      listsOver(TABLE)({ ...OF, kept: few, ...over }).page(asked({ search })).alone;
    expect(alone({ role: 'lamplighter' })).toBe(25);
    expect(alone({ role: 'lamplighter', where: 'Kiel' })).toBe(25);
    expect(alone({ role: 'nothing like it' })).toBe(0);
    expect(alone({ role: 'nothing like it', where: 'Kiel' })).toBe(0);
    // One more in all, though the search itself, or the countries they look in, leave most out.
    const more = { kept: [...few, inKiel] };
    expect(alone({ role: 'lamplighter' }, more)).toBeUndefined();
    expect(alone({ role: 'lamplighter', where: 'Kiel' }, more)).toBeUndefined();
    expect(alone({ role: 'lamplighter' }, { away: [inKiel] })).toBeUndefined();
    expect(alone({ role: 'lamplighter', where: 'Kiel' }, { away: [inKiel] })).toBeUndefined();
    // One elsewhere is one of them.
    expect(alone({ role: 'lamplighter' }, { kept: few.slice(1), away: [inKiel] })).toBe(25);
    // With no words, or a company's name that has jobs.
    for (const search of [{}, { role: ' ! ' }, { where: 'Nowhere at all' }]) {
      expect(alone(search)).toBeUndefined();
    }
    const one = { kept: [kept(1, { company: 'Fjordvik' })] };
    expect(alone({ role: 'fjordvik' }, one)).toBeUndefined();
    expect(alone({ role: 'fjordvik', where: 'Kiel' }, one)).toBeUndefined();
    expect(alone({ role: 'lamplighter at fjordvik' }, one)).toBeUndefined();
  });

  it('looks for a search’s words once more only where it asks for something else too', () => {
    const saying = vi.fn(sayingIn(TABLE, wordsIn(TABLE)));
    const { page } = listsOver(TABLE, { saying })(OF);
    const looks = (search: JobSearch) => {
      saying.mockClear();
      expect(page(asked({ search })).alone).toBe(0);
      return saying.mock.calls.length;
    };
    expect(looks({ role: 'nothing like it' })).toBe(1);
    expect(looks({ role: 'nothing like it', where: ' ' })).toBe(1);
    expect(looks({ role: 'nothing like it', where: 'Kiel' })).toBe(2);
  });

  it('names no company it only has gone jobs of', () => {
    const there = Uint8Array.from({ length: TABLE.length }, (_, at) => Number(at >= 60));
    const some = listsOver(TABLE)({ ...{ kept: [], same: new Set(), look: LOOK }, there });
    expect(some.page(asked({ search: { role: 'pike and harrow' } })).company).toEqual({
      ...{ name: 'Pike and Harrow', count: HOW_MANY, isMixed: false, foundAt: 'here' },
    });
    const none = there.map((_, at) => Number(at < 120));
    const less = listsOver(TABLE)({ ...{ kept: [], same: new Set(), look: LOOK }, there: none });
    expect(less.page(asked({ search: { role: 'pike and harrow' } })).company).toBeUndefined();
  });

  it('finds the other jobs at a company, by its name in any case, each once, the newest first', () => {
    const northwind = ALL.filter(({ company }) => /^northwind freight ?$/i.test(company));
    expect(new Set(northwind.map(({ company }) => company)).size).toBe(3);
    for (const job of [northwind[0], northwind.find(({ id }) => id === 'mine 2')]) {
      if (job === undefined) throw new Error('There are some at Northwind Freight');
      const others = northwind.filter((each) => !isOneJob(each, job));
      const found = list.atCompanyOf(job, 4);
      expect(found).toEqual({ jobs: eachOnce(others).slice(0, 4), count: others.length });
      expect(eachOnce(others).slice(0, 4)).not.toEqual(others.slice(0, 4));
      // One in many places is there by its newest, with all of them counted: not the job itself.
      const { jobs, count } = list.atCompanyOf(job, 99);
      expect(jobs).toEqual(eachOnce(others));
      expect(count).toBeGreaterThan(5 * jobs.length);
    }
    expect(list.atCompanyOf({ id: 'gone', company: 'Kelpline' }, 9).count).toBe(4);
    expect(list.atCompanyOf({ id: 'gone', company: 'Kelpline Ltd.' }, 9).count).toBe(4);
    expect(list.atCompanyOf({ id: 'gone', company: ' ' }, 9)).toEqual({ jobs: [], count: 0 });
  });
});

describe('a list of some of a table’s jobs', () => {
  it('has the kept ones and those, and still finds any other by its address', () => {
    const where = (at: number) => onBoard(at).said.countries.includes('SE');
    const there = Uint8Array.from({ length: TABLE.length }, (_, at) => Number(where(at)));
    const some = ALL.filter((job) => !isOnBoard(job) || job.said.countries.includes('SE'));
    expect(some.length).toBeLessThan(ALL.length / 2);
    const list = listsOver(TABLE)({ ...OF, there });
    expect(list.all()).toMatchObject({ count: some.length, everywhere: some.length });
    expect(list.all().sources.reduce((sum, { count }) => sum + count, 0)).toBeGreaterThan(0);
    expect(list.page(asked({ size: 500 })).rows).toEqual(rowsOf(some));
    const abroad = list.page(asked({ search: { where: 'germany' }, size: 500 })).rows ?? [];
    expect(abroad.length).toBeGreaterThan(0);
    expect(abroad.some(({ job }) => isOnBoard(job))).toBe(false);
    const best = BEST_FIRST.filter((job) => some.includes(job));
    expect(list.page(asked({ order: 'fit', size: 500 })).rows).toEqual(rowsOf(best));
    for (const job of ALL) expect(list.jobAt(job.id)).toEqual(rowOf(job));
    const [first] = some;
    if (first === undefined) throw new Error('There are some in Sweden');
    const others = some.filter((job) => !isOneJob(job, first) && sameCompany(job, first));
    expect(list.atCompanyOf(first, 99).jobs).toEqual(eachOnce(others));
  });

  describe('with others in places they don’t look in', () => {
    const isIn = ({ said }: ListedJob, code: string) => said?.countries.includes(code) === true;
    /** Whether they look where a job is: in Sweden, or wherever their feed found one. */
    const isTheirs = (job: ListedJob) => isIn(job, 'SE') || !foundOnBoard(job);
    const there = Uint8Array.from({ length: TABLE.length }, (_, at) =>
      isIn(onBoard(at), 'SE') ? THERE : AWAY,
    );
    const { kept: mine, away, same: places } = keptBeside(TABLE, MINE, { isWhole: true, there });
    const list = listsOver(TABLE)({ ...OF, kept: mine, away, same: places, there });
    const theirs = ALL.filter(isTheirs);
    const found = (search: JobSearch) => ALL.filter(finder(search, NOW, languagesOf));
    const isNewThere = (job: ListedJob) => isNew(job) && isTheirs(job);
    const rowsThere = (jobs: readonly ListedJob[]) =>
      rowsOf(jobs).map((row) => ({ ...row, isNew: isNewThere(row.job) }));

    it('has theirs, and says how many more a search finds in the others', () => {
      expect(away.length).toBeGreaterThan(0);
      expect(theirs.length).toBeLessThan(ALL.length / 2);
      const { sources, languages, ...all } = list.all();
      expect(all).toMatchObject({ count: theirs.length, everywhere: ALL.length });
      expect(sources).toEqual(sourcesAmong(theirs));
      expect(languages.reduce((sum, { count }) => sum + count, 0)).toBe(theirs.length);
      // Nor does the count of the ones that fit wait for one of the others' fit.
      const known = new Set(mine.map(({ id }) => id));
      const fits = { ...FITS, known };
      const some = listsOver(TABLE)({ ...OF, kept: mine, away, same: places, there, fits });
      expect(some.all().tally).toEqual(all.tally);
      expect(all.tally?.scored).toBe(theirs.flatMap((job) => scoreOf(job) ?? []).length);
      const first = theirs.find(({ company }) => /northwind/i.test(company));
      if (first === undefined) throw new Error('There are some at Northwind Freight');
      const others = theirs.filter((job) => !isOneJob(job, first) && sameCompany(job, first));
      expect(list.atCompanyOf(first, 99).jobs).toEqual(eachOnce(others));
      for (const search of [{}, { role: 'purser' }, { work: 'remote' }, { where: 'remote' }]) {
        const its = found(search as JobSearch).filter(isTheirs);
        const page = list.page(asked({ search: search as JobSearch, size: 500 }));
        expect(page.rows, JSON.stringify(search)).toEqual(rowsOf(its));
        expect(page.elsewhere).toBe(found(search as JobSearch).length - its.length);
        expect(page.elsewhere).toBeGreaterThan(0);
      }
      expect(list.page(asked({ search: { role: 'zebra' } })).elsewhere).toBe(0);
      // What else a job is counts only those they look for, as its row does.
      const abroad = ALL.filter((job) => !isTheirs(job));
      const placesOf = (...jobs: ListedJob[]) =>
        new Set(jobs.flatMap(({ place }) => place.split('; ').filter(Boolean)));
      const hereToo = abroad.flatMap((job) => {
        const here = theirs.filter((one) => isOneJob(one, job));
        return here.length === 0 ? [] : [{ job, here }];
      });
      const elsewhere = hereToo.filter(({ job, here }) =>
        placesOf(job).isDisjointFrom(placesOf(...here)),
      );
      expect(elsewhere.length).toBeGreaterThan(0);
      for (const { job, here } of hereToo) {
        const inAll = placesOf(job, ...here).size;
        const others = { count: here.length, places: inAll - placesOf(job).size, inAll };
        expect(list.othersOf(job.id), job.id).toEqual(others);
      }
      const [{ here } = { here: [] }] = hereToo;
      expect(list.othersOf(here[0]?.id ?? '')?.count ?? 0).toBe(here.length - 1);
      // A company's are counted wherever they are.
      const pike = ALL.filter(({ company }) => company === 'Pike and Harrow');
      expect(pike.some(isTheirs)).toBe(true);
      expect(pike.every(isTheirs)).toBe(false);
      expect(list.page(asked({ search: { role: 'pike and harrow' } })).company).toEqual({
        ...{ name: 'Pike and Harrow', count: pike.length, isMixed: false, foundAt: 'here' },
      });
    });

    it('finds them all for a search that says where, in either order', () => {
      const wide: JobSearch[] = [
        ...[{ where: 'Germany' }, { where: 'All countries' }, { where: 'Ystad' }, { from: 'DE' }],
        { role: 'purser', where: 'remote, everywhere' },
      ];
      for (const search of wide) {
        const said = JSON.stringify(search);
        const page = list.page(asked({ search, size: 500 }));
        expect(page.rows, said).toEqual(rowsThere(found(search)));
        expect(
          page.rows?.some(({ job }) => !isTheirs(job)),
          said,
        ).toBe(true);
        expect(page).toMatchObject({ found: found(search).length, elsewhere: 0 });
        const best = BEST_FIRST.filter((job) => found(search).includes(job));
        const byFit = list.page(asked({ search, size: 500, order: 'fit' }));
        expect(byFit.rows, said).toEqual(rowsThere(best));
      }
      // Some of the others came since they last looked, and none is new to them.
      expect(found({ where: 'Germany' }).some((job) => isNew(job) && !isTheirs(job))).toBe(true);
      // The orders of the ones they look at stay as they are.
      expect(list.page(asked({ size: 500 })).rows).toEqual(rowsOf(theirs));
    });

    it('has one they keep there once, as they keep it', () => {
      const [one] = away;
      if (one === undefined) throw new Error('There is one they keep elsewhere');
      // By its own title at its company, each place has its row.
      const { title, company } = one;
      const search = { where: 'All countries', title, role: `at ${company}` };
      const rows = list.page(asked({ search, size: 500 })).rows ?? [];
      expect(rows.filter(({ job }) => job === one)).toHaveLength(1);
      expect(new Set(rows.map(({ job }) => job.id)).size).toBe(rows.length);
      expect(list.jobAt(one.id)?.job).toBe(one);
    });
  });
});

describe('a list before all of it is known', () => {
  const lists = listsOver(TABLE);

  it('says what fits are in as its rows are drawn, with no order or tally by them', () => {
    const read = new Map<string, KeptRead>();
    const list = lists({ ...OF, fits: { ...FITS, known: undefined, kept: read } });
    expect(list.page(asked({ order: 'fit' })).rows).toBeUndefined();
    expect(list.all().tally).toBeUndefined();
    const [mine] = BESIDE.kept;
    if (mine === undefined) throw new Error('There are some kept');
    const wide = asked({ size: 500 });
    const wanted = rowsOf(ALL).map((row) => {
      if (isOnBoard(row.job)) return row;
      return { job: row.job, isNew: row.isNew, ...(row.others && { others: row.others }) };
    });
    expect(list.page(wide).rows).toEqual(wanted);

    read.set(mine.id, { score: 64, asksFor: 'Swedish', languages: ['Swedish'] });
    const itsFit = { score: 64, asksFor: 'Swedish' };
    expect(wanted.some(({ job }) => job === mine)).toBe(true);
    expect(list.page(wide).rows).toEqual(
      wanted.map((each) => (each.job === mine ? { ...each, ...itsFit } : each)),
    );
    // A search by language goes by the ones the list knew of as it was made.
    const search: JobSearch = { languages: ['German'] };
    const { found } = list.page(asked({ search }));
    expect(lists(OF).page(asked({ search })).found).toBe(found - 1);
  });

  it('has no order by fit, no scores and no tally until the fits are in', () => {
    const list = lists({ ...OF, fits: undefined });
    const { rows, ...counts } = list.page(asked({ order: 'fit' }));
    expect(rows).toBeUndefined();
    expect(counts).toEqual({
      at: pageOf(1, eachOnce(ALL).length, 25),
      ...{ found: ALL.length, rowCount: eachOnce(ALL).length, elsewhere: 0 },
    });
    expect(list.all().tally).toBeUndefined();
    const [row] = list.page(asked()).rows ?? [];
    expect(row).toStrictEqual({ job: ALL[0], isNew: true, others: rowsOf(ALL)[0]?.others });
  });

  it('goes best fit first without the kept ones whose fits aren’t in, and has no tally yet', () => {
    const page = asked({ order: 'fit', size: 500 });
    const { rows: every = [], ...theirs } = lists(OF).page(page);
    const without = (late: ListedJob | undefined) => {
      const known = new Set([...(FITS.known ?? [])].filter((id) => id !== late?.id));
      return lists({ ...OF, fits: { ...FITS, known } });
    };
    const [alone, inMany] = [false, true].map((isOne) =>
      every.find((row) => !isOnBoard(row.job) && (row.others !== undefined) === isOne),
    );
    if (alone === undefined || inMany === undefined) throw new Error('They keep some of each');
    const list = without(alone.job);
    const { rows, ...counts } = list.page(page);
    expect(rows).toEqual(every.filter((row) => row !== alone));
    expect(counts).toEqual(theirs);
    expect(list.all().tally).toBeUndefined();
    expect(list.page(asked({ size: 500 })).rows).toHaveLength(eachOnce(ALL).length);
    // One in more places has its row by the next of them, which is still for as many.
    const { rows: others, ...counted } = without(inMany.job).page(page);
    const next = others?.find(({ job }) => isOneJob(job, inMany.job));
    expect(next?.job).not.toBe(inMany.job);
    expect(next?.others?.count).toBe(inMany.others?.count);
    expect(others).toHaveLength(every.length);
    expect(counted).toEqual(theirs);
  });

  it('says no job is new where every one is', () => {
    const list = lists({ ...OF, kept: [kept(1)], look: { feed: 0, files: 1, startupJobs: 1 } });
    const page = list.page(asked());
    expect(page.rows?.some((row) => row.isNew)).toBe(false);
  });

  it('takes nothing on the board for new before a first look at it', () => {
    const list = lists({ ...OF, look: { feed: LOOK.feed, files: 0, startupJobs: 0 } });
    const { rows = [] } = list.page(asked({ size: 500 }));
    const fromFeed = eachOnce(ALL).filter((job) => !isOnBoard(job) && isNew(job));
    expect(fromFeed).not.toEqual([]);
    expect(rows.flatMap(({ job, isNew }) => (isNew ? [job] : []))).toEqual(fromFeed);
  });
});

describe('lists over one table', () => {
  it('go by the numbers of its titles that they’re given', () => {
    const few = Uint32Array.from({ length: TABLE.length }, (_, at) => at % 2);
    const list = listsOver(TABLE, { titleNumbers: () => few })({ ...OF, kept: [] });
    expect(list.atCompanyOf({ id: 'gone', company: 'Pike and Harrow' }, 9).jobs).toHaveLength(2);
  });

  it('read it once for them all', () => {
    const jobAt = vi.fn(TABLE.jobAt);
    const lists = listsOver({ ...TABLE, jobAt });
    const search: JobSearch = { foundOn: 'Lever' };
    lists(OF).page(asked({ search, size: 0 }));
    const once = jobAt.mock.calls.length;
    expect(once).toBe(EMPLOYERS.length);
    lists({ ...OF, kept: [] }).page(asked({ search, size: 0 }));
    expect(jobAt).toHaveBeenCalledTimes(once);
  });

  it('leave out the jobs of a board this copy doesn’t know, and list the kept ones alone', () => {
    const [first, ...rest] = FILE.employers;
    const newer = { ...FILE, employers: [{ ...first, board: 'newest' }, ...rest] };
    const some = listsOver(openTable(TableFile.parse(newer)))({ ...OF, kept: [], same: new Set() });
    expect(some.all().count).toBe(3 * HOW_MANY);
    expect(some.all().hasKept).toBe(false);
    const known = LISTED.filter(({ sourceId }) => !sourceId.startsWith(`${first?.name ?? ''}/`));
    expect(some.page(asked({ size: 500 })).rows?.length).toBe(eachOnce(known).length);
    const none = listsOver(openTable(tableOf([])));
    const alone = none({ ...OF, same: new Set(), fits: { ...FITS, table: new Uint8Array() } });
    expect(alone.page(asked()).rows).toEqual(rowsOf(newestFirst(BESIDE.kept)));
    const empty = none({ kept: [], same: new Set(), look: LOOK });
    expect(empty.page(asked())).toEqual({
      ...{ at: pageOf(1, 0, 25), rows: [], found: 0, rowCount: 0, elsewhere: 0 },
    });
    expect(empty.all()).toStrictEqual({
      ...{ count: 0, everywhere: 0, hasKept: false, boards: 0 },
      ...{ sources: [], currencies: [], languages: [] },
    });
  });
});
