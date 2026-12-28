import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { samePlaces } from './board-places';
import { BoardCard } from './BoardCard';
import type { ReadOf } from './asked-jobs';
import type { JobBoard } from './job-board';
import { jobsCount } from './jobs-count';
import { keepOnJobs } from './keep-places';
import { useBoardFiles } from './use-board-files';
import { NO_BOARD } from './use-board-news';

/**
 * Asks once which countries they'd work in (DESIGN 7, "The job board on the Jobs page"), and keeps
 * the card there until the jobs in what they chose are.
 */
export function useBoardCard(
  board: JobBoard | undefined,
  every: ReadOf | undefined,
  /** How many jobs are listed. */
  count: number,
  /** Told as the card goes, and whether the keyboard was in it. */
  onGone: (hadFocus: boolean) => void,
): {
  card: ReactNode;
  /** For screen readers, once the jobs they asked for are listed. */
  said: string;
} {
  const live = board?.now ?? NO_BOARD;
  const counts = useSyncExternalStore(live.subscribe, live.value)?.counts;
  // What they answered here, with where they can work as it was asked with: once it's kept, the
  // page has nothing more to offer.
  const [answer, setAnswer] = useState<{ places: readonly string[]; theirs: readonly string[] }>();
  const [said, setSaid] = useState('');
  const read = answer !== undefined && samePlaces(every?.places ?? [], answer.places);
  const chose = answer !== undefined && answer.places.length > 0;
  if (chose && read && every?.coming.length === 0) {
    setAnswer(undefined);
    setSaid(`${jobsCount(count)} listed.`);
  }
  const offer = answer === undefined && every?.offer?.software === true ? every.offer : undefined;
  const { files, again } = useBoardFiles(
    board?.ask,
    offer !== undefined ? 'the counts' : chose && read ? (every?.coming ?? []).join(' ') : '',
  );
  // One that can't be reached before they've asked anything of it is no news to them: it's offered
  // another day.
  const unreached = !chose && counts === undefined && files === 'failed';
  if (board === undefined || unreached || (offer === undefined && !chose)) {
    return { card: undefined, said };
  }
  const theirs = answer?.theirs ?? offer?.theirs ?? [];
  const choose = (places: readonly string[]) => {
    setAnswer({ places, theirs });
    void keepOnJobs(board, places).then((kept) => {
      if (!kept) setAnswer(undefined);
    });
  };
  return {
    card: (
      <BoardCard
        counts={counts}
        theirs={theirs}
        files={chose ? (files ?? 'coming') : undefined}
        onChoose={choose}
        onNotNow={() => {
          choose([]);
        }}
        again={again}
        onGone={onGone}
      />
    ),
    said,
  };
}
