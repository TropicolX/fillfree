import { z } from 'zod';
import type { AppDb } from '../storage/db';
import { LIST_AS_LEFT } from './list-as-left';
import type { JobsByPlace } from './places';
import { ShelfIndex } from './shelf-index';
import {
  STARTUP_JOBS,
  STARTUP_JOBS_CHANGED,
  StartupJobsChanged,
  StartupJobsRead,
} from './startup-jobs';

/* How many jobs the board has in each place, kept in the browser for choosing among them. */

const BY_PLACE = 'jobs by place';

/**
 * A row of the `board` table: how many jobs each place had as the board was last written, or how far
 * the reading of Startup Jobs has got and when it last changed, which are nothing of the board's own.
 */
export const KeptBoard = z.union([
  ShelfIndex.omit({ shelves: true }).extend({ name: z.literal(BY_PLACE) }),
  StartupJobsRead,
  StartupJobsChanged,
]);
export type KeptBoard = z.infer<typeof KeptBoard>;

/** How many jobs each place has, as far as is known here: nothing before the first refresh. */
export async function jobsByPlace(db: AppDb): Promise<JobsByPlace | undefined> {
  const kept = await db.board.get(BY_PLACE);
  return kept !== undefined && 'places' in kept ? kept : undefined;
}

/** Keeps how many jobs each place has, from the index of what's hosted. */
export async function keepJobsByPlace(db: AppDb, { at, jobs, places }: ShelfIndex): Promise<void> {
  const before = await db.board.get(BY_PLACE);
  // An earlier version of fillfree kept another index here, or each place's jobs in files.
  const older = await db.board
    .where('name')
    .noneOf([BY_PLACE, STARTUP_JOBS, STARTUP_JOBS_CHANGED, LIST_AS_LEFT])
    .primaryKeys();
  // Whoever is showing them would read them all again.
  const isSame = before !== undefined && 'places' in before && before.at === at;
  if (isSame && older.length === 0) return;
  await db.transaction('rw', db.board, async () => {
    await db.board.bulkDelete(older);
    await db.board.put({ name: BY_PLACE, at, jobs, places });
  });
}
