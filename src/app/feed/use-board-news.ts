import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { logger } from '../../lib/logger';
import { samePlaces } from './board-places';
import type { AskedJobs, ReadOf } from './asked-jobs';
import { sameAt, type BoardNow, type JobBoard } from './job-board';
import type { ReadAs } from './read-jobs';

/** The board's place where the page has none: nothing to read. */
export const NO_BOARD = { subscribe: () => () => undefined, value: () => undefined };

/** Whether what they chose is what's shown, with every one of its shelves here. */
const isAll = ({ places, coming }: ReadOf, now: BoardNow) =>
  coming.length === 0 && samePlaces(places, now.places ?? []);

/**
 * What comes to the job board while the page is open. The countries they've just chosen are shown at
 * once (`show`), as they asked for them, and so are the first of the board's jobs and the fits that
 * were still to come. What a later refresh brings waits for their word, so the list never moves under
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
  const lacksFits = shown?.read.lacksFits === true;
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
    if (!isAll(shown.read, now)) {
      const { places, here } = shown.read;
      // A shelf that hasn't come isn't looked for until another has.
      const isBehind = now.here !== here || !samePlaces(places, now.places ?? []);
      if (isBehind && readAt.current !== now) {
        readAt.current = now;
        void show();
      }
      return;
    }
    const was = without.current;
    without.current = shown.read.lacksFits === true ? now : undefined;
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
