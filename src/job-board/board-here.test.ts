import 'fake-indexeddb/auto';
import { gzipSync } from 'node:zlib';
import { Dexie } from 'dexie';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { scorer } from '../jobs/fit/score';
import type { ManyWords } from '../jobs/many-words';
import { type LogLevel, setLogSink } from '../lib/logger';
import { Profile } from '../profiles/profile';
import { AppDb } from '../storage/db';
import { boardHere, fitsHere, jobsThere, newSince } from './board-here';
import type { BoardEmployer, BoardJob, EmployerJobs } from './job';
import { keptTable, readKept } from './kept-table';
import { packFile, type Part, SHELF_INDEX, type Shelf, tableFile } from './shelf-index';
import { comingTo } from './shelves';
import { STARTUP_JOBS_CHANGED } from './startup-jobs';
import { openTable, tableOf } from './table';
import { tableFits, withTitles } from './table-fit';
import { AWAY, THERE } from './table-kept';
import { addEarned, packOf, wordPacksOf } from './word-index';

/* The job board as it's kept in the browser, read back as one table. */

const NORTHWIND = { board: 'ashby', name: 'northwind', company: 'Northwind Freight' } as const;
const HARBOUR = { board: 'lever', name: 'harbour', company: 'Harbour Ferries' } as const;
const PACKS = 3;
const NONE: ReadonlySet<string> = new Set();

let db: AppDb;
let logged: [LogLevel, string, unknown][];
beforeEach(() => {
  db = new AppDb(crypto.randomUUID());
  logged = [];
  setLogSink((level, message, details) => logged.push([level, message, details[0]]));
});
afterEach(async () => {
  db.close();
  await Dexie.delete(db.name);
});

const asking = (...words: string[]) => ({
  ...{ title: ['purser'], languages: [] },
  terms: words.map((key) => ({ key, shown: key, weight: 2, asked: true })),
});
const job = (id: string, over: Partial<BoardJob> = {}): BoardJob => ({
  ...{ job: id, title: `Purser ${id}`, places: [], countries: ['SE'], regions: [], remote: false },
  asks: asking('kelp', 'tide', `quay${id}`),
  ...over,
});
const by = (employer: BoardEmployer, ...jobs: BoardJob[]): EmployerJobs => ({ employer, jobs });
const zipped = (file: unknown) => new Uint8Array(gzipSync(JSON.stringify(file)));

/** Keeps the files of a part, as a refresh does. */
async function keepPart(name: string, held: EmployerJobs[]): Promise<Part> {
  await db.shelves.put({ name: tableFile(name), table: keptTable(tableOf(held)) });
  for (const [pack, bytes] of wordPacksOf(held, PACKS).entries()) {
    await db.shelves.put({ name: packFile(name, pack), bytes: new Uint8Array(bytes) });
  }
  const jobs = held.reduce((count, { jobs: its }) => count + its.length, 0);
  return { name, day: '2027-03-01', jobs, packs: PACKS };
}
const keepGone = async (name: string, places: number[][]) => {
  await db.shelves.put({ name, bytes: zipped(places) });
  return name;
};
/** Says what's here, as a refresh does. */
const say = (at: number, shelves: Record<string, Shelf>, coming: string[] = [], isOfOne = false) =>
  db.shelves.put({ name: SHELF_INDEX, at, shelves, coming, isOfOne });
/** Keeps some of Startup Jobs' jobs, and says when they last changed. */
async function keepStartups(at: number, company: string, ...jobs: BoardJob[]) {
  const employer = { name: company, company };
  await db.startupJobs.bulkPut(
    jobs.map((one) => ({ id: one.job.replace(/\D/g, ''), employer, job: one, readAt: at })),
  );
  await db.board.put({ name: STARTUP_JOBS_CHANGED, changedAt: at });
}

/** Many texts' words with their numbers in plain lists, to compare. */
const listed = (its: ManyWords): ManyWords => ({
  words: [...its.words],
  counts: Array.from(its.counts),
  places: Array.from(its.places),
});

