import type { JobsOrder } from '../../job-board/job-list';
import type { ReadOf } from './asked-jobs';
import type { FitInUse, Tally } from './fit-scores';

/* How the Jobs page's list opens, before they've searched it or chosen an order. */

/** How many jobs a page of the list has (DESIGN 7, "The jobs in pages"). */
export const A_PAGE = 25;

/** The order it opens in, by how many fit well: none while that can't be said yet. */
export function opensIn(
  { lacksFits }: Pick<ReadOf, 'lacksFits'>,
  fit: FitInUse | undefined,
  tally: Tally | undefined,
): JobsOrder | undefined {
  if (fit === undefined) return 'newest';
  if (tally === undefined) return undefined;
  if (tally.strong > 0) return 'fit';
  // One of those whose fit is still to come could.
  return lacksFits === true ? undefined : 'newest';
}

/** Whether every job there is has been read, with its fit, so the list is as it stays. */
export const isAllRead = ({
  isAsLeft,
  lacksFits,
  coming,
}: Pick<ReadOf, 'isAsLeft' | 'lacksFits' | 'coming'>): boolean =>
  isAsLeft !== true && lacksFits !== true && coming.length === 0;
