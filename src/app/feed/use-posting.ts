import { useCallback, useEffect, useState } from 'react';
import type { PostingPart } from '../../boards/description';
import type { ListedJob } from '../../job-board/listed';
import { foundOnBoard } from '../../jobs/job';
import type { KeptPosting } from '../../jobs/postings';
import type { PostingsOf } from './fit-scores';

/** A job's posting as read for its detail. */
export type PostingRead =
  /** Its parts: none where its board gives none. */
  | { parts: readonly PostingPart[] }
  /** It isn't here yet, and its employer's board is being asked. */
  | { asking: true }
  /** It couldn't be read from what's kept here, or from its employer's board. */
  | { failed: 'here' | 'there' };

/**
 * A job's posting as kept, read as it's opened: nothing until it is. For a job found on the job
 * board, its employer's board is asked for it as well, with `ask`: the first time there's none here
 * to show, and later its words may have changed. One they kept from elsewhere that's on the board
 * too is asked for only where there's none here. And a way to ask again, where that failed.
 */
export function usePosting(
  job: ListedJob | undefined,
  postings: PostingsOf,
  ask?: (job: ListedJob) => Promise<KeptPosting | undefined>,
): { posting: PostingRead | undefined; again: () => void } {
  const [read, setRead] = useState<{ id: string; as: PostingRead }>();
  const [tries, setTries] = useState(0);
  const id = job?.id;
  useEffect(() => {
    if (job === undefined) return;
    let live = true;
    const show = (as: PostingRead) => {
      if (live) setRead({ id: job.id, as });
    };
    void (async () => {
      let kept: KeptPosting | undefined;
      try {
        [kept] = await postings([job.id]);
      } catch {
        show({ failed: 'here' });
        return;
      }
      const parts = kept?.parts ?? [];
      const onBoard = foundOnBoard(job) || (parts.length === 0 && job.said !== undefined);
      if (ask === undefined || !onBoard) {
        show({ parts });
        return;
      }
      show(kept === undefined ? { asking: true } : { parts });
      const now = await ask(job).catch(() => undefined);
      if (now === undefined && kept === undefined) show({ failed: 'there' });
      // The same words again would draw it again.
      else if (now !== undefined && now.stamp !== kept?.stamp) show({ parts: now.parts });
    })();
    return () => {
      live = false;
    };
  }, [job, postings, ask, tries]);
  const again = useCallback(() => {
    setTries((before) => before + 1);
  }, []);
  return { posting: read !== undefined && read.id === id ? read.as : undefined, again };
}