type Here = Awaited<ReturnType<typeof boardHere>>;
const namesIn = ({ table }: Here, there?: Uint8Array) =>
  Array.from({ length: table.length }, (_, at) => at).flatMap((at) => {
    const filed = table.jobAt(at);
    if (filed === undefined || there?.[at] === 0) return [];
    return [`${filed.employer.name}/${filed.job}`];
  });
/** The titles of the jobs that some words find. */
const foundIn = ({ lists }: Here, role: string) => {
  const look = { feed: 0, files: 0, startupJobs: 0 };
  const asked = { search: { role }, now: 0, order: 'newest', page: 1, size: 9 } as const;
  const { rows } = lists({ kept: [], same: new Set(), look }).page({ ...asked, sent: new Set() });
  return rows?.map(({ job }) => job.title);
};

/** Two shelves, one of two parts with a job gone from each, and two of Startup Jobs' jobs. */
async function keepSome() {
  const first = await keepPart('SE-a', [
    by(NORTHWIND, job('1'), job('2')),
    by(HARBOUR, job('3', { countries: ['SE', 'NO'] })),
  ]);
  const second = await keepPart('SE-b', [
    by(HARBOUR, job('0'), job('4', { asks: asking('kelp') })),
  ]);
  const SE = { jobs: 3, parts: [first, second], gone: await keepGone('SE-gone', [[1], [0]]) };
  const others = {
    ...{ jobs: 1 },
    parts: [await keepPart('others-a', [by(NORTHWIND, job('5', { countries: ['IS'] }))])],
  };
  await say(7, { SE, others });
  await keepStartups(
    9,
    'Kelpline',
    job('purser-51'),
    job('purser-52', { asks: asking('tide', 'salt') }),
  );
  return { SE, others };
}
const ALL = ['northwind/1', 'harbour/3', 'harbour/4', 'northwind/5'];
const STARTUPS = ['Kelpline/purser-51', 'Kelpline/purser-52'];

