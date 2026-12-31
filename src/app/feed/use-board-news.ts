import { useEffect, useRef, useSyncExternalStore } from 'react';
import { samePlaces } from './board-places';
import type { AskedJobs, ReadOf } from './asked-jobs';
import { sameAt, type BoardNow, type JobBoard } from './job-board';

/** The board's place where the page has none: nothing to read. */
export const NO_BOARD = { subscribe: () => () => undefined, value: () => undefined };

/** Whether some of the board's jobs are listed without their fits yet, in any country. */
export const lacksSome = (read: ReadOf | undefined) =>
  read?.lacksFits === true || read?.lacksFitsElsewhere === true;

/**
 * What comes to the job board while the page is open. The countries they've just chosen are shown at
 * once (`show`), as they asked for them, and so are the first of the board's jobs, in any country,
 * and the fits that were still to come. What a later refresh brings is there the next time the jobs
 * are read, so the list never moves under them, unless there's none yet.
 */
export function useBoardNews(
  board: JobBoard | undefined,
  shown: AskedJobs | undefined,
  {
    isEmpty,
    holds,
  }: {
    /** Whether there's none to list, among the ones it's a list of. */
    isEmpty: boolean;
    /** Whether what's listed stays until all that's on its way is here. */
    holds: boolean;
  },
  show: () => Promise<void>,
): void {
  const live = board?.now ?? NO_BOARD;
  const now = useSyncExternalStore(live.subscribe, live.value);
  /** What the board was as jobs without their fits were shown. */
  const without = useRef<BoardNow>(undefined);
  /** What it was as it was last read again: where that failed, it isn't until something changes. */
  const readAt = useRef<BoardNow>(undefined);
  useEffect(() => {
    if (board === undefined || shown === undefined || now === undefined) return;
    const { places, coming, lacks, here, at } = shown.read;
    const hasMore = !holds && lacks?.length !== 0 && now.here !== here;
    if (hasMore || !samePlaces(places, now.places)) {
      if (readAt.current !== now) {
        readAt.current = now;
        void show();
      }
      return;
    }
    // One of theirs that hasn't come isn't looked for until another has.
    if (coming.length > 0) return;
    const was = without.current;
    without.current = lacksSome(shown.read) ? now : undefined;
    if (without.current !== undefined) {
      if (!holds && was !== undefined && was !== now) void show();
      return;
    }
    if (isEmpty && !sameAt(now.at, at)) void show();
  }, [board, shown, isEmpty, holds, now, show]);
}
