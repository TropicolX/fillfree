import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { setLogSink } from '../lib/logger';
import { ProviderError } from './errors';
import { logged } from './logged';
import { scriptedProvider } from './scripted-provider';
import type { UsageLog } from './usage-log';

/* A provider whose requests go in the usage log, with a scripted model and a stand-in log. */

const NORTHWIND = {
  address: 'https://job-boards.greenhouse.io/northwind/jobs/4417702',
  title: 'Fleet Planner at Northwind',
};

function logOf() {
  const record = vi.fn<UsageLog['record']>(() => Promise.resolve());
  return { record };
}

describe('a logged provider', () => {
  it('logs each request, answered or not, under its task and the application it was for then', async () => {
    const log = logOf();
    const working: { on?: typeof NORTHWIND } = {};
    const provider = logged(
      scriptedProvider(
        [
          { value: 'next', usage: { inputTokens: 900, outputTokens: 40 } },
          { error: new ProviderError('rate-limit', 'Too many requests.') },
        ],
        { id: 'google', ref: { kind: 'gemini' } },
      ),
      log,
      'apply',
      () => working.on,
    );
    const ask = { messages: [], name: 'next_step', schema: z.string() };

    await provider.structured(ask);
    working.on = NORTHWIND;
    await expect(provider.structured(ask)).rejects.toMatchObject({ kind: 'rate-limit' });

    expect(log.record.mock.calls.map(([entry]) => entry)).toEqual([
      {
        connectionId: 'google',
        kind: 'gemini',
        task: 'apply',
        model: 'scripted',
        inputTokens: 900,
        outputTokens: 40,
        outcome: 'ok',
      },
      {
        connectionId: 'google',
        kind: 'gemini',
        task: 'apply',
        model: '',
        inputTokens: 0,
        outputTokens: 0,
        outcome: 'rate-limit',
        application: NORTHWIND,
      },
    ]);
  });

  it('logs a stream once it’s done, and keeps what it was asked as it was', async () => {
    const log = logOf();
    const inner = scriptedProvider([{ stream: ['Room ', 'to grow.'] }], { id: 'free' });
    const provider = logged(inner, log, 'write what they want next');

    const events = await Array.fromAsync(provider.stream({ messages: [] }));

    expect(events.map((event) => event.type)).toEqual(['text', 'text', 'done']);
    expect(log.record.mock.calls.map(([{ outcome, model }]) => [outcome, model])).toEqual([
      ['ok', 'scripted'],
    ]);
    expect([provider.id, provider.ref, provider.capabilities]).toEqual([
      inner.id,
      inner.ref,
      inner.capabilities,
    ]);
  });

  it('still gives the answer where the log can’t be written or the application can’t be named', async () => {
    const restore = setLogSink(() => undefined);
    const log = logOf();
    log.record.mockRejectedValue(new Error('IndexedDB closed'));
    const provider = logged(scriptedProvider([{ text: 'done' }]), log, 'apply', () => {
      throw new TypeError('Invalid URL');
    });

    expect((await provider.text({ messages: [] })).text).toBe('done');
    expect(log.record).toHaveBeenCalledOnce();
    restore();
  });
});