describe('the job board kept in the browser', () => {
  it('has nothing before the first of it is fetched', async () => {
    const here = await boardHere(db);
    expect(here.table.length).toBe(0);
    expect(here).toMatchObject({ at: { files: 0, startupJobs: 0 }, isWhole: false });
    expect(here.coming).toBeUndefined();
    expect(comingTo(here.coming, ['SE', 'DE'])).toEqual(['SE', 'DE']);
  });

  it('is every shelf’s jobs in one table but the ones gone since, and Startup Jobs’ after them', async () => {
    await keepSome();
    const here = await boardHere(db);
    expect(namesIn(here)).toEqual([...ALL, ...STARTUPS]);
    expect([...here.from]).toEqual([0, 0, 1, 2, 3, 3]);
    expect([...here.within]).toEqual([0, 2, 1, 0, 0, 1]);
    expect(here).toMatchObject({ at: { files: 7, startupJobs: 9 }, isWhole: true });
    const look = { feed: 0, files: 0, startupJobs: 0 };
    expect(here.lists({ kept: [], same: new Set(), look }).all().count).toBe(6);
    expect(logged).toEqual([]);
  });

  it('has a shelf’s newest parts where the rest of it is still to come, less the ones gone from them', async () => {
    const { SE, others } = await keepSome();
    const part = { ...SE, parts: SE.parts.slice(1), without: 1 };
    await say(7, { SE: part, others }, ['SE']);
    const here = await boardHere(db);
    expect(namesIn(here)).toEqual(['harbour/4', 'northwind/5', ...STARTUPS]);
    // Half of one, so the rest of it is told from none.
    expect(here).toMatchObject({ shelves: 1.5, inPart: new Set(['SE']), isWhole: false });
    await say(7, { SE, others });
    const now = await boardHere(db, here);
    expect(namesIn(now)).toEqual([...ALL, ...STARTUPS]);
    expect(now).toMatchObject({ shelves: 2, inPart: new Set(), isWhole: true });
  });

  it('is searched by the words of every table it came from, each job in its own place', async () => {
    await keepSome();
    const here = await boardHere(db);
    const found = (role: string) => foundIn(here, role);
    // By a title, by an employer's name, and by both, with the ones gone from before them.
    expect(found('4')).toEqual(['Purser 4']);
    expect(found('harbour')).toEqual(['Purser 3', 'Purser 4']);
    expect(found('NORTH pur')).toEqual(['Purser 1', 'Purser 5']);
    expect(found('kelpl')).toEqual(['Purser purser-51', 'Purser purser-52']);
    expect(found('2')).toEqual([]);
  });

  it('is searched by the words kept with a table, not by reading each title again', async () => {
    await keepSome();
    const name = tableFile('others-a');
    const row = await db.shelves.get(name);
    if (row === undefined || !('table' in row)) throw new Error('No table');
    const { words } = keptTable(tableOf([by(NORTHWIND, job('5', { title: 'Diver' }))]));
    await db.shelves.put({ name, table: { ...row.table, words } });
    expect(foundIn(await boardHere(db), 'diver')).toEqual(['Purser 5']);
  });

  it('is the same from tables that an older copy of this kept as they came', async () => {
    await keepSome();
    const now = await boardHere(db);
    for (const row of await db.shelves.toArray()) {
      if (!('table' in row)) continue;
      const { table } = readKept(row.table);
      const jobs = Object.entries(table.jobs).map(([name, its]) => [
        name,
        Array.from<unknown>(its),
      ]);
      const file = { ...tableOf([]), ...table, jobs: Object.fromEntries(jobs) as unknown };
      await db.shelves.put({ name: row.name, bytes: zipped(file) });
    }
    const older = await boardHere(db);
    expect(older.table.jobs).toEqual(now.table.jobs);
    expect(older.written.map(({ words }) => words())).toEqual(
      now.written.map(({ words }) => ({
        titles: listed(words().titles),
        companies: listed(words().companies),
      })),
    );
    expect(older.written.map(({ titles }) => titles.words)).toEqual(
      now.written.map(({ titles }) => titles.words),
    );
    expect(older.isWhole).toBe(true);
  });

  it('is what was read before until something changes, but for when it was written', async () => {
    const { SE, others } = await keepSome();
    const before = await boardHere(db);
    await say(8, { SE, others });
    const same = await boardHere(db, before);
    expect(same).toEqual({ ...before, at: { files: 8, startupJobs: 9 } });
    expect(same.table).toBe(before.table);

    await keepStartups(10, 'Kelpline', job('purser-53'));
    const more = await boardHere(db, same);
    expect(more.table.length).toBe(7);
    await say(8, { SE, others }, ['DE']);
    expect((await boardHere(db, more)).isWhole).toBe(false);
    await say(8, { SE: { jobs: 2, parts: SE.parts.slice(0, 1) } });
    expect(namesIn(await boardHere(db, more)).slice(0, 3)).toEqual([
      ...['northwind/1', 'northwind/2', 'harbour/3'],
    ]);
  });

  it('goes without a shelf that can’t be read, and isn’t whole without it', async () => {
    const { SE, others } = await keepSome();
    const short = keptTable(tableOf([by(NORTHWIND, job('3'))]));
    for (const spoil of [
      () => db.shelves.delete(tableFile('SE-b')),
      () => db.shelves.put({ name: tableFile('SE-b'), bytes: new Uint8Array([1, 2]) }),
      () => db.shelves.put({ name: tableFile('SE-b'), bytes: zipped({ version: 1 }) }),
      () => db.shelves.put({ name: tableFile('SE-b'), table: { ...short, job: new Uint8Array() } }),
    ]) {
      await spoil();
      const here = await boardHere(db);
      expect(namesIn(here)).toEqual(['northwind/5', ...STARTUPS]);
      expect(here.isWhole).toBe(false);
      // It's here, so nobody's told to wait for it.
      expect(comingTo(here.coming, ['SE'])).toEqual([]);
      expect(logged.pop()).toEqual(['warn', 'Job board: a shelf couldn’t be read', 'SE']);
    }
    await say(9, { others });
    expect((await boardHere(db)).isWhole).toBe(true);
    await say(9, { SE: { ...SE, gone: 'lost' }, others });
    expect((await boardHere(db)).isWhole).toBe(false);
  });

  it('is read again once a file that was missing is here', async () => {
    const { SE, others } = await keepSome();
    const lost = await db.shelves.get(tableFile('SE-b'));
    await db.shelves.delete(tableFile('SE-b'));
    const before = await boardHere(db);
    expect(before.isWhole).toBe(false);
    if (lost === undefined) throw new Error('It was kept');
    await db.shelves.put(lost);
    await say(7, { SE, others });
    const here = await boardHere(db, before);
    expect(here.isWhole).toBe(true);
    expect(namesIn(here)).toEqual([...ALL, ...STARTUPS]);
  });

  it('has a job once that’s on two shelves, as when it changed from one to the other between refreshes', async () => {
    // Another board's employer can have the same name, and its jobs the same ids.
    const NAMESAKE = { ...HARBOUR, name: 'northwind' };
    const old = await keepPart('SE-a', [by(NORTHWIND, job('1'), job('2')), by(NAMESAKE, job('1'))]);
    const later = { countries: ['SE', 'NO'], title: 'Night Purser' };
    const moved = await keepPart('several-a', [by(NORTHWIND, job('8'), job('1', later))]);
    const both = (one: Part, other: Part) => ({
      SE: { jobs: 3, parts: [one] },
      several: { jobs: 2, parts: [other] },
    });
    const day = '2027-03-02';
    // The later is the one it is now, whichever shelf comes first.
    await say(7, both(old, { ...moved, day }));
    const here = await boardHere(db);
    expect(namesIn(here)).toEqual(['northwind/2', 'northwind/1', 'northwind/8', 'northwind/1']);
    const titles = (its: Here) => its.table.jobs.title;
    expect(titles(here)).toEqual(['Purser 2', 'Purser 1', 'Purser 8', 'Night Purser']);
    expect([...here.from]).toEqual([0, 0, 1, 1]);
    await say(8, both({ ...old, day }, moved));
    expect(titles(await boardHere(db))).toEqual(['Purser 1', 'Purser 2', 'Purser 1', 'Purser 8']);
    // One that's gone from the later is still where it was.
    const gone = await keepGone('several-gone', [[1]]);
    const several = { jobs: 1, parts: [{ ...moved, day }], gone };
    await say(9, { ...both(old, moved), several });
    expect(titles(await boardHere(db))).toEqual(['Purser 1', 'Purser 2', 'Purser 1', 'Purser 8']);
    // It isn't looked for among shelves that are all of one index, as it takes a while.
    await say(10, both(old, moved), [], true);
    expect(titles(await boardHere(db))).toHaveLength(5);
  });
});

