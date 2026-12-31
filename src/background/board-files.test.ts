import 'fake-indexeddb/auto';
import { gzipSync } from 'node:zlib';
import { Dexie } from 'dexie';
import { afterEach, beforeEach, describe, expect, it, onTestFinished } from 'vitest';
import type { BoardComing } from '../job-board/coming';
import type { BoardJob } from '../job-board/job';
import { jobsByPlace } from '../job-board/kept';
import { shelvesHere } from '../job-board/kept-shelves';
import { type KeptAsLeft, LIST_AS_LEFT } from '../job-board/list-as-left';
import { packFile, tableFile } from '../job-board/shelf-index';
import { tableOf } from '../job-board/table';
import { packOf, wordPacksOf } from '../job-board/word-index';
import { type LogLevel, setLogSink } from '../lib/logger';
import { pageOf } from '../lib/pages';
import { AppDb } from '../storage/db';
import { boardCounts, boardFiles } from './board-files';

/* What a refresh of the job board brings, from a stand-in for where it's hosted. */

const PACKS = 4;
const SHELVES = ['DE', 'FR', 'SE', 'US', 'others', 'several'];

let db: AppDb;
let logged: [LogLevel, string][];
beforeEach(() => {
  db = new AppDb(crypto.randomUUID());
  logged = [];
  onTestFinished(setLogSink((level, message) => logged.push([level, message])));
});
afterEach(async () => {
  db.close();
  await Dexie.delete(db.name);
});

const job: BoardJob = {
  ...{ job: '1', title: 'Purser', places: [], countries: [], regions: [], remote: false },
  asks: {
    ...{ title: ['purser'], languages: [] },
    terms: ['kelp', 'tide', 'quay', 'sonar', 'galley', 'winch', 'rope', 'buoy'].map((key) => ({
      ...{ key, shown: key, weight: 2, asked: true },
    })),
  },
};
const held = [
  {
    employer: { board: 'ashby' as const, name: 'northwind', company: 'Northwind Freight' },
    jobs: [job],
  },
];

/** The board refreshed for the places chosen, by someone who can work in `theirs`, with these words. */
async function refreshed(
  chosen: readonly string[],
  {
    theirs = [],
    words = [],
    without = [],
    isDown = false,
    offAfter = Infinity,
  }: {
    theirs?: readonly string[];
    words?: readonly string[];
    without?: readonly string[];
    isDown?: boolean;
    /** How many files are asked for before they turn the board off. */
    offAfter?: number;
  } = {},
) {
  const table = gzipSync(JSON.stringify(tableOf(held)));
  const packs = wordPacksOf(held, PACKS);
  const asked: string[] = [];
  const answer = (path: string) => {
    if (isDown) return new Response(null, { status: 503 });
    if (path === '2/index.json') {
      const shelves = SHELVES.map((name) => [
        name,
        { jobs: 1, parts: [{ name: `${name}-7`, day: '2027-03-01', jobs: 1, packs: PACKS }] },
      ]);
      const its = { shelves: Object.fromEntries(shelves) as unknown, places: { SE: 1 } };
      return Response.json({ at: 7, jobs: 5, ...its });
    }
    asked.push(path);
    const shelf = /(\w+)-7/.exec(path)?.[1] ?? '';
    if (without.includes(shelf)) return new Response(null, { status: 404 });
    const pack = packs.find((_, at) => path === `2/${packFile(`${shelf}-7`, at)}`);
    return new Response(new Uint8Array(pack ?? table));
  };
  const told: BoardComing[] = [];
  const all = await boardFiles({
    ...{ db, theirs: () => Promise.resolve(theirs) },
    places: () => Promise.resolve(asked.length < offAfter ? chosen : []),
    words: () => Promise.resolve(new Set(words)),
    tell: (coming) => told.push(coming),
    send: ((input: string) =>
      Promise.resolve(answer(new URL(input).pathname.slice(1)))) as typeof fetch,
  })();
  /** The shelves, in the order their tables were asked for. */
  const order = asked.flatMap((path) => {
    const name = SHELVES.find((shelf) => path === `2/${tableFile(`${shelf}-7`)}`);
    return name === undefined ? [] : [name];
  });
  return { all, asked, order, told };
}

