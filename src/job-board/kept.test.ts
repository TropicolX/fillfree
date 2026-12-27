import 'fake-indexeddb/auto';
import { gzipSync } from 'node:zlib';
import { Dexie } from 'dexie';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type LogLevel, setLogSink } from '../lib/logger';
import { AppDb } from '../storage/db';
import { changesSince } from './changes';
import { jobsIn, packed } from './file';
import type { BoardJob, EmployerJobs } from './job';
import { boardFile, boardIndex, refreshBoard } from './kept';
import type { BoardIndex } from './places';
import { STARTUP_JOBS, STARTUP_JOBS_CHANGED } from './startup-jobs';

/* The job board's files kept in the browser, from a stand-in for where they're hosted. */

const SITE = 'https://jobs.fillfree.app/1/';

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

const held = (...ids: string[]): EmployerJobs[] => [
  {
    employer: { board: 'ashby', name: 'northwind', company: 'Northwind Freight' },
    jobs: ids.map((job): BoardJob => ({
      job,
      title: 'Software Engineer',
      places: [],
      countries: [],
      regions: [],
      remote: false,
    })),
  },
];

/** What's hosted, by name, with each thing it was asked for. */
function hosting() {
  const files = new Map<string, Uint8Array<ArrayBuffer>>();
  const asked: string[] = [];
  const options: (RequestInit | undefined)[] = [];
  let places: BoardIndex['places'] = {};
  let at = 0;
  return {
    asked,
    options,
    files,
    /** Puts files up, and an index that names them. */
    put(next: BoardIndex['places'], holding: Record<string, unknown> = {}) {
      places = next;
      at += 1;
      for (const [name, data] of Object.entries(holding)) {
        files.set(name, new Uint8Array(gzipSync(JSON.stringify(data))));
      }
    },
    send: ((input: string, init?: RequestInit) => {
      const name = input.replace(SITE, '');
      asked.push(name);
      options.push(init);
      const file = files.get(name);
      if (name === 'index.json') return Promise.resolve(Response.json({ at, jobs: 9, places }));
      return Promise.resolve(
        file === undefined ? new Response(null, { status: 404 }) : new Response(file),
      );
    }) as typeof fetch,
  };
}

const jobsOf = async (place: string) => {
  const here = await boardFile(db, place);
  return here === undefined ? undefined : jobsIn(here.file).map(({ job }) => job);
};
const names = async () => (await db.board.toCollection().primaryKeys()).sort();