describe('the jobs in the places chosen', () => {
  const table = openTable(
    tableOf([
      by(
        NORTHWIND,
        job('SE'),
        job('DE', { countries: ['DE'] }),
        job('SE and DE', { countries: ['SE', 'DE'] }),
        job('EU', { countries: [], regions: ['EU'] }),
        job('apac', { countries: [], regions: ['apac'] }),
        job('unsaid', { countries: [] }),
      ),
    ]),
  );
  const twins = new Map<number, number[]>();
  const thereIn = (...chosen: string[]) =>
    [...jobsThere({ table, twins }, chosen, NONE)].flatMap((is, at) =>
      is === THERE ? [table.jobs.job[at]] : [],
    );

  it('are those there, and the ones open to a part of the world they’re in', () => {
    expect(thereIn('SE')).toEqual(['SE', 'SE and DE', 'EU']);
    expect(thereIn('SG')).toEqual(['apac']);
    expect(thereIn('unsaid')).toEqual(['unsaid']);
    expect(thereIn('DE', 'unsaid')).toEqual(['DE', 'SE and DE', 'EU', 'unsaid']);
    expect(thereIn()).toEqual([]);
  });

  it('are told from the others there are, and with no place chosen there are none', () => {
    expect([...jobsThere({ table, twins }, ['SG'], NONE)]).toEqual([
      ...[AWAY, AWAY, AWAY, AWAY, THERE, AWAY],
    ]);
    expect([...jobsThere({ table, twins }, ['everywhere', 'but:DE'], NONE)]).toEqual([
      ...[THERE, AWAY, THERE, THERE, THERE, THERE],
    ]);
    expect([...jobsThere({ table, twins }, [], NONE)]).toEqual([0, 0, 0, 0, 0, 0]);
  });

  it('are every one there is for everywhere, less the ones only in places left out', () => {
    expect(thereIn('everywhere')).toHaveLength(6);
    expect(thereIn('everywhere', 'but:DE')).toEqual([
      ...['SE', 'SE and DE', 'EU', 'apac', 'unsaid'],
    ]);
    expect(thereIn('everywhere', 'but:SE', 'but:DE', 'but:unsaid')).toEqual(['EU', 'apac']);
  });

  it('have Startup Jobs’ copy of one only where the employer’s own isn’t among them', async () => {
    const own = { ...HARBOUR, company: 'Kelpline GmbH' };
    const part = await keepPart('SE-a', [
      by(
        own,
        job('1', { title: 'Cook' }),
        job('2', { title: 'Diver', countries: ['DE', 'SE'] }),
        job('3', { title: 'Deckhand', countries: ['DE'] }),
        job('4', { title: 'Boatman', countries: [] }),
        job('6', { title: 'Pilot' }),
        job('7', { title: 'Pilot', countries: ['NO'] }),
      ),
      by(NORTHWIND, job('5', { title: 'Night Cook' })),
    ]);
    await say(1, { SE: { jobs: 7, parts: [part] } });
    const titled = (id: number, title: string, countries = ['SE']) =>
      job(`one-${String(id)}`, { title, countries });
    await keepStartups(
      ...[2, 'Kelpline'],
      ...[titled(61, 'Cook'), titled(62, 'Diver'), titled(63, 'Deckhand'), titled(64, 'Boatman')],
      ...[titled(65, 'Night Cook'), titled(66, 'Deckhand', []), titled(67, 'Pilot', ['NO', 'SE'])],
      ...[titled(68, 'Cook', [])],
    );
    const here = await boardHere(db);
    const startups = (chosen: string[], kept = NONE) =>
      namesIn(here, jobsThere(here, chosen, kept)).filter((name) => name.startsWith('Kelpline'));
    // The boatman's is nowhere they say, which isn't among the places here.
    expect(startups(['SE'])).toEqual(['one-63', 'one-64', 'one-65'].map((id) => `Kelpline/${id}`));
    expect(startups(['everywhere'])).toEqual(['one-63', 'one-65'].map((id) => `Kelpline/${id}`));
    // Nor is one that says nowhere, with the employer's own there or in another place too.
    const left = [...jobsThere(here, ['SE'], NONE)].flatMap((is, at) =>
      is === 0 ? [here.table.jobs.job[at]] : [],
    );
    expect(left).toEqual(['one-61', 'one-62', 'one-66', 'one-67', 'one-68']);
    // One they keep stays, by its number there.
    expect(startups(['everywhere'], new Set(['startup-jobs|61', 'lever|harbour/2']))).toEqual(
      ['one-61', 'one-63', 'one-65'].map((id) => `Kelpline/${id}`),
    );
  });
});

