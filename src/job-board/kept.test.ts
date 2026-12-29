import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppDb } from '../storage/db';
import { jobsByPlace, keepJobsByPlace, type KeptBoard } from './kept';
import { type KeptAsLeft, LIST_AS_LEFT } from './list-as-left';
import type { ShelfIndex } from './shelf-index';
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

const indexAt = (at: number, jobs = 1): ShelfIndex => ({
  ...{ at, jobs, shelves: { SE: { jobs, parts: [] } }, places: { SE: jobs } },
});
const names = async () => (await db.board.toCollection().primaryKeys()).sort();

describe('how many jobs each place has', () => {
  it('is as the index last said', async () => {
    expect(await jobsByPlace(db)).toBeUndefined();
    await keepJobsByPlace(db, indexAt(1, 2));
    expect(await jobsByPlace(db)).toEqual({
      ...{ name: 'jobs by place', at: 1, jobs: 2, places: { SE: 2 } },
    });
    await keepJobsByPlace(db, indexAt(3, 5));
    expect((await jobsByPlace(db))?.places).toEqual({ SE: 5 });
  });

  it('isn’t written again while it’s the same, as whoever shows it would read it again', async () => {
    await keepJobsByPlace(db, indexAt(1));
    const written = vi.spyOn(db.board, 'put');
    await keepJobsByPlace(db, indexAt(1));
    expect(written).not.toHaveBeenCalled();
  });

  it('is with how the reading of Startup Jobs stands and the list as it was left, an earlier version’s rows gone', async () => {
    await keepJobsByPlace(db, indexAt(1));
    const reading = { name: STARTUP_JOBS, read: { SE: { wholeAt: 7 } }, refused: false } as const;
    const index = { name: 'index.json', index: { places: {} } } as unknown as KeptBoard;
    const file = { name: 'SE-1.json.gz', bytes: new Uint8Array(1) } as unknown as KeptBoard;
    const left = { name: LIST_AS_LEFT } as KeptAsLeft;
    const changed = { name: STARTUP_JOBS_CHANGED, changedAt: 9 } as const;
    await db.board.bulkPut([reading, changed, left, index, file]);
    await keepJobsByPlace(db, indexAt(1));
    expect(await names()).toEqual([
      ...['jobs by place', LIST_AS_LEFT, STARTUP_JOBS, STARTUP_JOBS_CHANGED],
    ]);
    expect(await db.board.get(STARTUP_JOBS)).toEqual(reading);
  });
});
