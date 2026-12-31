import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { BoardJob, EmployerJobs } from '../../src/job-board/job';
import { sharesOf } from '../../src/job-board/job-asks';
import {
  GoneFile,
  packFile,
  type Shelf,
  ShelfIndex,
  tableFile,
} from '../../src/job-board/shelf-index';
import { readTable, TableFile } from '../../src/job-board/table';
import { joined } from '../../src/job-board/table-join';
import { addEarned, packOf } from '../../src/job-board/word-index';
import { MOST_BYTES } from './check';
import { packsFor, writeShelves } from './shelf-files';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2027-03-01T09:00:00Z');
const NORTHWIND = { board: 'ashby' as const, name: 'northwind', company: 'Northwind Freight' };
const HARBOUR = { ...NORTHWIND, name: 'harbour', company: 'Harbour Ferries' };

/** A job in Sweden that asks for two words, one of them its own. */
const job = (id: string, over: Partial<BoardJob> = {}): BoardJob => ({
  ...{ job: id, title: 'Purser', places: ['Ystad'], countries: ['SE'], regions: [], remote: false },
  asks: {
    ...{ title: ['purser'], languages: [] },
    terms: ['tide', `kelp${id}`].map((key) => ({ key, shown: key, weight: 2, asked: true })),
  },
  ...over,
});
const jobs = (from: number, to: number, over?: Partial<BoardJob>) =>
  Array.from({ length: to - from }, (_, at) => job(String(from + at), over));

let folder = '';
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'job-board-'));
});
afterEach(() => {
  rmSync(folder, { recursive: true });
});

const at = (name = '') => join(folder, 'files', '2', name);
const index = () => ShelfIndex.parse(JSON.parse(readFileSync(at('index.json'), 'utf8')));
const open = (name: string): unknown => JSON.parse(gunzipSync(readFileSync(at(name))).toString());
const write = (now: number, ...northwind: BoardJob[]) =>
  writeShelves(folder, [{ employer: NORTHWIND, jobs: northwind }], now);
const shelf = (name = 'SE'): Shelf => index().shelves[name] ?? { jobs: 0, parts: [] };
/** Each of a shelf's tables: how many jobs it was written with, and how many of those are gone. */
const partsOf = (name?: string) => {
  const { parts, gone } = shelf(name);
  const without = gone === undefined ? [] : GoneFile.parse(open(gone));
  return parts.map((part, which) => [part.day, part.jobs, without[which]?.length ?? 0]);
};

/** A shelf's jobs, and what some words earn in each, as someone who fetched its files has them. */
function read(name: string, words: ReadonlySet<string> = new Set()) {
  const { parts, gone } = shelf(name);
  const without = gone === undefined ? [] : GoneFile.parse(open(gone));
  const written = parts.map((part, which) => ({
    table: TableFile.parse(open(tableFile(part.name))),
    gone: without[which] ?? [],
  }));
  const earned = parts.map((part) => {
    const its = new Uint32Array(part.jobs);
    for (const pack of new Set([...words].map((word) => packOf(word, part.packs)))) {
      expect(addEarned(readFileSync(at(packFile(part.name, pack))), words, its)).toBe(true);
    }
    return its;
  });
  const { table, together } = joined(written);
  const { length, jobAt } = readTable(table);
  const sums = together(earned);
  return Array.from({ length }, (_, place) => ({ job: jobAt(place), earned: sums[place] }));
}