describe('the fits of the jobs kept in the browser', () => {
  const profile = Profile.parse({
    ...{ id: 'p', name: 'Mine', headline: 'Purser', summary: 'Kelp and tide, and quay4.' },
    ...{ createdAt: 0, updatedAt: 0 },
  });
  const against = { profile, now: new Date('2027-03-01') };
  const scoring = scorer(against);
  if (scoring === undefined) throw new Error('This profile has something to measure');

  it('are those of the same jobs in one table with one index of words', async () => {
    await keepSome();
    const here = await boardHere(db);
    const held = Array.from({ length: here.table.length }, (_, at) => {
      const { job: id = '' } = here.table.jobAt(at) ?? {};
      const asks = { 4: asking('kelp'), 'purser-52': asking('tide', 'salt') }[id];
      return by(NORTHWIND, job(id, asks && { asks }));
    });
    const earned = new Uint32Array(held.length);
    for (const pack of wordPacksOf(held, 1)) addEarned(pack, scoring.words, earned);
    const wanted = tableFits(withTitles(tableOf(held)), scoring, earned);
    expect(new Set(wanted).size).toBeGreaterThan(2);
    expect(await fitsHere(db, here, against)).toMatchObject({
      ...{ fits: wanted, known: wanted.map(() => 1) },
    });
  });

  it('are those of each job by itself, which says what fits as well', async () => {
    await keepSome();
    const here = await boardHere(db);
    const skills = ['Tide', 'Salt', 'Quay3'].map((name) => ({ id: name, name }));
    const skilled = Profile.parse({ ...profile, skills });
    for (const theirs of [against, { ...against, profile: skilled }]) {
      const fitting = await fitsHere(db, here, theirs);
      const whole = [...(fitting?.fits ?? [])];
      const each = whole.map((_, at) => fitting?.fitAt(at));
      expect(each.map((fit) => (fit?.score ?? -1) + 1)).toEqual(whole);
      const terms = each.map((fit) =>
        fit?.fits.flatMap((point) => (point.kind === 'terms' ? point.terms : [])),
      );
      expect(terms).toEqual(
        theirs === against
          ? whole.map(() => [])
          : [['Tide'], ['Tide', 'Quay3'], [], ['Tide'], ['Tide'], ['Tide', 'Salt']],
      );
    }
    expect((await fitsHere(db, here, against))?.fitAt(6)).toBeUndefined();
    await db.shelves.delete(packFile('SE-a', packOf('kelp', PACKS)));
    const some = await fitsHere(db, here, against);
    expect(some?.fitAt(0)).toBeUndefined();
    expect(some?.fitAt(2)).toBeDefined();
  });

  it('aren’t known for a part whose words haven’t all come', async () => {
    await keepSome();
    const here = await boardHere(db);
    const { fits: whole = new Uint8Array() } = (await fitsHere(db, here, against)) ?? {};
    await db.shelves.delete(packFile('SE-a', packOf('kelp', PACKS)));
    const some = await fitsHere(db, here, against);
    expect(some?.fits).toEqual(Uint8Array.of(0, 0, ...whole.slice(2)));
    expect(some?.known).toEqual(whole.map((_, at) => Number(at > 1)));
    expect(whole.every((fit) => fit > 0)).toBe(true);
    // Nor for one that isn't whole itself.
    await db.shelves.put({
      name: packFile('SE-b', packOf('kelp', PACKS)),
      bytes: new Uint8Array(),
    });
    const none = await fitsHere(db, here, against);
    expect(none?.fits.slice(0, 3)).toEqual(Uint8Array.of(0, 0, 0));
  });

  it('are none against a profile with nothing to measure', async () => {
    await keepSome();
    const empty = { ...against, profile: { ...profile, headline: '', summary: '' } };
    expect(await fitsHere(db, await boardHere(db), empty)).toBeUndefined();
  });
});

