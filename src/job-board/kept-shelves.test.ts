import 'fake-indexeddb/auto';
import { gzipSync } from 'node:zlib';
import { Dexie } from 'dexie';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type LogLevel, setLogSink } from '../lib/logger';
import { AppDb } from '../storage/db';
import type { BoardJob } from './job';
import {
  hostedIndex,
  KeptShelves,
  packsHere,
  refreshShelves,
  shelvesHere,
  type Wanted,
} from './kept-shelves';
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
const isOn = () => Promise.resolve(true);
const refreshFrom = async (send: typeof fetch, wanted: Omit<Wanted, 'isOn'>) =>
  refreshShelves(db, await hostedIndex(send), { ...wanted, isOn }, send);
const refresh = (site: ReturnType<typeof hosting>, words = NONE, countries: string[] = []) =>
  refreshFrom(site.send, { countries, words });

describe('the job board’s shelves, kept in the browser', () => {
  it('are nothing before they’re first fetched', async () => {
    expect(await shelvesHere(db)).toBeUndefined();
  });

  it('are every shelf’s tables and lists of jobs gone, as they came', async () => {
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
    });
    const files = ['SE-a.json.gz', 'SE-b.json.gz', 'SE-gone-a.json.gz', 'others-a.json.gz'];
    expect(await names()).toEqual([...files, 'index.json'].sort());
    for (const name of files) {
      expect(await db.shelves.get(name)).toEqual({ name, bytes: site.files.get(name) });
    }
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
      [['others'], [0, 0, 1, 2, 2]],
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
    // One that's coming, one that's here, and nothing more of the one that couldn't be had.
    const GB = { jobs: 1, parts: [{ name: 'GB-a', day: '2027-03-01', jobs: 1, packs: 1 }] };
    const US = { jobs: 9, parts: [site.part('US-a', ['7'])] };
    site.index({ SE, GB, US });
    await refresh(site);
    expect(said()).toBe(5);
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
    const cutOff: typeof fetch = (...asked) => {
      site.down(site.asked.length > 20);
      return site.send(...asked);
    };
    expect(await refreshFrom(cutOff, { countries: [], words })).toBe(false);
    expect(await shelvesHere(db)).toMatchObject({ at: 0, shelves: {}, coming: ['SE'] });
    const came = (await names()).filter((name) => name !== 'index.json');
    expect(came.length).toBeGreaterThan(15);
    // Nor are they let go of by another that's cut off.
    expect(await refresh(site, words)).toBe(false);
    expect(await names()).toEqual(expect.arrayContaining(came));
    site.down(false);
    site.asked.length = 0;
    expect(await refresh(site, words)).toBe(true);
    expect(site.asked.length).toBeGreaterThan(10);
    expect(site.asked.filter((name) => came.includes(name))).toEqual([]);
  });

  it('say a shelf that hasn’t come yet is coming, and refuse a list of jobs gone that isn’t one', async () => {
    const site = hosting();
    const gone = site.gone('SE-gone-a.json.gz', [[0]]);
    site.files.set(gone, new Uint8Array(gzipSync('[["0"]]')));
    site.index({ SE: { jobs: 1, parts: [site.part('SE-a', ['1'])], gone } });
    expect(await refresh(site)).toBe(false);
    expect(await shelvesHere(db)).toMatchObject({ at: 0, shelves: {}, coming: ['SE'] });
  });

  it('are asked for a few at a time', async () => {
    const site = hosting();
    site.index({ SE: { jobs: 2, parts: [site.part('SE-a', ['1', '2'], 40)] } });
    const words = new Set(Array.from({ length: 200 }, (_, at) => String(at)));
    await refresh(site, words);
    expect(site.asked.length).toBeGreaterThan(35);
    expect(site.most()).toBe(6);
    // One that's down isn't asked for all of them.
    site.index({ SE: { jobs: 2, parts: [site.part('SE-b', ['1', '2'], 40)] } });
    site.asked.length = 0;
    site.down(true);
    expect(await refresh(site, words)).toBe(false);
    expect(site.asked.length).toBeLessThanOrEqual(6);
  });

  it('fail whole where there’s no index to be had', async () => {
    const down = (() => Promise.resolve(new Response(null, { status: 503 }))) as typeof fetch;
    await expect(hostedIndex(down)).rejects.toThrow('2/index.json answered 503');
  });
});
