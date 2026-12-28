import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { logger } from '../../lib/logger';
import { samePlaces } from './board-places';
import type { AskedJobs, ReadOf } from './asked-jobs';
import { sameAt, type BoardNow, type JobBoard } from './job-board';
import type { ReadAs } from './read-jobs';

/** The board's place where the page has none: nothing to read. */
export const NO_BOARD = { subscribe: () => () => undefined, value: () => undefined };

/**
 * Whether there's more to show than there is: they've chosen other countries since, or another of
 * the shelves that were still to come has.
 */
const isBehind = ({ places, lacks, here }: ReadOf, now: BoardNow) =>
  !samePlaces(places, now.places ?? []) || (lacks?.length !== 0 && now.here !== here);

/** Whether some of the board's jobs are listed without their fits yet, in any country. */
const lacksSome = (read: ReadOf | undefined) =>
  read?.lacksFits === true || read?.lacksFitsElsewhere === true;

/**
 * What comes to the job board while the page is open. The countries they've just chosen are shown at
 * once (`show`), as they asked for them, and so are the first of the board's jobs, in any country,
 * and the fits that were still to come. What a later refresh brings waits for their word, so the list never moves under
 * them, and this is how many there are of those.
 */
export function useBoardNews(
  board: JobBoard | undefined,
  shown: AskedJobs | undefined,
  show: (as?: Pick<ReadAs, 'lastly'>) => Promise<void>,
): number {
  const live = board?.now ?? NO_BOARD;
  const now = useSyncExternalStore(live.subscribe, live.value);
  const [news, setNews] = useState<{ on: AskedJobs; count: number }>();
  const lacksFits = lacksSome(shown?.read);
  useEffect(() => {
    if (board === undefined || !lacksFits) return;
    let live = true;
    // The words of their profile have changed since the last refresh. Once it's been asked for them,
    // there's nothing more to wait for, whether or not they came.
    void board.ask().then(() => {
      if (live) void show({ lastly: true });
    });
    return () => {
      live = false;
    };
  }, [board, lacksFits, show]);
  /** What the board was as jobs without their fits were shown. */
  const without = useRef<BoardNow>(undefined);
  /** What it was as it was last read again: where that failed, it isn't until something changes. */
  const readAt = useRef<BoardNow>(undefined);
  useEffect(() => {
    if (board === undefined || shown === undefined || now === undefined) return;
    if (isBehind(shown.read, now)) {
      if (readAt.current !== now) {
        readAt.current = now;
        void show();
      }
      return;
    }
    // One of theirs that hasn't come isn't looked for until another has.
    if (shown.read.coming.length > 0) return;
    const was = without.current;
    without.current = lacksSome(shown.read) ? now : undefined;
    if (without.current !== undefined) {
      if (was !== undefined && was !== now) void show();
      return;
    }
    if (sameAt(now.at, shown.read.at)) return;
    let live = true;
    shown.newBeside().then(
      (count) => {
        if (!live) return;
        setNews({ on: shown, count });
        // With none of it for them there's nothing to press, so it's seen as it is.
        if (count === 0 && shown.read.places.length > 0) board.seen(now.at);
      },
      (error: unknown) => {
        logger.warn('Jobs: what’s new on the job board couldn’t be read', error);
      },
    );
    return () => {
      live = false;
    };
  }, [board, shown, now, show]);
  return news !== undefined && news.on === shown ? news.count : 0;
}