describe('how many jobs came to the board', () => {
  it('is the ones there now that weren’t before, in the places chosen, and not kept', async () => {
    const { SE, others } = await keepSome();
    const before = await boardHere(db);
    const count = async (kept = NONE, chosen = ['SE']) => {
      const now = await boardHere(db, before);
      return newSince(before, now, jobsThere(now, chosen, kept), kept);
    };
    expect(await count()).toBe(0);
    // Written whole again, with two more, and one they'd have to look elsewhere for.
    const again = await keepPart('SE-c', [
      by(NORTHWIND, job('1'), job('7'), job('8')),
      by(HARBOUR, job('3'), job('4', { title: 'Cook' })),
    ]);
    const more = await keepPart('others-b', [by(NORTHWIND, job('9', { countries: ['IS'] }))]);
    const next = { ...others, parts: [...others.parts, more] };
    await say(8, { SE: { jobs: 5, parts: [again] }, others: next });
    expect(await count()).toBe(2);
    expect(await count(new Set(['ashby|northwind/7']))).toBe(1);
    expect(await count(NONE, ['SE', 'IS'])).toBe(3);
    expect(await count(NONE, ['IS'])).toBe(1);
    // One of Startup Jobs' too, where its employer's own board hasn't it.
    await keepStartups(12, 'Kelpline', job('purser-51'), job('purser-59'));
    await keepStartups(12, 'Northwind Freight', job('purser-60', { title: 'Purser 7' }));
    expect(await count()).toBe(3);
    // Without the board's own, theirs is there.
    await say(9, { SE, others });
    expect(await count()).toBe(2);
    // The two that were gone from what was here, come back.
    await say(10, { SE: { jobs: 5, parts: SE.parts }, others });
    expect(await count()).toBe(4);
    expect(await count(new Set(['ashby|northwind/2']))).toBe(3);
  });
});
