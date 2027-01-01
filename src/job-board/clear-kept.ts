import type { AppDb } from '../storage/db';
import { deleteBoardsLeft } from './list-as-left';

/** Whether any of the job board's jobs are kept here. */
export const hasKeptJobs = async (db: Pick<AppDb, 'shelves'>): Promise<boolean> =>
  (await db.shelves.count()) > 0;

/**
 * Lets go of every job kept of the job board, which the Jobs page has again as it's opened. The
 * countries they chose stay chosen, and what they saved or applied to isn't among them.
 */
export async function clearKeptJobs(db: Pick<AppDb, 'shelves' | 'board'>): Promise<void> {
  await db.shelves.clear();
  await deleteBoardsLeft(db);
}
