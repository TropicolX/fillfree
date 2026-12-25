import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { logger } from '../../lib/logger';
import type { BoardNow, EveryJob, JobBoard } from './job-board';

const NO_BOARD = { subscribe: () => () => undefined, value: () => undefined };

/** Whether what the page read is still what they chose, with every file it was waiting for. */
const asChosen = ({ places, coming }: EveryJob, now: BoardNow) =>
  coming.length === 0 &&
  places.length === (now.places ?? []).length &&
  places.every((place, at) => place === now.places?.[at]);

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
    if (now.index?.at === shown.at) return;
    let live = true;
    const listed = new Set(shown.jobs.map(({ id }) => id));
    // Read with none of the feed's: those are counted apart, and one kept already is no news.
    board.read([]).then(
      ({ jobs }) => {
        const count = jobs.filter(({ id }) => !listed.has(id)).length;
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
