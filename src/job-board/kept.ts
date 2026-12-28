import { z } from 'zod';
import type { AppDb } from '../storage/db';
import { LAYOUT } from './file';
import { askHosted } from './hosted';
import { BoardIndex } from './places';
import {
  STARTUP_JOBS,
  STARTUP_JOBS_CHANGED,
  StartupJobsChanged,
  StartupJobsRead,
} from './startup-jobs';

/* How many jobs the board has in each place, kept in the browser for choosing among them. */

const INDEX = 'index.json';

/**
 * A row of the `board` table: the index as it last was, or how far the reading of Startup Jobs has
 * got and when it last changed, which are nothing of the board's own.
 */
export const KeptBoard = z.union([
  z.object({ name: z.literal(INDEX), index: BoardIndex }),
  StartupJobsRead,
  StartupJobsChanged,
]);
export type KeptBoard = z.infer<typeof KeptBoard>;

/** The index as it last was: nothing before the first refresh. */
export async function boardIndex(db: AppDb): Promise<BoardIndex | undefined> {
  const kept = await db.board.get(INDEX);
  return kept !== undefined && 'index' in kept ? kept.index : undefined;
}

/** Brings the index up to what's hosted. */
export async function refreshIndex(db: AppDb, send: typeof fetch = fetch): Promise<void> {
  // It keeps its name, so the browser asks whether its copy is still right.
  const answer = await askHosted(send, `${String(LAYOUT)}/${INDEX}`, 'no-cache');
  const index = BoardIndex.parse(await answer.json());
  const before = await boardIndex(db);
  // An earlier version of fillfree kept each place's jobs here, in files of their own.
  const older = await db.board
    .where('name')
    .noneOf([INDEX, STARTUP_JOBS, STARTUP_JOBS_CHANGED])
    .primaryKeys();
  // Whoever is showing it would read it all again.
  if (index.at === before?.at && older.length === 0) return;
  await db.transaction('rw', db.board, async () => {
    await db.board.bulkDelete(older);
    await db.board.put({ name: INDEX, index });
  });
}
