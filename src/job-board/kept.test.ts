import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppDb } from '../storage/db';
import { boardIndex, type KeptBoard, refreshIndex } from './kept';
import type { BoardIndex } from './places';
import { STARTUP_JOBS, STARTUP_JOBS_CHANGED } from './startup-jobs';

/* What the board has in each place, kept in the browser from a stand-in for where it's hosted. */

let db: AppDb;
beforeEach(() => {
  db = new AppDb(crypto.randomUUID());
});
afterEach(async () => {
  db.close();
  await Dexie.delete(db.name);
});

const indexAt = (at: number, jobs = 1): BoardIndex => ({
  ...{ at, jobs, places: { SE: { jobs, file: `SE-${String(at)}.json.gz` } } },
});
const hosting = (index: unknown) =>
  vi.fn<typeof fetch>(() => Promise.resolve(Response.json(index)));
const names = async () => (await db.board.toCollection().primaryKeys()).sort();

describe('what the board has in each place', () => {
  it('is as the index last said, asked for with nothing that says by whom', async () => {
    expect(await boardIndex(db)).toBeUndefined();
    const send = hosting(indexAt(1, 2));
    await refreshIndex(db, send);
    expect(send.mock.calls).toEqual([
      [
        'https://jobs.fillfree.app/1/index.json',
        { credentials: 'omit', cache: 'no-cache', signal: expect.any(AbortSignal) as unknown },
      ],
    ]);
    expect(await boardIndex(db)).toEqual(indexAt(1, 2));
    await refreshIndex(db, hosting(indexAt(3, 5)));
    expect(await boardIndex(db)).toEqual(indexAt(3, 5));
  });

  it('isn’t written again while it’s the same, as whoever shows it would read it again', async () => {
    await refreshIndex(db, hosting(indexAt(1)));
    const written = vi.spyOn(db.board, 'put');
    await refreshIndex(db, hosting(indexAt(1)));
    expect(written).not.toHaveBeenCalled();
  });

  it('is alone but for how the reading of Startup Jobs stands, with an earlier version’s files gone', async () => {
    await refreshIndex(db, hosting(indexAt(1)));
    const reading = { name: STARTUP_JOBS, read: { SE: { wholeAt: 7 } }, refused: false } as const;
    const file = { name: 'SE-1.json.gz', bytes: new Uint8Array(1) } as unknown as KeptBoard;
    await db.board.bulkPut([reading, { name: STARTUP_JOBS_CHANGED, changedAt: 9 }, file]);
    await refreshIndex(db, hosting(indexAt(1)));
    expect(await names()).toEqual(['index.json', STARTUP_JOBS, STARTUP_JOBS_CHANGED]);
    expect(await db.board.get(STARTUP_JOBS)).toEqual(reading);
  });

  it('stays as it was where it can’t be had, or isn’t what it should be', async () => {
    await refreshIndex(db, hosting(indexAt(1)));
    const down = () => Promise.resolve(new Response(null, { status: 503 }));
    await expect(refreshIndex(db, down)).rejects.toThrow('index.json answered 503');
    await expect(refreshIndex(db, hosting({ at: 'now' }))).rejects.toThrow();
    expect(await boardIndex(db)).toEqual(indexAt(1));
  });
});
