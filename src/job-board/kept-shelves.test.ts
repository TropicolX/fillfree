import 'fake-indexeddb/auto';
import { gzipSync } from 'node:zlib';
import { Dexie } from 'dexie';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { type LogLevel, setLogSink } from '../lib/logger';
import { AppDb } from '../storage/db';
import type { BoardComing } from './coming';
import type { BoardJob } from './job';
import {
  hostedIndex,
  KeptShelves,
  packsHere,
  refreshShelves,
  shelvesHere,
  tableIn,
  type Wanted,
} from './kept-shelves';
import { FORM, readKept } from './kept-table';
import { packFile, type Part, type Shelf, tableFile } from './shelf-index';
import { tableOf } from './table';
import { packOf, wordPacksOf } from './word-index';

/* The job board's shelves kept in the browser, from a stand-in for where they're hosted. */

const SITE = 'https://jobs.fillfree.app/2/';
const NONE: ReadonlySet<string> = new Set();
const THEIRS = new Set(['kelp', 'tide', 'quay']);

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

const job = (id: string): BoardJob => ({
  ...{ job: id, title: 'Purser', places: [], countries: [], regions: [], remote: false },
  asks: {
    ...{ title: ['purser'], languages: [] },
    terms: ['kelp', 'tide', id].map((key) => ({ key, shown: key, weight: 2, asked: true })),
  },
});

/** What's hosted, by name, with each file it was asked for but the index. */
function hosting() {
  const files = new Map<string, Uint8Array<ArrayBuffer>>();
  const asked: string[] = [];
  const options: (RequestInit | undefined)[] = [];
  let shelves: Record<string, Shelf> = {};
  let at = 0;
  let isDown = false;
  let most = 0;
  let open = 0;
  return {
    files,
    asked,
    options,
    /** The most files it was asked for at once. */
    most: () => most,
    down: (now: boolean) => {
      isDown = now;
    },
    /** Puts a part of a shelf up, its words in so many packs. */
    part(name: string, ids: readonly string[], packs = 1): Part {
      const employer = { board: 'ashby' as const, name: 'northwind', company: 'Northwind Freight' };
      const held = [{ employer, jobs: ids.map(job) }];
      files.set(tableFile(name), new Uint8Array(gzipSync(JSON.stringify(tableOf(held)))));
      for (const [pack, bytes] of wordPacksOf(held, packs).entries()) {
        files.set(packFile(name, pack), new Uint8Array(bytes));
      }
      return { name, day: '2027-03-01', jobs: ids.length, packs };
    },
    gone(name: string, places: number[][]): string {
      files.set(name, new Uint8Array(gzipSync(JSON.stringify(places))));
      return name;
    },
    /** Puts up an index of these shelves. */
    index(next: Record<string, Shelf>) {
      shelves = next;
      at += 1;
    },
    send: (async (input: string, init?: RequestInit) => {
      const name = input.replace(SITE, '');
      options.push(init);
      if (name === 'index.json') return Response.json({ at, jobs: 9, shelves, places: {} });
      asked.push(name);
      open += 1;
      most = Math.max(most, open);
      await Promise.resolve();
      open -= 1;
      const file = files.get(name);
      if (isDown || file === undefined) return new Response(null, { status: 404 });
      return new Response(file);
    }) as typeof fetch,
  };
}

/** Counts how often what's here is said, from before the database is first opened. */
function countSaid(): () => number {
  let said = 0;
  db.use({
    stack: 'dbcore',
    create: (core) => ({
      ...core,
      table: (name) => {
        const table = core.table(name);
        const isSaid = (rows: readonly object[]) => rows.some((row) => 'coming' in row);
        return {
          ...table,
          mutate: (asked) => {
            if (asked.type === 'put' && isSaid(asked.values as object[])) said += 1;
            return table.mutate(asked);
          },
        };
      },
    }),
  });
  return () => said;
}

const names = async () => (await db.shelves.toCollection().primaryKeys()).sort();
/** The jobs of a table that's here in the form of now, and nothing for another. */
const jobsIn = async (name: string) => {
  const row = await db.shelves.get(tableFile(name));
  return row !== undefined && 'table' in row ? readKept(row.table).table.jobs.job : undefined;
};
const isOn = () => Promise.resolve(true);
const refreshFrom = async (send: typeof fetch, wanted: Omit<Wanted, 'isOn'>) =>
  refreshShelves(db, await hostedIndex(send), { ...wanted, isOn }, send);
const refresh = (site: ReturnType<typeof hosting>, words = NONE, countries: string[] = []) =>
  refreshFrom(site.send, { countries, words });

