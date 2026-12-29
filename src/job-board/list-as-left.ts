import type { FitPoint } from '../jobs/fit/fit';
import type { AppDb } from '../storage/db';
import type { AllOf, JobsOrder, LastLook, PageOf } from './job-list';

/*
 * The Jobs page's list as it was left: the first page of it and its counts, kept so they're there as
 * the page opens again (`src/app/feed/as-left.ts`).
 */

/** Its row's name in the `board` table. */
export const LIST_AS_LEFT = 'list as left';

/** What the page has as it opens, before any search. */
export interface Opening {
  /** What's known of the jobs it's a list of. */
  known: {
    places: readonly string[];
    theirs: readonly string[];
    here: number;
    newest: number | undefined;
    at: { files: number; startupJobs: number };
    look: LastLook;
  };
  all: AllOf;
  page: PageOf & { why?: readonly FitPoint[] };
  order: JobsOrder;
}

/** It as a row of the `board` table. */
export interface KeptAsLeft extends Opening {
  name: typeof LIST_AS_LEFT;
  /** What it was the list for: whose it was, and where they looked. */
  of: string;
}

/** Deletes it where the job board's jobs were in it, for someone who has turned the board off. */
export async function deleteBoardsLeft(db: Pick<AppDb, 'board'>): Promise<void> {
  const left = await db.board.get(LIST_AS_LEFT);
  if (left?.name !== LIST_AS_LEFT || left.known.places.length === 0) return;
  await db.board.delete(LIST_AS_LEFT);
}