describe('the board’s files in the browser', () => {
  it('are the index and the files of the places chosen, asked for with nothing that says by whom', async () => {
    const site = hosting();
    site.put(
      { SE: { jobs: 2, file: 'SE-1' }, GB: { jobs: 1, file: 'GB-1' } },
      { 'SE-1': packed(held('1', '2')), 'GB-1': packed(held('3')) },
    );
    expect(await jobsOf('SE')).toBeUndefined();

    await refreshBoard(db, ['SE'], site.send);
    expect(site.asked).toEqual(['index.json', 'SE-1']);
    expect(site.options).toEqual([
      { credentials: 'omit', cache: 'no-cache', signal: expect.any(AbortSignal) as unknown },
      { credentials: 'omit', cache: 'no-store', signal: expect.any(AbortSignal) as unknown },
    ]);
    expect(await jobsOf('SE')).toEqual(['1', '2']);
    // The index says what every place has, whether or not its files are here.
    expect((await boardIndex(db))?.places['GB']?.jobs).toBe(1);
    expect(await jobsOf('GB')).toBeUndefined();
    expect(await jobsOf('NO')).toEqual([]);
  });

  it('are asked for again only where they’ve changed', async () => {
    const site = hosting();
    const was = packed(held('1', '2'));
    site.put({ SE: { jobs: 2, file: 'SE-1' } }, { 'SE-1': was });
    await refreshBoard(db, ['SE'], site.send);
    const written = vi.spyOn(db.board, 'bulkPut');

    site.asked.length = 0;
    await refreshBoard(db, ['SE'], site.send);
    expect(site.asked).toEqual(['index.json']);
    expect(written).not.toHaveBeenCalled();

    site.put(
      { SE: { jobs: 2, file: 'SE-1', changes: 'SE-changes-1' } },
      { 'SE-changes-1': changesSince(was, held('2', '3')) },
    );
    site.asked.length = 0;
    await refreshBoard(db, ['SE'], site.send);
    expect(site.asked).toEqual(['index.json', 'SE-changes-1']);
    expect(await jobsOf('SE')).toEqual(['2', '3']);

    // Written anew, with nothing changed since: the last ones are let go.
    site.put({ SE: { jobs: 1, file: 'SE-2' } }, { 'SE-2': packed(held('3')) });
    await refreshBoard(db, ['SE'], site.send);
    expect(await jobsOf('SE')).toEqual(['3']);
    expect(await names()).toEqual(['SE-2', 'index.json']);
  });

  it('leave how far the reading of Startup Jobs has got as it was', async () => {
    const site = hosting();
    const reading = { name: STARTUP_JOBS, read: { SE: { wholeAt: 7 } }, refused: false } as const;
    await db.board.bulkPut([reading, { name: STARTUP_JOBS_CHANGED, changedAt: 9 }]);
    site.put({ SE: { jobs: 1, file: 'SE-1' } }, { 'SE-1': packed(held('1')) });
    await refreshBoard(db, ['SE'], site.send);
    await refreshBoard(db, [], site.send);
    expect(await names()).toEqual(['index.json', STARTUP_JOBS, STARTUP_JOBS_CHANGED]);
    expect(await db.board.get(STARTUP_JOBS)).toEqual(reading);
  });

  it('are given back as they were read while they’re the same, and read again once they aren’t', async () => {
    const site = hosting();
    const first = packed(held('1'));
    site.put({ SE: { jobs: 1, file: 'SE-1' } }, { 'SE-1': first });
    await refreshBoard(db, ['SE'], site.send);
    const read = await boardFile(db, 'SE');
    expect(read?.file).toEqual(first);
    expect(await boardFile(db, 'SE', read)).toBe(read);
    // A place with no jobs has no files, which is the same too.
    const none = await boardFile(db, 'GB', read);
    expect(none?.file.jobs).toEqual([]);
    expect(await boardFile(db, 'GB', none)).toBe(none);

    site.put(
      { SE: { jobs: 2, file: 'SE-1', changes: 'SE-changes-2' } },
      { 'SE-changes-2': changesSince(first, held('1', '2')) },
    );
    await refreshBoard(db, ['SE'], site.send);
    const next = await boardFile(db, 'SE', read);
    expect(next && jobsIn(next.file).map(({ job }) => job)).toEqual(['1', '2']);
  });

  it('come and go with the place, as it’s chosen or has no jobs', async () => {
    const site = hosting();
    const all = { SE: { jobs: 1, file: 'SE-1' }, GB: { jobs: 1, file: 'GB-1' } };
    site.put(all, { 'SE-1': packed(held('1')), 'GB-1': packed(held('2')) });
    expect(await refreshBoard(db, ['SE'], site.send)).toBe(true);
    expect(await refreshBoard(db, ['SE', 'GB'], site.send)).toBe(true);
    expect(site.asked).toEqual(['index.json', 'SE-1', 'index.json', 'GB-1']);
    expect(await jobsOf('GB')).toEqual(['2']);
    await refreshBoard(db, ['GB'], site.send);
    expect(await names()).toEqual(['GB-1', 'index.json']);

    site.put({});
    await refreshBoard(db, ['GB'], site.send);
    expect(await names()).toEqual(['index.json']);
    expect(await jobsOf('GB')).toEqual([]);
  });

  it.each([
    ['isn’t there', undefined],
    ['isn’t what it should be', { jobs: 'none' }],
  ])('stay as they were where a new one %s, and it’s asked for again', async (_, broken) => {
    const site = hosting();
    site.put(
      { SE: { jobs: 1, file: 'SE-1' }, GB: { jobs: 1, file: 'GB-1' } },
      { 'SE-1': packed(held('1')), 'GB-1': packed(held('2')) },
    );
    await refreshBoard(db, ['SE', 'GB'], site.send);

    const next = { SE: { jobs: 5, file: 'SE-2' }, GB: { jobs: 2, file: 'GB-2' } };
    site.put(next, {
      ...(broken && { 'SE-2': broken }),
      'GB-2': packed(held('2', '3')),
    });
    expect(await refreshBoard(db, ['SE', 'GB'], site.send)).toBe(false);
    expect(await jobsOf('SE')).toEqual(['1']);
    expect((await boardIndex(db))?.places['SE']?.jobs).toBe(1);
    expect(await jobsOf('GB')).toEqual(['2', '3']);
    expect(logged).toEqual([['warn', 'Job board: a place’s files couldn’t be had', 'SE']]);

    site.put(next, { 'SE-2': packed(held('4')) });
    await refreshBoard(db, ['SE', 'GB'], site.send);
    expect(await jobsOf('SE')).toEqual(['4']);
  });

  it.each([
    ['isn’t there', undefined],
    ['isn’t what it should be', { gone: 'none' }],
  ])('aren’t kept, the first time, where one of the two %s', async (_, broken) => {
    const site = hosting();
    site.put(
      { SE: { jobs: 1, file: 'SE-1', changes: 'SE-changes-1' } },
      { 'SE-1': packed(held('1')), ...(broken && { 'SE-changes-1': broken }) },
    );
    expect(await refreshBoard(db, ['SE'], site.send)).toBe(false);
    // Still, however often it's asked for.
    expect(await refreshBoard(db, ['SE'], site.send)).toBe(false);
    expect(await jobsOf('SE')).toBeUndefined();
    expect(await names()).toEqual(['index.json']);
  });

  it('all stay where the index can’t be had', async () => {
    const site = hosting();
    site.put({ SE: { jobs: 1, file: 'SE-1' } }, { 'SE-1': packed(held('1')) });
    await refreshBoard(db, ['SE'], site.send);
    const down = (() => Promise.resolve(new Response(null, { status: 503 }))) as typeof fetch;
    await expect(refreshBoard(db, ['SE'], down)).rejects.toThrow('index.json answered 503');
    expect(await jobsOf('SE')).toEqual(['1']);
  });
});
