import { describe, expect, it } from 'vitest';
import { DEFAULT_CAPABILITIES } from '../../ai/connections';
import { ProviderError, toProviderError } from '../../ai/errors';
import { requestCost } from '../../ai/prices';
import type { ProviderKind } from '../../ai/providers';
import type { Task } from '../../ai/run-task';
import {
  scriptedProvider,
  type ScriptedProvider,
  type ScriptStep,
} from '../../ai/scripted-provider';
import {
  closerReadTask,
  READ_OUTPUT_TOKENS,
  readTexts,
  type CloserRead,
  type ModelRead,
} from '../../jobs/fit/closer-read';
import type { KeptReads } from '../../jobs/fit/kept-reads';
import type { KeptPosting } from '../../jobs/postings';
import { Profile } from '../../profiles/profile';
import { OfferChanged, type Offer } from '../../ai/offer';
import { closerReads } from './closer-reads';

const NOW = new Date('2026-12-11T12:00:00Z');
const STAMP = 'a'.repeat(64);

const PROFILE = Profile.parse({
  id: 'p1',
  createdAt: 0,
  updatedAt: 10,
  name: 'Pilotage roles',
  headline: 'Harbour pilot',
  skills: [{ id: 's1', name: 'AIS' }],
});

const POSTING: KeptPosting = {
  jobId: 'job-1',
  from: 'lever|practice-studio/1',
  stamp: STAMP,
  parts: [{ headings: ['What you’ll bring'], lines: ['Confident route planning with AIS.'] }],
};

const FOUND: ModelRead = {
  read: 'Your AIS work fits the job.',
  fits: [{ words: 'You know AIS.', passage: 'Confident route planning with AIS.' }],
  needs: [],
};

/** One AI of this kind and model, answering with these steps. */
const aiOf = (kind: ProviderKind, steps: readonly ScriptStep[] = []) =>
  scriptedProvider(steps, { id: kind, ref: { kind }, capabilities: DEFAULT_CAPABILITIES[kind] });

/** A store of reads in memory, which can be made to fail. */
function memory(fails = false) {
  const rows = new Map<string, { profile: number; posting: string; read: CloserRead }>();
  const store: Pick<KeptReads, 'of' | 'keep'> = {
    of: (jobId, { id, updatedAt }, posting) => {
      const row = rows.get(`${jobId} ${id}`);
      return Promise.resolve(
        row?.profile === updatedAt && row.posting === posting ? row.read : undefined,
      );
    },
    keep: (jobId, { id, updatedAt }, posting, read) => {
      if (fails) return Promise.reject(new Error('The database is closed.'));
      rows.set(`${jobId} ${id}`, { profile: updatedAt, posting, read });
      return Promise.resolve();
    },
  };
  return store;
}

/** Their AI and its model as they are at each look, which a test can change between looks. */
interface Their {
  ai: ScriptedProvider;
  model: string;
}

interface World {
  kind?: ProviderKind;
  model?: string;
  steps?: readonly ScriptStep[];
  their?: Their;
  /** How their AI answers, where it isn't by its script. */
  answer?: (task: Task<ModelRead>, signal: AbortSignal) => Promise<ModelRead>;
  takesAtMost?: number;
  /** null for none: undefined would give the default. */
  profile?: Profile | null;
  posting?: KeptPosting | null;
  kept?: Pick<KeptReads, 'of' | 'keep'>;
}

function reads({
  kind = 'anthropic',
  model = 'claude-opus-5-5',
  steps = [{ value: FOUND }],
  their = { ai: aiOf(kind, steps), model },
  profile = PROFILE,
  posting = POSTING,
  kept = memory(),
  answer,
  takesAtMost = 60_000,
}: World = {}) {
  return closerReads({
    profile: () => Promise.resolve(profile ?? undefined),
    posting: () => Promise.resolve(posting ?? undefined),
    ais: () => Promise.resolve({ connected: [their.ai], spent: {} }),
    models: () => Promise.resolve(new Map([[their.ai.id, their.model]])),
    ask: answer ?? (async (task: Task<ModelRead>) => (await task.run(their.ai)).value),
    takesAtMost,
    kept,
    now: () => NOW,
  });
}

