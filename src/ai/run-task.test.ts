import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLogSink } from '../lib/logger';
import { ProviderError } from './errors';
import { FREE_CONNECTION_ID } from './openrouter/free-connection';
import type { Provider } from './provider';
import { NoRouteError, runTask, type Task, type TaskContext } from './run-task';
import { scriptedProvider, type ScriptStep } from './scripted-provider';
import type { UsageLog } from './usage-log';

const tailor: Task<string> = {
  name: 'tailor resume',
  needs: { strong: true },
  run: async (provider, signal) => {
    const answer = await provider.text({ messages: [{ role: 'user', content: 'tailor' }], signal });
    return { value: answer.text, model: answer.model, usage: answer.usage };
  },
};

function context(provider: Provider, extra: Partial<TaskContext> = {}) {
  const record = vi.fn<UsageLog['record']>(() => Promise.resolve());
  return {
    record,
    context: {
      connected: [provider],
      log: { record },
      retry: { sleep: () => Promise.resolve(), random: () => 0 },
      ...extra,
    } satisfies TaskContext,
  };
}

const gemini = (steps: ScriptStep[]) =>
  scriptedProvider(steps, { id: 'free', ref: { kind: 'gemini' } });

describe('runTask', () => {
  it('runs on the routed provider and logs the request with its tokens', async () => {
    const { record, context: ctx } = context(
      gemini([{ text: 'done', usage: { inputTokens: 900, outputTokens: 120 } }]),
    );

    expect(await runTask(tailor, ctx)).toBe('done');
    expect(record).toHaveBeenCalledExactlyOnceWith({
      connectionId: 'free',
      kind: 'gemini',
      task: 'tailor resume',
      model: 'scripted',
      inputTokens: 900,
      outputTokens: 120,
      outcome: 'ok',
    });
  });

  it('hands back what’s enough before the request ends, and logs the request as it does', async () => {
    const early: Task<string> = {
      ...tailor,
      run: (provider) =>
        Promise.resolve({
          value: 'enough',
          ends: provider.text({ messages: [{ role: 'user', content: 'tailor' }] }),
        }),
    };
    const rest = Promise.withResolvers<undefined>();
    const provider = gemini([{ text: 'done', usage: { inputTokens: 900, outputTokens: 120 } }]);
    const { record, context: ctx } = context({
      ...provider,
      text: async (request) => {
        await rest.promise;
        return provider.text(request);
      },
    });

    expect(await runTask(early, ctx)).toBe('enough');
    expect(record).not.toHaveBeenCalled();
    rest.resolve(undefined);
    await vi.waitFor(() => {
      expect(record).toHaveBeenCalledOnce();
    });
    expect(record.mock.calls[0]?.[0]).toMatchObject({
      model: 'scripted',
      inputTokens: 900,
      outputTokens: 120,
      outcome: 'ok',
    });

    // One that fails after what it gave was enough is logged as it ended, and nobody's told.
    const cut = context(gemini([{ error: new ProviderError('overloaded', 'Cut off') }]));
    expect(await runTask(early, cut.context)).toBe('enough');
    await vi.waitFor(() => {
      expect(cut.record.mock.calls.map(([entry]) => entry.outcome)).toEqual(['overloaded']);
    });
  });

  it('retries a rate limit, and logs the failed try as well as the answer', async () => {
    const onRetry = vi.fn();
    const { record, context: ctx } = context(
      gemini([{ error: new ProviderError('rate-limit', 'Slow down') }, { text: 'done' }]),
      { onRetry },
    );

    expect(await runTask(tailor, ctx)).toBe('done');
    expect(onRetry).toHaveBeenCalledOnce();
    expect(record.mock.calls.map(([entry]) => entry.outcome)).toEqual(['rate-limit', 'ok']);
  });

  it('logs a failure that needs the user, and hands it back as a ProviderError without retrying', async () => {
    const provider = gemini([
      { error: new ProviderError('quota', 'No credit') },
      { text: 'never' },
    ]);
    const { record, context: ctx } = context(provider);

    await expect(runTask(tailor, ctx)).rejects.toMatchObject({ kind: 'quota' });
    expect(provider.remaining()).toBe(1);
    expect(record).toHaveBeenCalledOnce();
  });

  it('logs the last try too when the retries run out', async () => {
    const slowDown = () => ({ error: new ProviderError('rate-limit', 'Slow down') });
    const { record, context: ctx } = context(gemini([slowDown(), slowDown()]), {
      retry: { attempts: 2, sleep: () => Promise.resolve(), random: () => 0 },
    });

    await expect(runTask(tailor, ctx)).rejects.toMatchObject({ kind: 'rate-limit' });
    expect(record.mock.calls.map(([entry]) => entry.outcome)).toEqual(['rate-limit', 'rate-limit']);
  });

  it('logs a request the user cancels while it runs', async () => {
    const stop = new AbortController();
    const write: Task<string> = {
      name: 'cover letter',
      needs: { strong: true },
      run: async (provider, signal) => {
        let text = '';
        for await (const event of provider.stream({ messages: [], signal })) {
          if (event.type !== 'text') continue;
          text += event.text;
          stop.abort();
        }
        return { value: text, model: 'scripted' };
      },
    };
    const { record, context: ctx } = context(gemini([{ stream: ['Dear', ' team'] }]), {
      signal: stop.signal,
    });

    await expect(runTask(write, ctx)).rejects.toMatchObject({ kind: 'cancelled' });
    expect(record.mock.calls.map(([entry]) => entry.outcome)).toEqual(['cancelled']);
  });

  it('logs nothing when the user cancels before the request goes out', async () => {
    const stop = new AbortController();
    stop.abort();
    const provider = gemini([{ text: 'never' }]);
    const { record, context: ctx } = context(provider, { signal: stop.signal });

    await expect(runTask(tailor, ctx)).rejects.toMatchObject({ kind: 'cancelled' });
    expect(provider.requests).toHaveLength(0);
    expect(record).not.toHaveBeenCalled();
  });

  it('logs a try once when the user cancels the wait before the next one', async () => {
    const stop = new AbortController();
    const provider = gemini([
      { error: new ProviderError('rate-limit', 'Slow down') },
      { text: 'never' },
    ]);
    const { record, context: ctx } = context(provider, {
      signal: stop.signal,
      // The user presses stop while fillfree waits to try again; the real wait ends at once.
      onRetry: () => {
        stop.abort();
      },
      retry: { random: () => 0 },
    });

    await expect(runTask(tailor, ctx)).rejects.toMatchObject({ kind: 'cancelled' });
    expect(provider.requests).toHaveLength(1);
    expect(record.mock.calls.map(([entry]) => entry.outcome)).toEqual(['rate-limit']);
  });

  it('says why when no connected provider can do the task, and logs nothing', async () => {
    const nano = scriptedProvider([], {
      ref: { kind: 'chrome-ai' },
      capabilities: { strong: false },
    });
    const { record, context: ctx } = context(nano);

    const error: unknown = await runTask(tailor, ctx).catch((thrown: unknown) => thrown);
    expect(error).toBeInstanceOf(NoRouteError);
    expect(error).toMatchObject({ reason: 'needs-stronger' });
    expect(record).not.toHaveBeenCalled();
  });

  it('logs each request against the application it’s for, a failed try too', async () => {
    const harbour = { address: 'https://jobs.example/harbour-pilot', title: 'Harbour Pilot' };
    const { record, context: ctx } = context(
      gemini([{ error: new ProviderError('rate-limit', 'Slow down') }, { text: 'done' }]),
      { application: harbour },
    );

    expect(await runTask(tailor, ctx)).toBe('done');
    expect(record.mock.calls.map(([entry]) => [entry.outcome, entry.application])).toEqual([
      ['rate-limit', harbour],
      ['ok', harbour],
    ]);
  });

  it('still gives the answer when the log cannot be written', async () => {
    const restore = setLogSink(() => undefined);
    const { record, context: ctx } = context(gemini([{ text: 'done' }]));
    record.mockRejectedValue(new Error('database closed'));

    expect(await runTask(tailor, ctx)).toBe('done');
    restore();
  });
});

