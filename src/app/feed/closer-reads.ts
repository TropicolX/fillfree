import { priceOf, requestCost } from '../../ai/prices';
import { PROVIDERS } from '../../ai/providers';
import { route } from '../../ai/router';
import type { Task } from '../../ai/run-task';
import { isFree } from '../../ai/spent';
import type { YourAis } from '../../ai/your-ai';
import {
  checkedRead,
  closerReadTask,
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
 * where the model's price is known. Nothing where no AI of theirs can do it.
 */

/** What asking for a read would be, before anything is sent. */
export interface ReadOffer {
  /** The provider it goes to, as fillfree names it ("Anthropic"). */
  account: string;
  /** Whether it costs them nothing more: their plan, a free key, a model on their computer. */
  free: boolean;
  /** About what it costs, in US dollars, where it isn't free and the model's price is known. */
  price?: number;
}

/** A job's read: the one kept, or what asking for one would be. */
export type ReadHere = { kept: CloserRead } | { offer: ReadOffer };

export interface CloserReads {
  /** A job's read against the profile in use; none where there's nothing to read or no AI can. */
  of: (jobId: string) => Promise<ReadHere | undefined>;
  /** Asks their AI for a job's read, checked and kept; a request that fails, fails here. */
  ask: (jobId: string) => Promise<CloserRead>;
}

export function closerReads({
  profile,
  posting,
  ais,
  models,
  ask,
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
  /** Runs the read's request on their AI (`runOnYourAi`). */
  ask: (task: Task<ModelRead>) => Promise<ModelRead>;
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

  return {
    of: async (jobId) => {
      const read = await readOf(jobId);
      if (read === undefined) return undefined;
      const held = await kept.of(jobId, read.profile, read.stamp);
      if (held !== undefined) return { kept: held };
      const task = closerReadTask(read.texts.posting, read.texts.profile);
      const { connected, defaultId, spent } = await ais();
      const routed = route(task.needs, connected, defaultId, spent);
      if (!routed.ok) return undefined;
      const { provider } = routed;
      const account = PROVIDERS[provider.ref.kind].name;
      if (isFree(provider)) return { offer: { account, free: true } };
      const model = (await models()).get(provider.id);
      const rates = model === undefined ? undefined : priceOf(provider.ref.kind, model);
      const price = rates && requestCost(rates, task.needs.inputTokens ?? 0, READ_OUTPUT_TOKENS);
      return { offer: { account, free: false, ...(price === undefined ? {} : { price }) } };
    },
    ask: async (jobId) => {
      const read = await readOf(jobId);
      if (read === undefined) throw new Error('This job has no posting to read, or no profile.');
      const { posting: words, profile: theirs } = read.texts;
      const checked = checkedRead(await ask(closerReadTask(words, theirs)), words, theirs);
      // A read that can't be kept is still theirs to see; it's asked again next time.
      await kept.keep(jobId, read.profile, read.stamp, checked).catch(() => undefined);
      return checked;
    },
  };
}