describe('a job’s closer read, before it’s asked for', () => {
  it('says whose AI it goes to and about what it costs, from the model’s price', async () => {
    const texts = readTexts({ parts: POSTING.parts, profile: PROFILE, now: NOW });
    const sent = closerReadTask(texts.posting, texts.profile).needs.inputTokens ?? 0;
    const price = requestCost({ input: 4, output: 20 }, sent, READ_OUTPUT_TOKENS);

    expect(await reads().of('job-1')).toEqual({
      offer: {
        id: 'anthropic',
        ref: { kind: 'anthropic' },
        account: 'Anthropic',
        free: false,
        price,
      },
    });
  });

  it('gives no price where the model’s isn’t known, and says when it’s free', async () => {
    expect(await reads({ model: 'claude-opus-4-6' }).of('job-1')).toEqual({
      offer: { id: 'anthropic', ref: { kind: 'anthropic' }, account: 'Anthropic', free: false },
    });
    expect(await reads({ kind: 'chatgpt', model: 'gpt-5.4' }).of('job-1')).toEqual({
      offer: { id: 'chatgpt', ref: { kind: 'chatgpt' }, account: 'ChatGPT', free: true },
    });
  });

  it('is nothing with no profile, a posting with no words, or no AI that can do it', async () => {
    expect(await reads({ profile: null }).of('job-1')).toBeUndefined();
    expect(await reads({ posting: { ...POSTING, parts: [] } }).of('job-1')).toBeUndefined();
    expect(await reads({ kind: 'chrome-ai', model: 'gemini-nano' }).of('job-1')).toBeUndefined();
  });
});

/** What asking would be, as the page was offered it. */
async function offerOf(here: ReturnType<typeof reads>): Promise<Offer> {
  const found = await here.of('job-1');
  if (found === undefined || !('offer' in found)) throw new Error('No offer was made.');
  return found.offer;
}

describe('asking for a job’s closer read', () => {
  it('gives it checked, and keeps it for while the posting and the profile are as they were', async () => {
    const kept = memory();
    const here = reads({ kept });
    const read = await here.ask('job-1', await offerOf(here));

    expect(read.sentences).toEqual(['Your AIS work fits the job.']);
    expect(read.fits).toEqual([
      { words: 'You know AIS.', passage: 'Confident route planning with AIS.' },
    ]);
    expect(await here.of('job-1')).toEqual({ kept: read });
    expect(await reads({ kept, profile: { ...PROFILE, updatedAt: 11 } }).of('job-1')).toEqual({
      offer: expect.objectContaining({ account: 'Anthropic' }) as unknown,
    });
  });

  it('still gives the read where it can’t be kept, and fails where their AI does', async () => {
    const unkept = reads({ kept: memory(true) });
    expect((await unkept.ask('job-1', await offerOf(unkept))).sentences).toHaveLength(1);
    const failing = reads({ steps: [{ error: new ProviderError('auth', 'Bad key.') }] });
    await expect(failing.ask('job-1', await offerOf(failing))).rejects.toMatchObject({
      kind: 'auth',
    });
  });

  it('says a read that ran past its time as a timeout, not as a stop of theirs', async () => {
    // As an adapter does: a stopped request fails as their stop.
    const never = (_: Task<ModelRead>, signal: AbortSignal) =>
      new Promise<ModelRead>((_, reject) => {
        signal.addEventListener('abort', () => {
          reject(toProviderError(signal.reason, signal));
        });
      });
    const late = reads({ answer: never, takesAtMost: 5 });
    await expect(late.ask('job-1', await offerOf(late))).rejects.toMatchObject({
      kind: 'timeout',
    });
  });

  it('gives a read none of which held, and asks again next time rather than keep it', async () => {
    const kept = memory();
    // Neither the name nor the figure is in the posting or the profile.
    const unheld = { read: 'You led the Rotterdam fleet for 12 years.', fits: [], needs: [] };
    const here = reads({ kept, steps: [{ value: unheld }] });
    const read = await here.ask('job-1', await offerOf(here));

    expect(read).toEqual({ sentences: [], fits: [], needs: [], planted: [] });
    expect(await here.of('job-1')).toEqual({ offer: expect.anything() as unknown });
  });

  it('sends nothing where what asking would be changed since it was offered', async () => {
    const free = aiOf('gemini');
    const their = { ai: free, model: 'gemini-3-flash' };
    const here = reads({ their });
    const offered = await offerOf(here);
    // Their free AI's allowance ran out, say, and their paid one would take it now.
    const paid = aiOf('anthropic', [{ value: FOUND }]);
    their.ai = paid;
    their.model = 'claude-opus-5-5';

    const changed = await here.ask('job-1', offered).catch((error: unknown) => error);
    expect(changed).toBeInstanceOf(OfferChanged);
    expect((changed as OfferChanged).offer).toMatchObject({ account: 'Anthropic', free: false });
    expect(paid.requests).toHaveLength(0);
    expect(free.requests).toHaveLength(0);
  });

  it('sends nothing where no AI of theirs, or nothing to read, is left', async () => {
    const their = { ai: aiOf('anthropic'), model: 'claude-opus-5-5' };
    const here = reads({ their });
    const offered = await offerOf(here);
    their.ai = aiOf('chrome-ai');
    const none = await here.ask('job-1', offered).catch((error: unknown) => error);
    expect(none).toBeInstanceOf(OfferChanged);
    expect((none as OfferChanged).offer).toBeUndefined();
    const gone = await reads({ profile: null })
      .ask('job-1', offered)
      .catch((error: unknown) => error);
    expect(gone).toBeInstanceOf(OfferChanged);
  });
});