describe('runTask, as a free allowance is used up', () => {
  // The router reads the clock, so it's set to the afternoon before the allowance comes back:
  // run on the real one, these tests would break once that midnight had passed.
  const NOW = Date.UTC(2026, 11, 2, 15);
  const MIDNIGHT_UTC = Date.UTC(2026, 11, 3);
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  const usedUp = new ProviderError('quota', "Today's free requests are used up.", {
    resetsAt: MIDNIGHT_UTC,
  });

  it('moves the task to the next free AI, asking the used-up one nothing more and a paid key nothing', async () => {
    const free = scriptedProvider([{ error: usedUp }], {
      id: FREE_CONNECTION_ID,
      ref: { kind: 'openrouter' },
    });
    const google = scriptedProvider([{ text: 'done' }], { id: 'google', ref: { kind: 'gemini' } });
    const mine = scriptedProvider([], { id: 'mine', ref: { kind: 'anthropic' } });
    const { record, context: ctx } = context(free, {
      connected: [mine, google, free],
      defaultId: FREE_CONNECTION_ID,
    });

    expect(await runTask(tailor, ctx)).toBe('done');
    expect([free.requests.length, google.requests.length, mine.requests.length]).toEqual([1, 1, 0]);
    expect(record.mock.calls.map(([{ connectionId, outcome }]) => [connectionId, outcome])).toEqual(
      [
        [FREE_CONNECTION_ID, 'quota'],
        ['google', 'ok'],
      ],
    );
  });

  describe('a light task on Chrome’s built-in AI', () => {
    const why: Task<string> = { ...tailor, name: 'why draft', needs: { inputTokens: 800 } };
    const nano = (steps: ScriptStep[]) =>
      scriptedProvider(steps, { id: 'nano', ref: { kind: 'chrome-ai' } });

    it('goes to it first, and the free AI is asked nothing', async () => {
      const onDevice = nano([{ text: 'written on this computer' }]);
      const free = scriptedProvider([], { id: FREE_CONNECTION_ID, ref: { kind: 'openrouter' } });
      const { context: ctx } = context(free, {
        connected: [free, onDevice],
        defaultId: FREE_CONNECTION_ID,
      });

      expect(await runTask(why, ctx)).toBe('written on this computer');
      expect([onDevice.requests.length, free.requests.length]).toEqual([1, 0]);
    });

    it('goes on to the next AI that can do it where it fails, as if it weren’t there', async () => {
      const onDevice = nano([
        { error: new ProviderError('unavailable', 'The model was removed.') },
      ]);
      const free = scriptedProvider([{ text: 'written by the free AI' }], {
        id: FREE_CONNECTION_ID,
        ref: { kind: 'openrouter' },
      });
      const { record, context: ctx } = context(free, {
        connected: [free, onDevice],
        defaultId: FREE_CONNECTION_ID,
      });

      expect(await runTask(why, ctx)).toBe('written by the free AI');
      expect(
        record.mock.calls.map(([{ connectionId, outcome }]) => [connectionId, outcome]),
      ).toEqual([
        ['nano', 'unavailable'],
        [FREE_CONNECTION_ID, 'ok'],
      ]);
    });

    it('stops where the person stopped it, and where nothing else can do it', async () => {
      const stopped = nano([{ error: new ProviderError('cancelled', 'Stopped by the user') }]);
      const free = scriptedProvider([], { id: FREE_CONNECTION_ID, ref: { kind: 'openrouter' } });
      const { context: ctx } = context(free, { connected: [free, stopped] });
      await expect(runTask(why, ctx)).rejects.toMatchObject({ kind: 'cancelled' });
      expect(free.requests).toHaveLength(0);

      const alone = nano([{ error: new ProviderError('unavailable', 'The model was removed.') }]);
      const { context: only } = context(alone);
      await expect(runTask(why, only)).rejects.toMatchObject({ kind: 'unavailable' });
    });
  });

  it('hands the used-up allowance back where no other free AI can take the task', async () => {
    const free = scriptedProvider([{ error: usedUp }], {
      id: FREE_CONNECTION_ID,
      ref: { kind: 'openrouter' },
    });
    const mine = scriptedProvider([], { id: 'mine', ref: { kind: 'anthropic' } });
    const { context: ctx } = context(free, {
      connected: [mine, free],
      defaultId: FREE_CONNECTION_ID,
    });

    await expect(runTask(tailor, ctx)).rejects.toBe(usedUp);
    expect(mine.requests).toHaveLength(0);
  });

  it('asks nothing of one it’s told is used up, and says when the first comes back where all are', async () => {
    const free = scriptedProvider([], { id: FREE_CONNECTION_ID, ref: { kind: 'openrouter' } });
    const google = scriptedProvider([{ text: 'done' }], { id: 'google', ref: { kind: 'gemini' } });
    const { context: ctx } = context(free, {
      connected: [google, free],
      defaultId: FREE_CONNECTION_ID,
      spent: { [FREE_CONNECTION_ID]: MIDNIGHT_UTC },
    });

    expect(await runTask(tailor, ctx)).toBe('done');
    expect(free.requests).toHaveLength(0);
    const error: unknown = await runTask(tailor, {
      ...ctx,
      spent: { [FREE_CONNECTION_ID]: MIDNIGHT_UTC, google: MIDNIGHT_UTC + 8 * 3_600_000 },
    }).catch((thrown: unknown) => thrown);
    expect(error).toBeInstanceOf(NoRouteError);
    expect(error).toMatchObject({ reason: 'all-spent', until: MIDNIGHT_UTC });
  });
});
