import { ProviderError } from '../../ai/errors';
import { offerFor, OfferChanged, sameOffer, type Offer, type OfferFrom } from '../../ai/offer';
import type { Task } from '../../ai/run-task';
import {
  checkedRead,
  closerReadTask,
  nothingHeld,
  READ_OUTPUT_TOKENS,
  readTexts,
  type CloserRead,
  type ModelRead,
} from '../../jobs/fit/closer-read';
import type { KeptReads } from '../../jobs/fit/kept-reads';
import type { KeptPosting } from '../../jobs/postings';
import type { Profile } from '../../profiles/profile';

/*
 * Their AI's closer read of a job on the Jobs page, at their press: the read kept from before,
 * where its posting and the profile in use are as they were; else what asking would be (`Offer`),
 * said before anything is sent. Nothing where no AI of theirs can do it. The ask goes only where
 * the offer said: where that has changed since, nothing is sent and the new offer is given.
 */

/** A job's read: the one kept, or what asking for one would be. */
export type ReadHere = { kept: CloserRead } | { offer: Offer };

export interface CloserReads {
  /** A job's read against the profile in use; none where there's nothing to read or no AI can. */
  of: (jobId: string) => Promise<ReadHere | undefined>;
  /**
   * Asks their AI for a job's read, as `offered`, checked and kept where any of it held; a request
   * that fails, fails here, one past its time as a timeout, and an offer that has changed since
   * fails as `OfferChanged`.
   */
  ask: (jobId: string, offered: Offer) => Promise<CloserRead>;
}

export function closerReads({
  profile,
  posting,
  ais,
  models,
  ask,
  takesAtMost,
  kept,
  now = () => new Date(),
}: OfferFrom & {
  /** The profile in use. */
  profile: () => Promise<Profile | undefined>;
  /** A job's posting as the feed keeps it. */
  posting: (jobId: string) => Promise<KeptPosting | undefined>;
  /** Runs the read's request on their AI (`runOnYourAi`), stopped by `signal`. */
  ask: (task: Task<ModelRead>, signal: AbortSignal) => Promise<ModelRead>;
  /** The longest their AI may take, retries and all, in milliseconds. */
  takesAtMost: number;
  kept: Pick<KeptReads, 'of' | 'keep'>;
  now?: () => Date;
}): CloserReads {
  /** What a read of a job would be of, where its posting has words and there's a profile. */
  const readOf = async (jobId: string) => {
    const [theirs, kept] = await Promise.all([profile(), posting(jobId)]);
    if (theirs === undefined || kept === undefined || kept.parts.length === 0) return undefined;
    const texts = readTexts({ parts: kept.parts, profile: theirs, now: now() });
    return { profile: theirs, stamp: kept.stamp, texts };
  };

  /** What asking would be for this task, as their AIs are now; none where none of them can. */
  const offerOf = (task: Task<ModelRead>) =>
    offerFor(task.needs, READ_OUTPUT_TOKENS, { ais, models });

  return {
    of: async (jobId) => {
      const read = await readOf(jobId);
      if (read === undefined) return undefined;
      const held = await kept.of(jobId, read.profile, read.stamp);
      if (held !== undefined) return { kept: held };
      const offer = await offerOf(closerReadTask(read.texts.posting, read.texts.profile));
      return offer && { offer };
    },
    ask: async (jobId, offered) => {
      const read = await readOf(jobId);
      if (read === undefined) throw new OfferChanged(undefined);
      const { posting: words, profile: theirs } = read.texts;
      const task = closerReadTask(words, theirs);
      const now = await offerOf(task);
      if (now === undefined || !sameOffer(now, offered)) throw new OfferChanged(now);
      // A stop at the time limit is said as the wait it was, not as a stop of theirs.
      const late = AbortSignal.timeout(takesAtMost);
      const found = await ask(task, late).catch((error: unknown) => {
        throw late.aborted ? new ProviderError('timeout', 'The read took too long.') : error;
      });
      const checked = checkedRead(found, words, theirs);
      // A read none of which held is asked again next time; one that can't be kept is still theirs.
      if (!nothingHeld(checked)) {
        await kept.keep(jobId, read.profile, read.stamp, checked).catch(() => undefined);
      }
      return checked;
    },
  };
}