describe('the job board’s files', () => {
  it('are every shelf’s, the ones for the countries chosen first, and what each country has', async () => {
    const { all, order, told } = await refreshed(['US', 'unsaid']);
    expect(all).toBe(true);
    // Told as they come, with how many jobs there are.
    expect(told[0]).toMatchObject({ jobs: 5, share: 0, fit: 0 });
    expect(told[0]?.shelves.map(({ shelf }) => shelf)).toEqual(SHELVES);
    expect(told.at(-1)?.share).toBeGreaterThan(0.8);
    expect(order).toEqual(['US', 'several', 'DE', 'FR', 'SE', 'others']);
    expect((await shelvesHere(db))?.coming).toEqual([]);
    expect(await jobsByPlace(db)).toMatchObject({ jobs: 5, places: { SE: 1 } });
  });

  it('start with where they can work for every country, less the ones left out', async () => {
    const everywhere = await refreshed(['everywhere', 'but:DE'], { theirs: ['EU'] });
    const first = new Set(['FR', 'SE', 'others', 'several']);
    expect(new Set(everywhere.order.slice(0, 4))).toEqual(first);
    expect(new Set(everywhere.order)).toEqual(new Set(SHELVES));
    await db.shelves.clear();
    expect((await refreshed(['everywhere'], { theirs: ['US'] })).order.slice(0, 2)).toEqual([
      ...['US', 'several'],
    ]);
  });

  it('have the packs of the words in their profile, and no other', async () => {
    const { asked } = await refreshed(['SE'], { words: ['kelp'] });
    const packs = asked.filter((path) => path.includes('SE-7') && !path.endsWith('.gz'));
    expect(packs).toEqual([`2/${packFile('SE-7', packOf('kelp', PACKS))}`]);
  });

  it('are let go of where no country is chosen, but for what each country has', async () => {
    await refreshed(['SE']);
    const { all, asked } = await refreshed([]);
    expect([all, asked]).toEqual([true, []]);
    expect(await db.shelves.count()).toBe(0);
    expect(await db.board.toCollection().primaryKeys()).toEqual(['jobs by place']);
  });

  it('go with the list left with their jobs, but not one of the feed’s own', async () => {
    const left = (places: readonly string[]): KeptAsLeft => ({
      ...{ name: LIST_AS_LEFT, of: '', order: 'newest' },
      known: {
        ...{ places, theirs: [], here: 1, newest: 1 },
        ...{ at: { files: 7, startupJobs: 0 }, look: { feed: 1, files: 7, startupJobs: 0 } },
      },
      all: {
        ...{ count: 1, everywhere: 1, hasKept: false, boards: 1 },
        ...{ sources: [], currencies: [], languages: [] },
      },
      page: { at: pageOf(1, 1, 25), rows: [], found: 1, rowCount: 1, elsewhere: 0 },
    });
    const kept = async () => (await db.board.get(LIST_AS_LEFT)) !== undefined;
    await db.board.put(left([]));
    await refreshed([]);
    expect(await kept()).toBe(true);
    await db.board.put(left(['SE']));
    await refreshed(['SE']);
    expect(await kept()).toBe(true);
    await refreshed([]);
    expect(await kept()).toBe(false);
  });

  it('are asked for no more once the board is turned off, and go the next time', async () => {
    const { all, order } = await refreshed(['US'], { offAfter: 2 });
    expect([all, order]).toEqual([false, ['US', 'several']]);
    expect((await shelvesHere(db))?.coming).toEqual(['DE', 'FR', 'SE', 'others']);
    expect(logged).toEqual([]);
    expect((await refreshed([])).asked).toEqual([]);
    expect(await db.shelves.count()).toBe(0);
  });

  it('stay where the host can’t be reached', async () => {
    await refreshed(['SE']);
    const names = await db.shelves.toCollection().primaryKeys();
    await expect(refreshed(['SE'], { isDown: true })).rejects.toThrow('503');
    expect(await db.shelves.toCollection().primaryKeys()).toEqual(names);
  });

  it('can be left for later, with how many jobs each country has', async () => {
    const index = { at: 7, jobs: 5, shelves: {}, places: { SE: 1 } };
    await boardCounts(db, () => Promise.resolve(Response.json(index)));
    expect(await jobsByPlace(db)).toMatchObject({ jobs: 5, places: { SE: 1 } });
    expect(await db.shelves.count()).toBe(0);
  });

  it('say where a shelf’s couldn’t be had, with the rest here', async () => {
    const { all } = await refreshed(['SE'], { without: ['FR'] });
    expect(all).toBe(false);
    expect((await shelvesHere(db))?.coming).toEqual(['FR']);
    expect(logged).toEqual([['warn', 'Job board: a shelf’s files couldn’t be had']]);
  });
});
