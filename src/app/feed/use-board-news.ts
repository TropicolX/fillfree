import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { logger } from '../../lib/logger';
import { samePlaces } from './board-places';
import { sameAt, type BoardNow, type EveryJob, type JobBoard } from './job-board';

/** The board's place where the page has none: nothing to read. */
export const NO_BOARD = { subscribe: () => () => undefined, value: () => undefined };

/** Whether what the page read is still what they chose, with every file it was waiting for. */
const asChosen = ({ places, coming }: EveryJob, now: BoardNow) =>
  coming.length === 0 && samePlaces(places, now.places ?? []);

/**
 * What comes to the job board while the page is open. The countries they've just chosen are shown at
 * once (`show`), as they asked for them. What a later refresh brings waits for their word, so the
 * list never moves under them, and this is how many there are of those.
 */
export function useBoardNews(
  board: JobBoard | undefined,
  shown: EveryJob | undefined,
  show: () => Promise<void>,
): number {
  const live = board?.now ?? NO_BOARD;
  const now = useSyncExternalStore(live.subscribe, live.value);
  const [news, setNews] = useState<{ on: EveryJob; count: number }>();
  // What it was when it was last shown: a file that hasn't come isn't looked for until something has.
  const shownAt = useRef<BoardNow>(undefined);
  useEffect(() => {
    if (board === undefined || shown === undefined || now === undefined) return;
    if (!asChosen(shown, now)) {
      if (shownAt.current !== now) void show();
      shownAt.current = now;
      return;
    }
    if (sameAt(now.at, shown.at)) return;
    let live = true;
    board.newBeside(new Set(shown.jobs.map(({ id }) => id))).then(
      (count) => {
        if (live) setNews({ on: shown, count });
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