describe('the shelves’ files', () => {
  it('have each job on one shelf, with all that’s said of it and the words it asks for', () => {
    const some = [
      job('1', { visa: 'yes', pay: { currency: 'SEK', min: 40_000, per: 'month' } }),
      ...[job('2', { countries: ['SE', 'NO'] }), job('3', { countries: ['NO'], foundAt: 7 })],
    ];
    const said = writeShelves(
      folder,
      [
        { employer: NORTHWIND, jobs: some },
        { employer: HARBOUR, jobs: [job('1'), job('1')] },
      ],
      NOW,
    );
    expect(said).toBe('4 jobs on 3 shelves, 3 written whole');
    const { at: when, jobs: count, shelves, places } = index();
    expect([when, count]).toEqual([NOW, 4]);
    expect(places).toEqual({ NO: 2, SE: 3 });
    expect(Object.entries(shelves).map(([name, its]) => [name, its.jobs])).toEqual([
      ...[
        ['others', 1],
        ['SE', 2],
        ['several', 1],
      ],
    ]);
    const { asks: _asks, ...first } = some[0] ?? job('1');
    expect(read('SE')[0]?.job).toMatchObject({ ...first, employer: NORTHWIND });
    expect(read('SE')[1]?.job?.employer.company).toBe('Harbour Ferries');
    expect(read('others')[0]?.job).toMatchObject({ job: '3', countries: ['NO'], foundAt: 7 });
    const [one = 0] = sharesOf(job('2').asks).values();
    const words = new Set(['tide', 'kelp2', 'kelp9']);
    expect(['SE', 'several'].map((name) => read(name, words).map(({ earned }) => earned))).toEqual([
      ...[[one, one], [2 * one]],
    ]);
  });

  it('stay as they are where nothing has changed, but for when they were written', () => {
    write(NOW, ...jobs(0, 30));
    const [was, files] = [index(), readdirSync(at())];
    expect(write(NOW + DAY, ...jobs(0, 30))).toBe('30 jobs on 1 shelves, 0 written whole');
    expect(index()).toEqual({ ...was, at: NOW + DAY });
    expect(readdirSync(at())).toEqual(files);
    // Nor for the words of a posting edited, or a job read as found at another time.
    write(NOW + DAY, ...jobs(1, 30), job('0', { foundAt: 9, asks: job('77').asks }));
    expect(shelf()).toEqual(was.shelves['SE']);
  });

  it('stay as they are whatever order an employer’s facts are in', () => {
    // As the collector has one that `find.ts` gave no company: its board's name for it goes last.
    const eu = { board: 'lever', name: 'brightwater', eu: true, company: 'brightwater' } as const;
    const held = [
      { employer: NORTHWIND, jobs: jobs(0, 40) },
      { employer: { ...eu, readAt: 7 }, jobs: jobs(0, 5) },
    ];
    writeShelves(folder, held, NOW);
    const { shelves } = index();
    writeShelves(folder, held, NOW + DAY);
    expect(index().shelves).toEqual(shelves);
  });

  it('write a job again whose degree changes, or whose employer’s name does', () => {
    const wants = (degree?: 'bachelor') => {
      const { asks = { terms: [], title: [], languages: [] } } = job('1');
      return { ...job('1'), asks: { ...asks, ...(degree !== undefined && { degree }) } };
    };
    write(NOW, ...jobs(2, 40), wants());
    write(NOW + DAY, ...jobs(2, 40), wants('bachelor'));
    expect(partsOf().at(-1)).toEqual(['2027-03-02', 1, 0]);
    const named = (company: string, day: number) => {
      const held = [
        { employer: NORTHWIND, jobs: jobs(0, 40) },
        { employer: { ...HARBOUR, company }, jobs: jobs(0, 2) },
      ];
      writeShelves(folder, held, NOW + day * DAY);
      return read('SE').filter(({ job: one }) => one?.employer.company === company).length;
    };
    expect(named('Harbour Ferries', 2)).toBe(2);
    expect(named('Harbour Ferries Ltd', 3)).toBe(2);
  });

  it('tell apart two boards’ jobs of one number, whose employers have one name there', () => {
    const elsewhere = { ...NORTHWIND, board: 'lever' as const, company: 'Northwind Air' };
    const held = [
      { employer: NORTHWIND, jobs: jobs(0, 40) },
      { employer: elsewhere, jobs: jobs(0, 40) },
    ];
    expect(writeShelves(folder, held, NOW)).toBe('80 jobs on 1 shelves, 1 written whole');
    writeShelves(folder, held, NOW + DAY);
    expect(partsOf()).toEqual([['2027-03-01', 80, 0]]);
  });

  it('are named by the words they ask for too, as one that’s kept isn’t fetched again', () => {
    write(NOW, job('1'));
    const [was] = shelf().parts;
    rmSync(at(), { recursive: true });
    write(NOW, job('1', { asks: job('2').asks }));
    const [now] = shelf().parts;
    expect(now?.name).not.toBe(was?.name);
  });

  it('get a small table for the day, with what’s new and what changed, and say what’s gone', () => {
    write(NOW, ...jobs(0, 40));
    const [big] = shelf().parts;
    // Two are gone, one changed and three are new.
    const now = [...jobs(2, 39), job('39', { title: 'Cook' }), ...jobs(40, 43)];
    write(NOW + DAY, ...now);
    expect(shelf().parts[0]).toEqual(big);
    expect(partsOf()).toEqual([
      ['2027-03-01', 40, 3],
      ['2027-03-02', 4, 0],
    ]);
    const have = read('SE').map(({ job: one }) => [one?.job, one?.title]);
    expect(have).toHaveLength(41);
    expect(new Map(have as [string, string][])).toEqual(
      new Map(now.map(({ job: id, title }) => [id, title])),
    );
  });

  it('are written again for the same day, and after it left as they are', () => {
    write(NOW, ...jobs(0, 40));
    write(NOW + DAY, ...jobs(0, 42));
    write(NOW + DAY + 1, ...jobs(0, 41), ...jobs(43, 46));
    expect(partsOf()).toEqual([
      ['2027-03-01', 40, 0],
      ['2027-03-02', 4, 0],
    ]);
    write(NOW + 2 * DAY, ...jobs(0, 41), ...jobs(44, 47));
    expect(partsOf()).toEqual([
      ['2027-03-01', 40, 0],
      ['2027-03-02', 4, 1],
      ['2027-03-03', 1, 0],
    ]);
  });

  it('are written whole once more than a third has turned over', () => {
    write(NOW, ...jobs(0, 60));
    // Ten gone and ten new, of sixty, are a third.
    write(NOW + DAY, ...jobs(10, 70));
    expect(partsOf()).toHaveLength(2);
    expect(write(NOW + DAY, ...jobs(11, 71))).toBe('60 jobs on 1 shelves, 1 written whole');
    expect(partsOf()).toEqual([['2027-03-02', 60, 0]]);
    // What's written whole one day isn't written again that day for what comes after.
    write(NOW + DAY, ...jobs(11, 72));
    expect(partsOf()).toEqual([
      ['2027-03-02', 60, 0],
      ['2027-03-02', 1, 0],
    ]);
  });

  it('are in fifteen tables at most', () => {
    const days = Array.from({ length: 17 }, (_, day) => {
      write(NOW + day * DAY, ...jobs(0, 90 + day));
      return shelf().parts.length;
    });
    expect(days).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 1, 2]);
  });

  const inNorway = (from: number, to: number) => jobs(from, to, { countries: ['NO'] });
  it('are as few as can be put up, by writing whole the shelves in the most tables', () => {
    // Two files a table, as so few jobs' words are in one pack.
    const days = (most?: number) => {
      rmSync(join(folder, 'files'), { recursive: true, force: true });
      const goOn = (day: number, some: BoardJob[], how = {}) =>
        writeShelves(folder, [{ employer: NORTHWIND, jobs: some }], NOW + day * DAY, how);
      goOn(0, [...jobs(0, 40), ...inNorway(100, 140)]);
      goOn(1, [...jobs(0, 41), ...inNorway(100, 141)]);
      const third = [...jobs(1, 42), ...inNorway(100, 141)];
      const said = goOn(2, third, most === undefined ? {} : { most });
      expect(read('SE').map((one) => one.job?.job)).toEqual(jobs(1, 42).map((one) => one.job));
      expect(read('others')).toHaveLength(41);
      return [said.slice(-15), partsOf('SE').length, partsOf('others').length];
    };
    expect(days()).toEqual(['0 written whole', 3, 2]);
    expect(days(10)).toEqual(['0 written whole', 3, 2]);
    expect(days(9)).toEqual(['1 written whole', 1, 2]);
    expect(days(6)).toEqual(['1 written whole', 1, 2]);
    expect(days(5)).toEqual(['2 written whole', 1, 1]);
    // Fewer than the shelves take whole is more than this can do.
    expect(days(1)).toEqual(['2 written whole', 1, 1]);
  });

  it('are counted as they’ll be, and a shelf’s left that would take as many written whole', () => {
    // From twenty jobs on, a shelf's written whole in two tables: four files.
    const goOn = (day: number, some: BoardJob[], most = 100) => {
      const how = { newest: 5, most };
      writeShelves(folder, [{ employer: NORTHWIND, jobs: some }], NOW + day * DAY, how);
      return [partsOf('SE').length, partsOf('others').length];
    };
    expect(goOn(0, inNorway(100, 116))).toEqual([0, 1]);
    expect(goOn(1, inNorway(100, 117))).toEqual([0, 2]);
    // The day's table is written again, in the last one's place.
    expect(goOn(1, inNorway(100, 118), 4)).toEqual([0, 2]);
    // With Sweden's two, new, there'd be eight.
    expect(goOn(1, [...jobs(0, 40), ...inNorway(100, 118)], 7)).toEqual([2, 1]);

    goOn(2, [...jobs(0, 40), ...inNorway(100, 121)], 1);
    expect(partsOf('others').map(([, count]) => count)).toEqual([18, 3]);
  });

  it('stay in fifteen while nothing new comes', () => {
    for (let day = 0; day < 15; day += 1) write(NOW + day * DAY, ...jobs(0, 90 + day));
    expect(shelf().gone).toBeUndefined();
    write(NOW + 15 * DAY, ...jobs(1, 104));
    expect(shelf().parts).toHaveLength(15);
    expect(partsOf()[0]).toEqual(['2027-03-01', 90, 1]);
  });

  it('have the jobs there are after any run of days, with the last run’s files still there', () => {
    let seed = 5;
    const next = (below: number) => {
      seed = (Math.imul(seed, 1_103_515_245) + 12_345) & 0x7fffffff;
      return (seed >>> 8) % below;
    };
    let held = jobs(0, 60);
    let newest = 60;
    let whole = 0;
    for (let run = 0; run < 60; run += 1) {
      const before = run === 0 ? undefined : index();
      held = held.filter(() => next(40) > 0);
      held = held.map((one) => (next(60) === 0 ? { ...one, title: `Cook ${String(run)}` } : one));
      held = held.map((one) => (next(90) === 0 ? { ...one, countries: ['SE', 'NO'] } : one));
      for (let more = next(5); more > 0; more -= 1) held.push(job(String(newest++)));
      write(NOW + run * 8 * 60 * 60 * 1000, ...held);
      const have = ['SE', 'several'].flatMap((name) => read(name, new Set(['tide'])));
      const said = have.map(({ job: one }) => `${one?.job ?? ''} ${one?.title ?? ''}`).sort();
      expect(said).toEqual(held.map((one) => `${one.job} ${one.title}`).sort());
      expect(have.every(({ earned }) => earned === have[0]?.earned)).toBe(true);
      const { parts } = shelf();
      if (parts.length === 1) whole += 1;
      const files = readdirSync(at(), { recursive: true });
      for (const { name } of [...parts, ...(before?.shelves['SE']?.parts ?? [])]) {
        expect(files).toContain(tableFile(name));
        expect(files).toContain(packFile(name, 0));
      }
      const gone = before?.shelves['SE']?.gone;
      if (gone !== undefined) expect(files).toContain(gone);
    }
    // It went both ways: on from the tables there were, and whole again.
    expect(whole).toBeGreaterThan(3);
    expect(whole).toBeLessThan(40);
  });

  it('have the newest of many jobs in a table of their own, after the one with the others', () => {
    const writeSome = (now: number, held: BoardJob[]) => {
      writeShelves(folder, [{ employer: NORTHWIND, jobs: held }], now, { newest: 5 });
    };
    // Posted in no order, and one with no day said.
    const posted = jobs(0, 21).map((one, each) =>
      each === 3 ? one : { ...one, postedAt: NOW - ((each * 8) % 21) * DAY },
    );
    writeSome(NOW, posted.slice(0, 19));
    expect(partsOf()).toEqual([['2027-03-01', 19, 0]]);
    expect(shelf().whole).toBeUndefined();

    // At four times as many as are told apart it's written whole, that way.
    writeSome(NOW + 2 * DAY, posted.slice(0, 20));
    writeSome(NOW + 2 * DAY, posted);
    expect(partsOf()).toEqual([
      ['2027-03-01', 19, 0],
      ['2027-03-03', 2, 0],
    ]);
    writeSome(NOW + 3 * DAY, [...posted, ...jobs(21, 33)]);
    expect(partsOf()).toEqual([
      ['2027-03-04', 28, 0],
      ['2027-03-04', 5, 0],
    ]);
    expect(shelf().whole).toBe(2);
    const newest = read('SE')
      .slice(-5)
      .map(({ job: one }) => one?.postedAt);
    const latest = posted.map(({ postedAt = 0 }) => postedAt).sort((one, other) => other - one);
    expect(newest.toSorted((one = 0, other = 0) => other - one)).toEqual(latest.slice(0, 5));
    expect(read('SE')).toHaveLength(33);

    // What comes after goes beside both, on the same day too, and counts only that as turned over.
    const more = [...posted, ...jobs(21, 37)];
    writeSome(NOW + 3 * DAY, more);
    writeSome(NOW + 3 * DAY, [...more, job('37')]);
    expect(partsOf()).toEqual([
      ['2027-03-04', 28, 0],
      ['2027-03-04', 5, 0],
      ['2027-03-04', 5, 0],
    ]);
    writeSome(NOW + 4 * DAY, [...more.toSpliced(3, 1), ...jobs(37, 41)]);
    expect(partsOf()).toEqual([
      ['2027-03-04', 28, 1],
      ['2027-03-04', 5, 0],
      ['2027-03-04', 5, 0],
      ['2027-03-05', 3, 0],
    ]);
    expect(shelf().whole).toBe(2);
    expect(read('SE')).toHaveLength(40);

    // With fewer it's in one again, once it's written whole.
    writeShelves(folder, [{ employer: NORTHWIND, jobs: jobs(40, 58) }], NOW + 5 * DAY, {
      ...{ newest: 5, fewer: true },
    });
    expect(partsOf()).toEqual([['2027-03-06', 18, 0]]);
    expect(shelf().whole).toBeUndefined();
  });

  it('are written whole again where there are many in one table, as all were before', () => {
    write(NOW, ...jobs(0, 40));
    writeShelves(folder, [{ employer: NORTHWIND, jobs: jobs(0, 40) }], NOW + 1, { newest: 10 });
    expect(partsOf()).toEqual([
      ['2027-03-01', 30, 0],
      ['2027-03-01', 10, 0],
    ]);
    const before = index();
    writeShelves(folder, [{ employer: NORTHWIND, jobs: jobs(0, 40) }], NOW + 2, { newest: 10 });
    expect(index()).toEqual({ ...before, at: NOW + 2 });
  });

  describe('have no more jobs in a table than so many,', () => {
    const [ONE, OTHER, THIRD] = ['harbour', 'northwind', 'saltmarsh'].map((name) => ({
      ...{ ...NORTHWIND, name },
    }));
    const writeFrom = (now: number, held: EmployerJobs[], how: { newest?: number } = {}) =>
      writeShelves(folder, held, now, { inATable: 20, ...how });
    /** Each table's jobs, by their employers. */
    const inEach = () =>
      shelf().parts.map(({ name }) => {
        const { employers, jobs } = TableFile.parse(open(tableFile(name)));
        return Map.groupBy(jobs.employer, (at) => employers[at]?.name);
      });

    it('and as many in each, so a shelf with more is in more', () => {
      for (const [count, each] of [
        [20, [20]],
        [21, [10, 11]],
        [40, [20, 20]],
        [41, [13, 14, 14]],
      ] as const) {
        rmSync(at(), { recursive: true, force: true });
        writeFrom(NOW, [{ employer: NORTHWIND, jobs: jobs(0, count) }]);
        expect(shelf().parts.map((part) => part.jobs)).toEqual(each);
        expect(shelf().whole ?? 1).toBe(each.length);
        expect(read('SE')).toHaveLength(count);
      }
    });

    it('with an employer’s together, and the newest of them all apart after those', () => {
      const posted = (from: number, to: number) =>
        jobs(from, to).map((one, each) => ({ ...one, postedAt: NOW - each * DAY }));
      const held = [ONE, OTHER, THIRD].map((employer = NORTHWIND, which) => ({
        employer,
        jobs: posted(which * 12, which * 12 + 12),
      }));
      writeFrom(NOW, held, { newest: 6 });
      const counts = inEach().map((by) => [...by].map(([name, its]) => [name, its.length]));
      expect(counts).toEqual([
        [
          ['harbour', 10],
          ['northwind', 5],
        ],
        [
          ['northwind', 5],
          ['saltmarsh', 10],
        ],
        [
          ['harbour', 2],
          ['northwind', 2],
          ['saltmarsh', 2],
        ],
      ]);
      expect(shelf().whole).toBe(3);
    });

    it('then stays in those, with what comes after beside them', () => {
      const held = (count: number) => [{ employer: NORTHWIND, jobs: jobs(0, count) }];
      writeFrom(NOW, held(50));
      writeFrom(NOW, held(53));
      writeFrom(NOW + DAY, held(55));
      expect(partsOf().map(([, count]) => count)).toEqual([16, 17, 17, 3, 2]);
      expect(shelf().whole).toBe(3);
      expect(read('SE')).toHaveLength(55);
    });

    it('nor in a day’s, as the shelf is written whole where one would have more', () => {
      const held = (count: number) => [{ employer: NORTHWIND, jobs: jobs(0, count) }];
      writeFrom(NOW, held(80));
      writeFrom(NOW + DAY, held(100));
      expect(partsOf().map(([, count]) => count)).toEqual([20, 20, 20, 20, 20]);
      expect(shelf().whole).toBe(4);
      writeFrom(NOW + DAY, held(101));
      expect(partsOf().map(([, count]) => count)).toEqual([16, 17, 17, 17, 17, 17]);
      expect(shelf().whole).toBe(6);
    });

    it('so one with a table of more is written whole again', () => {
      write(NOW, ...jobs(0, 21));
      expect(partsOf()).toEqual([['2027-03-01', 21, 0]]);
      writeFrom(NOW + DAY, [{ employer: NORTHWIND, jobs: jobs(0, 21) }]);
      expect(partsOf()).toEqual([
        ['2027-03-02', 10, 0],
        ['2027-03-02', 11, 0],
      ]);
    });

    it('and are counted so, for as many files as can be put up', () => {
      const held = (count: number) => [{ employer: NORTHWIND, jobs: jobs(0, count) }];
      for (let day = 0; day < 4; day += 1) writeFrom(NOW + day * DAY, held(30 + day));
      expect(shelf().parts).toHaveLength(5);
      const most = (files: number) =>
        writeShelves(folder, held(34), NOW + 4 * DAY, { inATable: 20, most: files });
      most(12);
      expect(shelf().parts).toHaveLength(6);
      most(11);
      expect(partsOf().map(([, count]) => count)).toEqual([17, 17]);

      // One more than two tables can have: written whole it would be in three as well.
      rmSync(at(), { recursive: true });
      writeFrom(NOW + 5 * DAY, held(40));
      writeShelves(folder, held(41), NOW + 6 * DAY, { inATable: 20, most: 5 });
      expect(partsOf().map(([, count]) => count)).toEqual([20, 20, 1]);
    });
  });

  it('keep none of the last ones where one of those was too big to be put up', () => {
    write(NOW, ...jobs(0, 40));
    const held = [{ employer: NORTHWIND, jobs: jobs(0, 41) }];
    writeShelves(folder, held, NOW + DAY, { none: ['Kelpline'] });
    const [first = '', day = ''] = shelf().parts.map(({ name }) => name);
    writeFileSync(at(tableFile(first)), Buffer.alloc(MOST_BYTES + 1));
    writeShelves(folder, held, NOW + DAY, { inATable: 39, none: ['Tidewater'] });
    const names = shelf().parts.map(({ name }) => name);
    expect(names).toHaveLength(2);
    expect(names).not.toContain(day);
    expect(new Set(readdirSync(at()))).toEqual(
      new Set(['index.json', 'words', index().none, ...names.map(tableFile)]),
    );
    expect(new Set(readdirSync(at('words')))).toEqual(new Set(names));
  });

  it('are no more than the last two indexes name', () => {
    for (let day = 0; day < 6; day += 1) write(NOW + day * DAY, ...jobs(day * 9, 60 + day * 9));
    const before = index();
    write(NOW + 6 * DAY, ...jobs(60, 120));
    const named = [before, index()].flatMap(({ shelves }) =>
      Object.values(shelves).flatMap(({ parts, gone }) => [
        ...parts.map(({ name }) => tableFile(name)),
        ...(gone === undefined ? [] : [gone]),
      ]),
    );
    expect(new Set(readdirSync(at()))).toEqual(new Set(['index.json', 'words', ...named]));
    const folders = [before, index()].flatMap(({ shelves }) =>
      Object.values(shelves).flatMap(({ parts }) => parts.map(({ name }) => name)),
    );
    expect(new Set(readdirSync(at('words')))).toEqual(new Set(folders));
  });

  it('are written whole where one of a shelf’s tables is lost, and gone with its last job', () => {
    write(NOW, ...jobs(0, 40));
    write(NOW + DAY, ...jobs(0, 41));
    rmSync(at(tableFile(shelf().parts[1]?.name ?? '')));
    write(NOW + DAY, ...jobs(0, 41));
    expect(partsOf()).toEqual([['2027-03-02', 41, 0]]);
    expect(read('SE')).toHaveLength(41);
    write(NOW + DAY, ...jobs(0, 41, { countries: ['NO'] }));
    expect(Object.keys(index().shelves)).toEqual(['others']);
  });

  it('have their words in one pack where they’re few, else in a power of two by their root', () => {
    const packs = (count: number) => {
      const held: EmployerJobs[] = [{ employer: NORTHWIND, jobs: jobs(0, count) }];
      rmSync(at(), { recursive: true, force: true });
      writeShelves(folder, held, NOW);
      return shelf().parts[0]?.packs;
    };
    expect([1, 4_999, 5_000].map(packs)).toEqual([1, 1, 64]);
    const many = [25_000, 100_000, 400_000, 1_600_000];
    expect(many.map((count) => packsFor(count))).toEqual([128, 256, 512, 1024]);
  });

  it('say no more of the words someone asks for than the biggest shelf’s packs do', () => {
    const theirs = ['tide', 'kelp', 'winch'];
    const words = Array.from({ length: 5_000 }, (_, each) => `word${String(each)}`);
    /** The words that are in packs asked for of every one of these shelves, by their jobs. */
    const couldBe = (...shelves: number[]) =>
      words.filter((word) =>
        shelves.map(packsFor).every((packs) => {
          const asked = new Set(theirs.map((each) => packOf(each, packs)));
          return asked.has(packOf(word, packs));
        }),
      );
    expect(couldBe(30_000).length).toBeGreaterThan(10);
    expect(couldBe(30_000, 15_000, 8_000, 1_300)).toEqual(couldBe(30_000));
  });

  it('are written whole where a table’s packs were counted another way', () => {
    write(NOW, ...jobs(0, 240));
    const before = index();
    const [part] = before.shelves['SE']?.parts ?? [];
    if (part === undefined) throw new Error('It has no table.');
    writeFileSync(
      at('index.json'),
      JSON.stringify({ ...before, shelves: { SE: { jobs: 240, parts: [{ ...part, packs: 3 }] } } }),
    );
    write(NOW + DAY, ...jobs(0, 241));
    expect(partsOf()).toEqual([['2027-03-02', 241, 0]]);
    expect(shelf().parts[0]?.packs).toBe(1);
    // And then goes on from it.
    write(NOW + 2 * DAY, ...jobs(0, 242));
    expect(partsOf()).toEqual([
      ['2027-03-02', 241, 0],
      ['2027-03-03', 1, 0],
    ]);
  });
});
