import { ProviderError } from '../../ai/errors';
import { priceOf, requestCost } from '../../ai/prices';
import { PROVIDERS, type ProviderRef } from '../../ai/providers';
import { route } from '../../ai/router';
import type { Task } from '../../ai/run-task';
import { isFree } from '../../ai/spent';
import type { YourAis } from '../../ai/your-ai';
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
 * where its posting and the profile in use are as they were; else what asking would be, said
 * before anything is sent: whose AI it goes to, and whether that costs them, and about what,
 * where the model's price is known. Nothing where no AI of theirs can do it. The ask goes only
 * where the offer said: where that has changed since, nothing is sent and the new offer is given.
 */

/** What asking for a read would be, before anything is sent. */
export interface ReadOffer {
  /** The connection it goes to. */
  id: string;
  /** The provider it goes to, for what its failures say. */
  ref: ProviderRef;
  /** The provider it goes to, as fillfree names it ("Anthropic"). */
  account: string;
  /** Whether it costs them nothing more: their plan, a free key, a model on their computer. */
  free: boolean;
  /** About what it costs, in US dollars, where it isn't free and the model's price is known. */
  price?: number;
}

/** A job's read: the one kept, or what asking for one would be. */
export type ReadHere = { kept: CloserRead } | { offer: ReadOffer };

/** Where what asking would be isn't what was offered any more: nothing was sent. */
export class OfferChanged extends Error {
  override name = 'OfferChanged';
  /** What asking would be now; none where no AI of theirs can do it now. */
  constructor(readonly offer: ReadOffer | undefined) {
    super('What asking for the read would be has changed since it was offered.');
  }
}

const sameOffer = (one: ReadOffer, other: ReadOffer) =>
  one.id === other.id && one.free === other.free && one.price === other.price;

export interface CloserReads {
  /** A job's read against the profile in use; none where there's nothing to read or no AI can. */
  of: (jobId: string) => Promise<ReadHere | undefined>;
  /**
   * Asks their AI for a job's read, as `offered`, checked and kept where any of it held; a request
   * that fails, fails here, one past its time as a timeout, and an offer that has changed since
   * fails as `OfferChanged`.
   */
  ask: (jobId: string, offered: ReadOffer) => Promise<CloserRead>;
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
}: {
  /** The profile in use. */
  profile: () => Promise<Profile | undefined>;
  /** A job's posting as the feed keeps it. */
  posting: (jobId: string) => Promise<KeptPosting | undefined>;
  /** Their AIs, as a task is routed among them (`yourAis`). */
  ais: () => Promise<YourAis>;
  /** Each connection's model, by the connection's id. */
  models: () => Promise<ReadonlyMap<string, string>>;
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
  const offerFor = async (task: Task<ModelRead>): Promise<ReadOffer | undefined> => {
    const { connected, defaultId, spent } = await ais();
    const routed = route(task.needs, connected, defaultId, spent);
    if (!routed.ok) return undefined;
    const { id, ref } = routed.provider;
    const going = { id, ref, account: PROVIDERS[ref.kind].name };
    if (isFree(routed.provider)) return { ...going, free: true };
    const model = (await models()).get(id);
    const rates = model === undefined ? undefined : priceOf(ref.kind, model);
    const price = rates && requestCost(rates, task.needs.inputTokens ?? 0, READ_OUTPUT_TOKENS);
    return { ...going, free: false, ...(price === undefined ? {} : { price }) };
  };

  return {
    of: async (jobId) => {
      const read = await readOf(jobId);
      if (read === undefined) return undefined;
      const held = await kept.of(jobId, read.profile, read.stamp);
      if (held !== undefined) return { kept: held };
      const offer = await offerFor(closerReadTask(read.texts.posting, read.texts.profile));
      return offer && { offer };
    },
    ask: async (jobId, offered) => {
      const read = await readOf(jobId);
      if (read === undefined) throw new OfferChanged(undefined);
      const { posting: words, profile: theirs } = read.texts;
      const task = closerReadTask(words, theirs);
      const now = await offerFor(task);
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
