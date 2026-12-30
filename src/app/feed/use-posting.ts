import { useCallback, useEffect, useRef, useState } from 'react';
import type { PostingPart } from '../../boards/description';
import type { ListedJob } from '../../job-board/listed';
import { foundOnBoard } from '../../jobs/job';
import type { KeptPosting } from '../../jobs/postings';
import type { PostingsOf } from './fit-scores';

/** Whether a job's employer's board is asked for its posting: always, or where there's none here. */
type AskedFor = 'always' | 'where-none' | 'never';

const askedFor = (job: ListedJob): AskedFor => {
  if (foundOnBoard(job)) return 'always';
  return job.said === undefined ? 'never' : 'where-none';
};

/** A job's posting as its board gave it. */
export interface AskedPosting extends KeptPosting {
  /** It wasn't asked for, only for want of the browser's leave for every site. */
  needsEverySite?: boolean;
}

/** A job's posting as read for its detail. */
export type PostingRead =
  /** Its parts: none where its board gives none, or for want of leave for every site. */
  | { parts: readonly PostingPart[]; needsEverySite?: boolean }
  /** It isn't here yet, and its employer's board is being asked. */
  | { asking: true }
  /** It couldn't be read from what's kept here, or from its employer's board. */
  | { failed: 'here' | 'there' };

/**
 * A job's posting as kept, read as it's opened: nothing until it is. For a job found on the job
 * board, its employer's board is asked for it as well, with `ask`: the first time there's none here
 * to show, and later its words may have changed. One they kept from elsewhere that's on the board
 * too is asked for only where there's none here. The rest of the job can change while it's open, and
 * nothing is asked again for that. And a way to ask again, where that failed.
 */
export function usePosting(
  job: ListedJob | undefined,
  postings: PostingsOf,
  ask?: (job: ListedJob) => Promise<AskedPosting | undefined>,
): { posting: PostingRead | undefined; again: () => void } {
  const [read, setRead] = useState<{ id: string; as: PostingRead }>();
  const [tries, setTries] = useState(0);
  const latest = useRef(job);
  useEffect(() => {
    latest.current = job;
  }, [job]);
  const id = job?.id;
  const when = job && askedFor(job);
  useEffect(() => {
    if (id === undefined) return;
    let live = true;
    const show = (as: PostingRead) => {
      if (live) setRead({ id, as });
    };
    void (async () => {
      let kept: KeptPosting | undefined;
      try {
        [kept] = await postings([id]);
      } catch {
        show({ failed: 'here' });
        return;
      }
      const parts = kept?.parts ?? [];
      const isAsked = when === 'always' || (when === 'where-none' && parts.length === 0);
      const { current: job } = latest;
      if (ask === undefined || !isAsked || job?.id !== id) {
        show({ parts });
        return;
      }
      show(kept === undefined ? { asking: true } : { parts });
      const now = await ask(job).catch(() => undefined);
      if (now === undefined && kept === undefined) show({ failed: 'there' });
      // The same words again would draw it again.
      else if (now !== undefined && now.stamp !== kept?.stamp) {
        const { parts, needsEverySite = false } = now;
        show({ parts, needsEverySite });
      }
    })();
    return () => {
      live = false;
    };
  }, [id, when, postings, ask, tries]);
  const again = useCallback(() => {
    setTries((before) => before + 1);
  }, []);
  return { posting: read !== undefined && read.id === id ? read.as : undefined, again };
}