describe('the job board’s shelves, kept in the browser', () => {
  it('are told of as they come: a table by its jobs, as much of it as has, then the packs', async () => {
    const site = hosting();
    const big = site.part('SE-1', ['1', '2', '3', '4'], 4);
    const small = site.part('US-1', ['5'], 4);
    // One of the big one's is gone since.
    site.index({ SE: { jobs: 3, parts: [big] }, US: { jobs: 1, parts: [small] } });
    const told: Omit<BoardComing, 'jobs'>[] = [];
    // Each file in two halves.
    const halves = (async (input: string, init?: RequestInit) => {
      const answer = await site.send(input, init);
      const bytes = new Uint8Array(await answer.arrayBuffer());
      const middle = Math.ceil(bytes.length / 2);
      const body = new ReadableStream({
        start: (to) => {
          to.enqueue(bytes.slice(0, middle));
          to.enqueue(bytes.slice(middle));
          to.close();
        },
      });
      return new Response(body, { headers: { 'content-length': String(bytes.length) } });
    }) as typeof fetch;
    const onShare = (come: Omit<BoardComing, 'jobs'>) => told.push(come);
    const wanted = { countries: ['SE'], onShare };
    /** What was told of it since this was last asked for. */
    const sinceThen = () => told.splice(0);
    const sharesOf = (come: readonly { share: number }[]) => come.map(({ share }) => share);
    expect(await refreshFrom(halves, { ...wanted, words: NONE })).toBe(true);
    const tables = sinceThen();
    const shares = sharesOf(tables);
    // Three of the four jobs are in the first, and there's nothing between none of it and all.
    const [none, half, most, first] = shares;
    expect(none).toBe(0);
    expect(half).toBeGreaterThan(0.3);
    expect(half).toBeLessThan(0.4);
    expect(most).toBeLessThan(0.675);
    expect(first).toBeCloseTo(0.675);
    // Every table is here, and the packs are for once there are words.
    expect(shares.at(-1)).toBeCloseTo(0.9);
    expect(shares).toEqual([...shares].sort((one, other) => one - other));
    // Each shelf by its own jobs, the first's before the other has begun.
    const se = { shelf: 'SE', jobs: 3 };
    const us = { shelf: 'US', jobs: 1 };
    expect(tables[0]).toEqual({
      ...{ share: 0, fit: 0 },
      shelves: [
        { ...se, share: 0 },
        { ...us, share: 0 },
      ],
    });
    expect(tables[1]?.shelves[0]?.share).toBeCloseTo((half ?? 0) / 0.675);
    expect(tables[3]?.shelves).toEqual([
      { ...se, share: 1 },
      { ...us, share: 0 },
    ]);
    const allHere = [
      { ...se, share: 1 },
      { ...us, share: 1 },
    ];
    expect(tables.at(-1)).toMatchObject({ shelves: allHere, fit: 0 });

    // A pack counts once it's here, each as much as another.
    expect(await refreshFrom(halves, { ...wanted, words: THEIRS })).toBe(true);
    const packed = sinceThen();
    expect(packed[0]?.share).toBeCloseTo(0.9);
    expect(packed.at(-1)).toEqual({ share: 1, shelves: allHere, fit: 1 });
    const packs = new Set([...THEIRS].map((word) => packOf(word, 4))).size * 2;
    const fits = packed.map(({ fit }) => fit);
    expect(new Set(fits)).toEqual(
      new Set(Array.from({ length: packs + 1 }, (_, came) => came / packs)),
    );
    expect(fits).toEqual([...fits].sort((one, other) => one - other));
    expect(new Set(sharesOf(packed).map((share) => share.toFixed(4))).size).toBe(packs + 1);
    // With everything here, it's all here from the first.
    expect(await refreshFrom(site.send, { ...wanted, words: THEIRS })).toBe(true);
    expect(sinceThen()).toEqual([{ share: 1, shelves: allHere, fit: 1 }]);
    // A board with no jobs has none to come, nor has a shelf.
    site.index({ SE: { jobs: 0, parts: [] } });
    await refreshFrom(site.send, { ...wanted, words: NONE });
    expect(sinceThen()).toEqual([
      { share: 0.9, shelves: [{ shelf: 'SE', jobs: 0, share: 1 }], fit: 0 },
    ]);
  });

  it('are nothing before they’re first fetched', async () => {
    expect(await shelvesHere(db)).toBeUndefined();
  });

  it('are every shelf’s tables, in the form they’re quickest read in, and lists of jobs gone', async () => {
    const site = hosting();
    const SE = { jobs: 3, parts: [site.part('SE-a', ['1', '2', '3']), site.part('SE-b', ['4'])] };
    const others = { jobs: 1, parts: [site.part('others-a', ['5'])] };
    site.index({ SE: { ...SE, gone: site.gone('SE-gone-a.json.gz', [[1]]) }, others });
    expect(await refresh(site)).toBe(true);
    expect(await shelvesHere(db)).toEqual({
      name: 'index.json',
      at: 1,
      shelves: { SE: { ...SE, gone: 'SE-gone-a.json.gz' }, others },
      coming: [],
      isOfOne: true,
      form: FORM,
    });
    const files = ['SE-a.json.gz', 'SE-b.json.gz', 'SE-gone-a.json.gz', 'others-a.json.gz'];
    expect(await names()).toEqual([...files, 'index.json'].sort());
    expect(await db.shelves.get('SE-gone-a.json.gz')).toEqual({
      ...{ name: 'SE-gone-a.json.gz', bytes: site.files.get('SE-gone-a.json.gz') },
    });
    expect(await jobsIn('SE-a')).toEqual(['1', '2', '3']);
    expect(await jobsIn('SE-b')).toEqual(['4']);
    expect(await jobsIn('others-a')).toEqual(['5']);
    for (const row of await db.shelves.toArray()) expect(KeptShelves.parse(row)).toEqual(row);
  });

  it('ask with nothing that says who’s asking, and for the index each time', async () => {
    const site = hosting();
    site.index({ SE: { jobs: 1, parts: [site.part('SE-a', ['1'])] } });
    await refresh(site);
    const [index, table] = site.options;
    expect(index).toMatchObject({ credentials: 'omit', cache: 'no-cache' });
    expect(table).toMatchObject({ credentials: 'omit', cache: 'no-store' });
  });

  it('have the packs of words that their profile’s are in, and no others', async () => {
    const site = hosting();
    const parts = [site.part('SE-a', ['1', '2'], 16), site.part('SE-b', ['3'], 2)];
    site.index({ SE: { jobs: 3, parts } });
    await refresh(site, THEIRS);
    const theirs = parts.flatMap(({ name, packs }) =>
      [...THEIRS].map((word) => packFile(name, packOf(word, packs))),
    );
    expect(new Set(theirs).size).toBeLessThan(18);
    const packs = (await names()).filter((name) => name.startsWith('words/'));
    expect(packs).toEqual([...new Set(theirs)].sort());
    expect(site.asked.filter((name) => name.startsWith('words/')).sort()).toEqual(packs);

    // Another profile's come in their place, with the tables as they are.
    site.asked.length = 0;
    const word = Array.from({ length: 99 }, (_, at) => `rope${String(at)}`).find(
      (one) => !theirs.includes(packFile('SE-a', packOf(one, 16))) && packOf(one, 2) === 0,
    );
    const next = ['SE-a', 'SE-b'].map((name, at) =>
      packFile(name, packOf(word ?? '', at ? 2 : 16)),
    );
    await refresh(site, new Set([word ?? '']));
    expect(site.asked).toEqual(next.filter((name) => !theirs.includes(name)));
    expect((await names()).filter((name) => name.startsWith('words/'))).toEqual(next.sort());
  });

  it('come with the ones for their countries first, then the biggest, said a few times on the way', async () => {
    const said = countSaid();
    const site = hosting();
    const its = (shelf: string, jobs: number) => ({ jobs, parts: [site.part(shelf, [shelf])] });
    const shelves = {
      ...{ US: its('US', 90), SE: its('SE', 5), several: its('several', 50), GB: its('GB', 70) },
      ...{ others: its('others', 80) },
    };
    site.index(shelves);
    let seen: { here: string[]; coming: string[] }[] = [];
    const send: typeof fetch = async (...asked) => {
      const now = await shelvesHere(db);
      if (now) seen.push({ here: Object.keys(now.shelves), coming: now.coming });
      return site.send(...asked);
    };
    const theirs = { countries: ['SE', 'KE'], words: NONE };
    await refreshFrom(send, theirs);
    const order = ['others', 'several', 'SE', 'US', 'GB'];
    expect(site.asked).toEqual(order.map((name) => tableFile(name)));
    // The first there is, then all of theirs, then every one.
    const there = [0, 1, 1, 3, 3];
    expect(seen.map(({ here }) => here)).toEqual(there.map((at) => order.slice(0, at)));
    expect(seen.map(({ coming }) => coming)).toEqual(there.map((at) => order.slice(at)));
    expect((await shelvesHere(db))?.coming).toEqual([]);
    expect(said()).toBe(4);

    // Where some of theirs can't be had: the last of them, the first asked for, all but that one.
    const files = new Map(site.files);
    for (const [lost, there] of [
      [['SE'], [0, 1, 1, 2, 2]],
      [['others'], [0, 0, 0, 2, 2]],
      [
        ['several', 'SE'],
        [0, 1, 1, 1, 1],
      ],
    ] as const) {
      await db.shelves.clear();
      for (const [name, file] of files) site.files.set(name, file);
      for (const name of lost) site.files.delete(tableFile(name));
      seen = [];
      expect(await refreshFrom(send, theirs)).toBe(false);
      expect(seen.map(({ here }) => here.length)).toEqual(there);
      expect((await shelvesHere(db))?.coming).toEqual(lost);
    }
  });

  it('ask only for what’s new, and let go of what’s no longer needed', async () => {
    const site = hosting();
    const [a, b] = [site.part('SE-a', ['1', '2']), site.part('SE-b', ['3'])];
    const GB = { jobs: 1, parts: [site.part('GB-a', ['9'])] };
    const gone = site.gone('SE-gone-a.json.gz', [[0]]);
    site.index({ SE: { jobs: 2, parts: [a, b], gone }, GB });
    await refresh(site, THEIRS);
    site.asked.length = 0;
    await refresh(site, THEIRS);
    expect(site.asked).toEqual([]);

    const c = site.part('SE-c', ['3', '4']);
    const next = { jobs: 3, parts: [a, c], gone: site.gone('SE-gone-b.json.gz', [[1]]) };
    site.index({ SE: next });
    await refresh(site, THEIRS);
    expect(site.asked.sort()).toEqual(
      ['SE-c.json.gz', 'SE-gone-b.json.gz', packFile('SE-c', 0)].sort(),
    );
    expect(await shelvesHere(db)).toMatchObject({ at: 2, shelves: { SE: next } });
    expect((await shelvesHere(db))?.shelves['GB']).toBeUndefined();
    expect(await names()).toEqual(
      [
        ...['SE-a.json.gz', 'SE-c.json.gz', 'SE-gone-b.json.gz', 'index.json'],
        ...[packFile('SE-a', 0), packFile('SE-c', 0)],
      ].sort(),
    );
  });

  it('say what’s here again only where there’s something new for whoever shows them', async () => {
    const said = countSaid();
    const site = hosting();
    const SE = { jobs: 1, parts: [site.part('SE-a', ['1'], 64)] };
    site.index({ SE });
    await refresh(site);
    // That it's coming, and that it's here.
    expect(said()).toBe(2);
    await refresh(site);
    expect(said()).toBe(2);
    // Their profile's packs are news, though the shelf's the same.
    await refresh(site, THEIRS);
    expect(said()).toBe(3);
    await refresh(site, THEIRS);
    expect(said()).toBe(3);
    // A shelf that's here is said to be another once, when all of its files have come.
    SE.parts.push(site.part('SE-b', ['2'], 64));
    site.index({ SE });
    await refresh(site, THEIRS);
    expect(said()).toBe(4);
    // One that's coming, one that's here, and nothing more of the one that couldn't be had.
    const GB = { jobs: 1, parts: [{ name: 'GB-a', day: '2027-03-01', jobs: 1, packs: 1 }] };
    const US = { jobs: 9, parts: [site.part('US-a', ['7'])] };
    site.index({ SE, GB, US });
    await refresh(site);
    expect(said()).toBe(6);
  });

  it('say whether they’re all as one index has them, where no job is on two', async () => {
    const site = hosting();
    const index = (of: string, ofGB = of) => {
      const its = (shelf: string, name = of) => ({
        ...{ jobs: 1, parts: [site.part(`${shelf}-${name}`, [shelf])] },
      });
      site.index({ SE: its('SE'), DE: its('DE'), GB: its('GB', ofGB) });
    };
    /** What's said as each file is asked for. */
    let seen: unknown[] = [];
    const send: typeof fetch = async (...asked) => {
      seen.push((await shelvesHere(db))?.isOfOne);
      return site.send(...asked);
    };
    const again = () => refreshFrom(send, { countries: ['SE'], words: NONE });
    index('a');
    expect(await again()).toBe(true);
    // The first time they're all of the one there is. What's said for the index's own is nothing.
    expect(seen).toEqual([undefined, true, true, true]);

    seen = [];
    index('b');
    expect(await again()).toBe(true);
    // Until the first of the next one's has come, and once they all have.
    expect(seen).toEqual([true, true, false, false]);
    expect((await shelvesHere(db))?.isOfOne).toBe(true);

    // The others are as this one has them too, until the one that isn't has come.
    seen = [];
    index('b', 'new');
    await again();
    expect(seen).toEqual([true, true]);

    index('c');
    site.files.delete(tableFile('GB-c'));
    expect(await again()).toBe(false);
    expect((await shelvesHere(db))?.isOfOne).toBe(false);

    // It isn't known of what an older copy of this left, until they've all been looked at.
    index('d');
    await again();
    for (const [next, said] of [
      ['d', [undefined]],
      ['e', [undefined, false, false, false]],
    ] as const) {
      const { isOfOne: _, ...older } = (await shelvesHere(db)) ?? {};
      await db.shelves.put(KeptShelves.parse(older));
      seen = [];
      index(next);
      expect(await again()).toBe(true);
      expect(seen).toEqual(said);
      expect((await shelvesHere(db))?.isOfOne).toBe(true);
    }
  });

  it('keep a shelf as it was where its files can’t be had, and go on with the others', async () => {
    const site = hosting();
    const was = { jobs: 1, parts: [site.part('SE-a', ['1'])] };
    site.index({ SE: was });
    await refresh(site);
    const US = { jobs: 9, parts: [site.part('US-a', ['7'])] };
    const cut = (whole: Uint8Array<ArrayBuffer>) => whole.slice(0, -2);
    const other = () => new Uint8Array(gzipSync('{"jobs":[]}'));
    const ways = [() => undefined, cut, other].flatMap((broken) => [
      { broken, of: (name: string) => tableFile(name) },
      { broken, of: (name: string) => packFile(name, 1) },
    ]);
    for (const [at, { broken, of }] of ways.entries()) {
      const next = `SE-b${String(at)}`;
      site.index({ SE: { jobs: 2, parts: [site.part(next, ['1', '2'], 2)] }, US });
      const now = broken(site.files.get(of(next)) ?? new Uint8Array());
      if (now === undefined) site.files.delete(of(next));
      else site.files.set(of(next), now);
      expect(await refresh(site, new Set('abcdefgh'))).toBe(false);
      expect(logged.at(-1)?.[2]).toBe('SE');
      // Written when it was: some of what's newer isn't here.
      expect(await shelvesHere(db)).toMatchObject({ at: 1, shelves: { SE: was, US }, coming: [] });
      expect(await names()).toContain('SE-a.json.gz');
      expect(await names()).not.toContain(of(next));
    }
    const SE = { jobs: 2, parts: [site.part('SE-c', ['1', '2'])] };
    site.index({ SE, US });
    expect(await refresh(site)).toBe(true);
    expect(await shelvesHere(db)).toMatchObject({ at: 8, shelves: { SE, US }, coming: [] });
    expect(await names()).toEqual(['SE-c.json.gz', 'US-a.json.gz', 'index.json']);
  });

  it('tell a part whose packs of their words are here from one whose aren’t, as after they’ve changed', async () => {
    const site = hosting();
    const [a, b] = [site.part('SE-a', ['1', '2'], 64), site.part('SE-b', ['3'], 64)];
    const was = { jobs: 3, parts: [a, b] };
    site.index({ SE: was });
    await refresh(site, THEIRS);
    const packs = (name: string, words: ReadonlySet<string>) =>
      [...new Set([...words].map((word) => packOf(word, 64)))].map((pack) =>
        site.files.get(packFile(name, pack)),
      );
    expect(await packsHere(db, was.parts, THEIRS)).toEqual(
      new Map([a, b].map(({ name }) => [name, packs(name, THEIRS)])),
    );
    // No words are in no packs, which is all of them.
    expect(await packsHere(db, was.parts, NONE)).toEqual(
      new Map([a, b].map((one) => [one.name, []])),
    );

    // Before the next refresh, one that shares a pack with theirs doesn't make up for the rest.
    const next = new Set(['kelp', 'rope', 'sail']);
    expect(await packsHere(db, was.parts, next)).toEqual(new Map());

    // The first part is still hosted, so its packs come; the second's gone, and what's new can't be had.
    const c = site.part('SE-c', ['3', '4'], 64);
    site.index({ SE: { jobs: 4, parts: [a, c] } });
    site.files.delete(tableFile('SE-c'));
    expect(await refresh(site, next)).toBe(false);
    expect((await shelvesHere(db))?.shelves).toEqual({ SE: was });
    expect(await packsHere(db, was.parts, next)).toEqual(new Map([['SE-a', packs('SE-a', next)]]));

    site.part('SE-c', ['3', '4'], 64);
    expect(await refresh(site, next)).toBe(true);
    expect([...(await packsHere(db, [a, c], next)).keys()]).toEqual(['SE-a', 'SE-c']);
  });

  it('go on from the files that came, where they were cut off', async () => {
    const site = hosting();
    site.index({ SE: { jobs: 2, parts: [site.part('SE-a', ['1', '2'], 40)] } });
    const words = new Set(Array.from({ length: 200 }, (_, at) => String(at)));
    let sent = 0;
    const cutOff: typeof fetch = async (...asked) => {
      sent += 1;
      return sent > 20 ? new Response(null, { status: 503 }) : site.send(...asked);
    };
    expect(await refreshFrom(cutOff, { countries: [], words })).toBe(false);
    // Its jobs are here to look among, though how well some fit isn't known.
    expect(await shelvesHere(db)).toMatchObject({ at: 0, coming: [] });
    expect((await shelvesHere(db))?.shelves).toHaveProperty('SE');
    const came = (await names()).filter((name) => name !== 'index.json');
    expect(came.length).toBeGreaterThan(15);
    // Nor are they let go of by another that's cut off.
    site.down(true);
    expect(await refresh(site, words)).toBe(false);
    expect(await names()).toEqual(expect.arrayContaining(came));
    site.down(false);
    site.asked.length = 0;
    expect(await refresh(site, words)).toBe(true);
    expect(site.asked.length).toBeGreaterThan(10);
    expect(site.asked.filter((name) => came.includes(name))).toEqual([]);
  });

  it('are kept again in the form of now where they’re here in another, and not asked for', async () => {
    const site = hosting();
    const [a, b] = [site.part('SE-a', ['1', '2']), site.part('SE-b', ['3'])];
    const [c, d] = [site.part('DE-c', ['4']), site.part('GB-d', ['5'])];
    const gone = site.gone('SE-gone-a.json.gz', [[0]]);
    const SE = { jobs: 2, parts: [a, b], gone };
    // An older copy kept files as they came. It was cut off with one of Germany's here, and there's
    // a table here that can't be read.
    site.index({ SE, DE: { jobs: 1, parts: [c] }, GB: { jobs: 1, parts: [d] } });
    for (const name of [tableFile('SE-a'), tableFile('SE-b'), tableFile('DE-c'), gone]) {
      await db.shelves.put({ name, bytes: site.files.get(name) ?? new Uint8Array() });
    }
    await db.shelves.put({ name: tableFile('SE-b'), bytes: new Uint8Array([1, 2, 3]) });
    await db.shelves.put({ name: 'index.json', at: 0, shelves: { SE }, coming: ['DE', 'GB'] });
    expect(await refresh(site)).toBe(true);
    expect(site.asked.sort()).toEqual([tableFile('GB-d'), tableFile('SE-b')]);
    for (const [name, jobs] of Object.entries({
      ...{ 'SE-a': ['1', '2'], 'SE-b': ['3'], 'DE-c': ['4'], 'GB-d': ['5'] },
    })) {
      expect(await jobsIn(name)).toEqual(jobs);
    }
    expect(await shelvesHere(db)).toMatchObject({ coming: [], form: FORM });
    expect(logged).toEqual([
      ['warn', 'Job board: a table here couldn’t be read', tableFile('SE-b')],
    ]);
  });

  it('are kept again too where what’s hosted now can’t be had, so they stay', async () => {
    const site = hosting();
    const SE = { jobs: 1, parts: [site.part('SE-old', ['1'])] };
    const old = site.files.get(tableFile('SE-old')) ?? new Uint8Array();
    await db.shelves.put({ name: tableFile('SE-old'), bytes: old });
    await db.shelves.put({ name: 'index.json', at: 1, shelves: { SE }, coming: [] });
    site.index({ SE: { jobs: 1, parts: [site.part('SE-new', ['2'])] } });
    site.files.delete(tableFile('SE-new'));
    expect(await refresh(site)).toBe(false);
    expect(await jobsIn('SE-old')).toEqual(['1']);
    expect(await shelvesHere(db)).toMatchObject({ shelves: { SE }, form: FORM });
  });

  it('are left as they were where there’s no room to keep them again, and tried the next time', async () => {
    const site = hosting();
    const parts = [site.part('SE-a', ['1']), site.part('SE-b', ['2'])];
    const shelves = { SE: { jobs: 2, parts } };
    site.index(shelves);
    for (const { name } of parts) {
      const bytes = site.files.get(tableFile(name)) ?? new Uint8Array();
      await db.shelves.put({ name: tableFile(name), bytes });
    }
    await db.shelves.put({ name: 'index.json', at: 1, shelves, coming: [] });
    const full = new DOMException('No room', 'QuotaExceededError');
    const put = vi.spyOn(db.shelves, 'put').mockRejectedValueOnce(full);
    expect(await refresh(site)).toBe(true);
    expect(await jobsIn('SE-a')).toBeUndefined();
    const { table } = await tableIn(await db.shelves.get(tableFile('SE-a')));
    expect(table.jobs.job).toEqual(['1']);
    expect(await jobsIn('SE-b')).toEqual(['2']);
    expect((await shelvesHere(db))?.form).toBeUndefined();
    expect(logged).toEqual([
      ['warn', 'Job board: a table here couldn’t be kept again', tableFile('SE-a')],
    ]);
    put.mockRestore();
    expect(await refresh(site)).toBe(true);
    expect(await jobsIn('SE-a')).toEqual(['1']);
    expect((await shelvesHere(db))?.form).toBe(FORM);
    expect(site.asked).toEqual([]);
  });

  it('are gone through again only where the form is another', async () => {
    const site = hosting();
    site.index({ SE: { jobs: 1, parts: [site.part('SE-a', ['1'])] } });
    await refresh(site);
    /** What a title's words were in some other form. */
    const spoil = async (form: number) => {
      const [row, here] = [await db.shelves.get(tableFile('SE-a')), await shelvesHere(db)];
      if (row === undefined || !('table' in row) || here === undefined) throw new Error('No table');
      const { table } = row;
      const words = new TextEncoder().encode('sailor\u0000');
      await db.shelves.put({ ...row, table: { ...table, titles: { ...table.titles, words } } });
      await db.shelves.put({ ...here, form });
    };
    const words = async () => {
      const row = await db.shelves.get(tableFile('SE-a'));
      return row !== undefined && 'table' in row && readKept(row.table).titles.words;
    };
    await spoil(FORM);
    await refresh(site);
    expect(await words()).toEqual(['sailor']);
    await spoil(FORM + 1);
    await refresh(site);
    expect(await words()).toEqual(['purser']);
    expect((await shelvesHere(db))?.form).toBe(FORM);
    expect(site.asked).toEqual([tableFile('SE-a')]);
  });

  it('say a shelf that hasn’t come yet is coming, and refuse a list of jobs gone that isn’t one', async () => {
    const site = hosting();
    const gone = site.gone('SE-gone-a.json.gz', [[0]]);
    site.files.set(gone, new Uint8Array(gzipSync('[["0"]]')));
    site.index({ SE: { jobs: 1, parts: [site.part('SE-a', ['1'])], gone } });
    expect(await refresh(site)).toBe(false);
    expect(await shelvesHere(db)).toMatchObject({ at: 0, shelves: {}, coming: ['SE'] });
  });

  it('are asked for so many at a time: a few tables, or a hundred packs', async () => {
    const site = hosting();
    const words = new Set(Array.from({ length: 2000 }, (_, at) => String(at)));
    const parts = Array.from({ length: 30 }, (_, at) => site.part(`SE-${String(at)}`, ['1']));
    site.index({ SE: { jobs: 30, parts } });
    await refresh(site);
    expect(site.asked).toHaveLength(30);
    expect(site.most()).toBe(12);
    site.index({ SE: { jobs: 2, parts: [site.part('SE-a', ['1', '2'], 256)] } });
    await refresh(site, words);
    expect(site.asked.length).toBeGreaterThan(250);
    expect(site.most()).toBe(100);
    // One that's down isn't asked for all of them, nor for the packs of a table that didn't come.
    site.index({ SE: { jobs: 2, parts: [site.part('SE-b', ['1', '2'], 256)] } });
    site.asked.length = 0;
    site.down(true);
    expect(await refresh(site, words)).toBe(false);
    expect(site.asked).toEqual([tableFile('SE-b')]);
    // But for the first of theirs, whose packs are asked for with it, as many as are at once.
    site.asked.length = 0;
    expect(await refresh(site, words, ['SE'])).toBe(false);
    expect(site.asked).toHaveLength(101);
  });

  it('have the first of theirs come with its packs beside it, and no other', async () => {
    const site = hosting();
    const its = (shelf: string, jobs: number) => ({ jobs, parts: [site.part(shelf, [shelf])] });
    const shelves = { SE: its('SE', 50), several: its('several', 5), US: its('US', 90) };
    site.index(shelves);
    /** Lets go of each table as the test says. */
    const held = new Map<string, () => void>();
    const send = (async (address: string, init?: RequestInit) => {
      const answer = await site.send(address, init);
      const name = address.replace(SITE, '');
      if (name.endsWith('.gz')) {
        await new Promise<void>((resolve) => {
          held.set(name, resolve);
        });
      }
      return answer;
    }) as typeof fetch;
    const working = refreshFrom(send, { countries: ['SE'], words: THEIRS });
    const come = async (shelf: string) => {
      const name = tableFile(shelf);
      await vi.waitFor(() => {
        expect(held.has(name)).toBe(true);
      });
      await new Promise((settle) => setTimeout(settle, 20));
      const asked = [...site.asked];
      held.get(name)?.();
      return asked;
    };
    const theirs = [tableFile('SE'), packFile('SE', 0)];
    expect(await come('SE')).toEqual(theirs);
    const several = [...theirs, tableFile('several')];
    expect(await come('several')).toEqual(several);
    expect(await come('US')).toEqual([...several, packFile('several', 0), tableFile('US')]);
    expect(await working).toBe(true);
    expect(site.asked.at(-1)).toBe(packFile('US', 0));
  });

  /** A shelf with many jobs in its first part, and the newest of them in the two after it. */
  const bigShelf = (site: ReturnType<typeof hosting>, of = 'a') => {
    const parts = [
      { ...site.part(`SE-${of}`, ['1', '2', '3']), jobs: 50_000 },
      { ...site.part(`SE-${of}new`, ['4', '5']), jobs: 9_900 },
      { ...site.part(`SE-${of}day`, ['6']), jobs: 100 },
    ];
    const gone = site.gone(`SE-gone-${of}.json.gz`, [[0], [1]]);
    return { ...{ jobs: 60_000, parts, gone }, newest: { parts: parts.slice(1), without: 1 } };
  };

  it('show the newest of a big one before the rest of it has come', async () => {
    const site = hosting();
    const { newest, ...SE } = bigShelf(site);
    const US = { jobs: 80_000, parts: [site.part('US-a', ['7'])] };
    site.index({ SE, US });
    /** Lets go of each of these as the test says. */
    const held = new Map(
      [tableFile('SE-a'), packFile('SE-a', 0), packFile('SE-aday', 0)].map((name) => [
        name,
        Promise.withResolvers<undefined>(),
      ]),
    );
    const urgent: string[] = [];
    const send = (async (address: string, init?: RequestInit) => {
      const name = address.replace(SITE, '');
      if (init?.priority !== 'low') urgent.push(name);
      const answer = await site.send(address, init);
      await held.get(name)?.promise;
      return answer;
    }) as typeof fetch;
    const working = refreshFrom(send, { countries: ['SE'], words: THEIRS });
    const theirs = [tableFile('SE-anew'), tableFile('SE-aday'), SE.gone];
    const packs = [packFile('SE-anew', 0), packFile('SE-aday', 0)];
    await vi.waitFor(async () => {
      expect(await names()).toEqual(expect.arrayContaining([...theirs, packFile('SE-anew', 0)]));
    });
    // They wait for the words that say how well each fits, so they come in the order they stay in.
    expect(await shelvesHere(db)).toMatchObject({ shelves: {}, coming: ['SE', 'US'] });
    held.get(packFile('SE-aday', 0))?.resolve(undefined);
    await vi.waitFor(async () => {
      expect((await shelvesHere(db))?.shelves).toEqual({ SE: { ...SE, ...newest } });
    });
    expect(await shelvesHere(db)).toMatchObject({ at: 0, coming: ['SE', 'US'], isOfOne: true });
    // The rest of it is asked for beside them, after them and giving way to them.
    expect(site.asked.toSorted()).toEqual(
      [...theirs, tableFile('SE-a'), ...packs, packFile('SE-a', 0)].sort(),
    );
    expect(site.asked.indexOf(tableFile('SE-a'))).toBe(theirs.length);
    expect(site.asked.at(-1)).toBe(packFile('SE-a', 0));
    expect(urgent).toEqual(['index.json', ...theirs, ...packs]);

    // Its jobs are there to look among once they've come, as any shelf's are.
    held.get(tableFile('SE-a'))?.resolve(undefined);
    await vi.waitFor(async () => {
      expect((await shelvesHere(db))?.shelves).toEqual({ SE });
    });
    expect((await shelvesHere(db))?.coming).toEqual(['US']);
    held.get(packFile('SE-a', 0))?.resolve(undefined);
    expect(await working).toBe(true);
    expect(await shelvesHere(db)).toMatchObject({ at: 1, coming: [], isOfOne: true });
    expect((await shelvesHere(db))?.shelves).toEqual({ SE, US });
    // No other gives way, as nothing comes beside it.
    expect(urgent).toEqual(expect.arrayContaining([tableFile('US-a'), packFile('US-a', 0)]));
  });

  it('are shown whole where the rest of one is small, or it’s not the first of theirs', async () => {
    const site = hosting();
    const { newest: _, ...SE } = bigShelf(site);
    const [others, ...newer] = SE.parts;
    const { newest: _newest, ...FR } = bigShelf(site, 'b');
    const small = {
      ...SE,
      parts: [{ ...(others ?? site.part('none', [])), jobs: 49_999 }, ...newer],
    };
    // Nor where it takes the others to have enough for a page.
    const few = { ...SE, parts: SE.parts.slice(0, 1) };
    const put = vi.spyOn(db.shelves, 'put');
    const each: Record<string, Shelf>[] = [
      { SE: small },
      { SE: few },
      { several: SE, FR },
      { DE: SE },
    ];
    const send = (async (address: string, init?: RequestInit) => {
      const answer = await site.send(address, init);
      // The big ones come after the rest, as they would.
      if (/SE-[ab]\.json/.test(address)) await new Promise((settle) => setTimeout(settle, 60));
      return answer;
    }) as typeof fetch;
    for (const shelves of each) {
      await db.shelves.clear();
      site.index(shelves);
      const came = await refreshFrom(send, { countries: ['SE', 'FR'], words: THEIRS });
      expect(came).toBe(true);
      expect((await shelvesHere(db))?.shelves).toEqual(shelves);
    }
    const said = put.mock.calls.flatMap(([row]) => ('shelves' in row ? [row] : []));
    const inPart = said.flatMap(({ shelves }) =>
      Object.entries(shelves).flatMap(([name, its]) => (its.without === undefined ? [] : [name])),
    );
    // Only the first of theirs, in the last but one.
    expect([...new Set(inPart)]).toEqual(['several']);
  });

  it('ask for every file as soon as another where no part of one is shown first', async () => {
    const site = hosting();
    const { newest: _, ...SE } = bigShelf(site);
    site.index({ SE: { ...SE, parts: SE.parts.slice(0, 1) } });
    expect(await refresh(site, THEIRS, ['SE'])).toBe(true);
    expect(site.options.map((init) => init?.priority)).toEqual(site.options.map(() => 'auto'));
  });

  it('stay as they were until all of a big one’s files have come, not only its newest', async () => {
    const site = hosting();
    const SE = { jobs: 1, parts: [site.part('SE-old', ['1'])] };
    site.index({ SE });
    await refresh(site, THEIRS, ['SE']);
    const { newest: _, ...next } = bigShelf(site);
    site.files.delete(tableFile('SE-a'));
    site.index({ SE: next });
    expect(await refresh(site, THEIRS, ['SE'])).toBe(false);
    expect(await shelvesHere(db)).toMatchObject({ at: 1, coming: [] });
    expect((await shelvesHere(db))?.shelves).toEqual({ SE });
  });

  it('are said once with the newest of one, however long the rest of it takes', async () => {
    const site = hosting();
    const { newest, ...SE } = bigShelf(site);
    // Many packs come after the newest, and its table can't be had.
    const big = { ...site.part('SE-a', ['1', '2', '3'], 64), jobs: 50_000 };
    site.files.delete(tableFile('SE-a'));
    const hosted: Shelf = { ...SE, parts: [big, ...SE.parts.slice(1)] };
    const US: Shelf = { jobs: 1, parts: [site.part('US', ['7'])] };
    const lost: Shelf = { jobs: 1, parts: [{ ...site.part('GB', ['8']), name: 'GB-lost' }] };
    site.index({ SE: hosted, US, GB: lost });
    let now = Date.now();
    // Longer each time it's asked than they go without being told.
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => (now += 4000));
    onTestFinished(() => {
      clock.mockRestore();
    });
    const words = new Set(Array.from({ length: 200 }, (_, at) => String(at)));
    const send = (async (address: string, init?: RequestInit) => {
      const isOfRest = address.includes('words/SE-a/');
      const answer = await site.send(address, init);
      // The rest of its packs come once the newest are said.
      while (isOfRest && (await shelvesHere(db))?.shelves['SE'] === undefined) {
        await new Promise((settle) => setTimeout(settle, 1));
      }
      return answer;
    }) as typeof fetch;
    const put = vi.spyOn(db.shelves, 'put');
    expect(await refreshFrom(send, { countries: ['SE'], words })).toBe(false);
    expect(site.asked.length).toBeGreaterThan(50);
    const said = put.mock.calls.flatMap(([row]) => ('shelves' in row ? [row.shelves] : []));
    const part = { ...hosted, ...newest };
    expect(said.at(-1)).toEqual({ SE: part, US });
    // Once as they come, and once as what could be had of the rest has.
    const alone = said.filter((shelves) => !('US' in shelves) && 'SE' in shelves);
    expect(alone.length).toBeGreaterThan(0);
    expect(alone.length).toBeLessThanOrEqual(2);
    for (const shelves of alone) expect(shelves).toEqual({ SE: part });
  });

  it('go on from the newest of one where the rest was cut off, as it’s hosted by then', async () => {
    const site = hosting();
    const { newest, ...SE } = bigShelf(site);
    site.index({ SE });
    const big = site.files.get(tableFile('SE-a')) ?? new Uint8Array();
    site.files.delete(tableFile('SE-a'));
    expect(await refresh(site, THEIRS, ['SE'])).toBe(false);
    const part = { ...SE, ...newest };
    expect(await shelvesHere(db)).toMatchObject({ at: 0, shelves: { SE: part }, coming: ['SE'] });

    // They're not asked for again, and where nothing's come since nothing more is said.
    const said = vi.spyOn(db.shelves, 'put');
    site.asked.length = 0;
    expect(await refresh(site, THEIRS, ['SE'])).toBe(false);
    expect(site.asked).toEqual([tableFile('SE-a')]);
    expect(said).not.toHaveBeenCalled();

    // The next index's newest are shown in their place, while there's still no rest of them.
    const { newest: newer, ...next } = bigShelf(site, 'b');
    site.files.delete(tableFile('SE-b'));
    site.files.delete(packFile('SE-b', 0));
    site.index({ SE: next });
    expect(await refresh(site, THEIRS, ['SE'])).toBe(false);
    expect((await shelvesHere(db))?.shelves).toEqual({ SE: { ...next, ...newer } });
    expect((await names()).filter((name) => name.startsWith('SE-a'))).toEqual([]);

    // It's whole as soon as its tables are here, whatever of its words is still to come.
    site.files.set(tableFile('SE-b'), big);
    expect(await refresh(site, THEIRS, ['SE'])).toBe(false);
    expect(await shelvesHere(db)).toMatchObject({ shelves: { SE: next }, coming: [] });
    expect((await shelvesHere(db))?.shelves['SE']).not.toHaveProperty('without');
  });

  it('have every job here before the packs of the ones outside their countries', async () => {
    const said = countSaid();
    const site = hosting();
    const its = (shelf: string, jobs: number) => ({ jobs, parts: [site.part(shelf, [shelf])] });
    const shelves = { SE: its('SE', 5), several: its('several', 50), US: its('US', 90) };
    site.index({ ...shelves, GB: its('GB', 70) });
    /** What's here as each file is asked for. */
    const seen = new Map<string, string[]>();
    const send: typeof fetch = async (...asked) => {
      const there = Object.keys((await shelvesHere(db))?.shelves ?? {});
      const answer = site.send(...asked);
      seen.set(site.asked.at(-1) ?? '', there);
      return answer;
    };
    expect(await refreshFrom(send, { countries: ['SE'], words: THEIRS })).toBe(true);
    const [tables, packs] = [tableFile, (name: string) => packFile(name, 0)];
    expect(site.asked).toEqual([
      ...[tables('several'), packs('several'), tables('SE'), packs('SE')],
      ...[tables('US'), tables('GB'), packs('US'), packs('GB')],
    ]);
    expect(seen.get(packs('several'))).toEqual([]);
    expect(seen.get(packs('SE'))).toEqual(['several', 'SE']);
    expect(seen.get(packs('US'))).toEqual(['several', 'SE', 'US', 'GB']);
    // That they're coming, then each lot of jobs, and each lot's fits: the first's at once.
    expect(said()).toBe(6);
  });

  it('are there to look among where how well they fit can’t be had, and say it’s not all here', async () => {
    const site = hosting();
    const SE = { jobs: 1, parts: [site.part('SE-a', ['1'])] };
    const US = { jobs: 1, parts: [site.part('US-a', ['7'])] };
    site.index({ SE, US });
    const pack = packFile('US-a', 0);
    const lost = site.files.get(pack) ?? new Uint8Array();
    site.files.delete(pack);
    const why: string[] = [];
    setLogSink((_level, _message, details) => why.push(JSON.stringify(details)));
    expect(await refresh(site, THEIRS, ['SE'])).toBe(false);
    expect(why).toHaveLength(1);
    expect(why[0]).toMatch(/^\["US",.*US-a\/0\.bin answered 404/);
    expect(await shelvesHere(db)).toMatchObject({ at: 0, shelves: { SE, US }, coming: [] });
    expect([...(await packsHere(db, [...SE.parts, ...US.parts], THEIRS)).keys()]).toEqual(['SE-a']);
    // It's all that's asked for the next time.
    site.files.set(pack, lost);
    site.asked.length = 0;
    expect(await refresh(site, THEIRS, ['SE'])).toBe(true);
    expect(site.asked).toEqual([pack]);
    expect((await shelvesHere(db))?.at).toBe(1);
  });

  it('are said as they come where that takes long, not after each', async () => {
    const site = hosting();
    const its = (shelf: string, jobs: number) => ({ jobs, parts: [site.part(shelf, [shelf])] });
    const names = ['US', 'GB', 'DE', 'FR', 'IN', 'CA'];
    site.index(Object.fromEntries(names.map((name, at) => [name, its(name, 90 - at)])));
    const start = Date.now();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(start);
    onTestFinished(() => {
      clock.mockRestore();
    });
    /** How many were here each time it was said, and how many were to come. */
    const said: [here: number, coming: number][] = [];
    const put = vi.spyOn(db.shelves, 'put');
    let came = 0;
    const send: typeof fetch = async (...asked) => {
      const answer = await site.send(...asked);
      came += 1;
      // Two seconds each.
      clock.mockReturnValue(start + came * 2000);
      return answer;
    };
    await refreshFrom(send, { countries: [], words: NONE });
    for (const [row] of put.mock.calls) {
      if ('shelves' in row) said.push([Object.keys(row.shelves).length, row.coming.length]);
    }
    expect(said[0]).toEqual([0, 6]);
    expect(said.at(-1)).toEqual([6, 0]);
    expect(said.length).toBeGreaterThan(2);
    expect(said.length).toBeLessThan(6);
    for (const [here, coming] of said) expect(here + coming).toBe(6);
  });

  it('stop where they’re turned off part of the way, and say nothing more', async () => {
    const site = hosting();
    const its = (shelf: string, jobs: number) => ({ jobs, parts: [site.part(shelf, [shelf])] });
    site.index({ several: its('several', 9), US: its('US', 8), GB: its('GB', 7) });
    const hosted = await hostedIndex(site.send);
    const all = [
      ...[tableFile('several'), packFile('several', 0), tableFile('US'), tableFile('GB')],
      ...[packFile('US', 0), packFile('GB', 0)],
    ];
    for (const [until, there] of [
      [0, []],
      [1, []],
      [2, ['several']],
      [3, ['several']],
      [4, ['several', 'US', 'GB']],
      [5, ['several', 'US', 'GB']],
    ] as const) {
      await db.shelves.clear();
      site.asked.length = 0;
      // Turned off once that many files have been asked for.
      let looks = 0;
      const wanted = {
        ...{ countries: [], words: THEIRS },
        isOn: () => Promise.resolve((looks += 1) <= until),
      };
      expect(await refreshShelves(db, hosted, wanted, site.send)).toBe(false);
      expect(site.asked).toEqual(all.slice(0, until));
      expect(Object.keys((await shelvesHere(db))?.shelves ?? {})).toEqual(there);
      expect((await shelvesHere(db))?.at).toBe(0);
    }
    expect(logged).toEqual([]);
  });

  it('fail whole where there’s no index to be had', async () => {
    const down = (() => Promise.resolve(new Response(null, { status: 503 }))) as typeof fetch;
    await expect(hostedIndex(down)).rejects.toThrow('2/index.json answered 503');
  });
});
