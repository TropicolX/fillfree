import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { ProviderError } from './errors';
import { FREE_CONNECTION_ID } from './openrouter/free-connection';
import type { ProviderKind } from './providers';
import { scriptedProvider } from './scripted-provider';
import { isFree, isSpent, watchAllowance } from './spent';

const MIDNIGHT_UTC = Date.UTC(2026, 11, 3);

const usedUp = () =>
  new ProviderError('quota', "Today's free requests are used up.", { resetsAt: MIDNIGHT_UTC });

describe('what costs the person nothing more a request', () => {
  it('is their plan, the free keys and models, and what runs on their computer, never a key of their own', () => {
    const kindOf = (kind: ProviderKind, id: string = kind) => isFree({ id, ref: { kind } });

    expect(
      (['chatgpt', 'desktop', 'gemini', 'chrome-ai', 'ollama', 'lm-studio', 'local'] as const).map(
        (kind) => kindOf(kind),
      ),
    ).toEqual([true, true, true, true, true, true, true]);
    expect(kindOf('openrouter', FREE_CONNECTION_ID)).toBe(true);
    expect(
      (['openrouter', 'openai', 'anthropic', 'compatible'] as const).map((kind) => kindOf(kind)),
    ).toEqual([false, false, false, false]);
  });
});

describe('a used-up allowance', () => {
  it('counts until it comes back, and not after', () => {
    const spent = { free: MIDNIGHT_UTC };

    expect(isSpent(spent, 'free', MIDNIGHT_UTC - 1)).toBe(true);
    expect(isSpent(spent, 'free', MIDNIGHT_UTC)).toBe(false);
    expect(isSpent(spent, 'other', 0)).toBe(false);
  });
});

describe('watching a provider’s allowance', () => {
  it('marks it spent until it comes back, as any request meets a used-up daily allowance, and passes the error on', async () => {
    const spend = vi.fn(() => Promise.resolve());
    const error = usedUp();
    const watched = watchAllowance(
      scriptedProvider([{ error }, { error }, { error }], { id: 'free' }),
      spend,
    );

    await expect(watched.text({ messages: [] })).rejects.toBe(error);
    await expect(
      watched.structured({ messages: [], name: 'answer', schema: z.string() }),
    ).rejects.toBe(error);
    await expect(Array.fromAsync(watched.stream({ messages: [] }))).rejects.toBe(error);
    expect(spend.mock.calls).toEqual([
      ['free', MIDNIGHT_UTC, undefined],
      ['free', MIDNIGHT_UTC, undefined],
      ['free', MIDNIGHT_UTC, undefined],
    ]);
  });

  it('passes on how many requests the day holds, where the provider named it as it refused', async () => {
    const spend = vi.fn(() => Promise.resolve());
    const named = new ProviderError('quota', 'Used up for today.', {
      resetsAt: MIDNIGHT_UTC,
      limit: 250,
    });
    const watched = watchAllowance(scriptedProvider([{ error: named }], { id: 'google' }), spend);

    await expect(watched.text({ messages: [] })).rejects.toBe(named);
    expect(spend.mock.calls).toEqual([['google', MIDNIGHT_UTC, 250]]);
  });

  it('marks nothing for a per-minute limit, a used-up allowance with no time it comes back, or an answer', async () => {
    const spend = vi.fn(() => Promise.resolve());
    const watched = watchAllowance(
      scriptedProvider(
        [
          { error: new ProviderError('rate-limit', 'Too many requests.') },
          { error: new ProviderError('quota', 'Your credits are used up.') },
          { text: 'done' },
        ],
        { id: 'free' },
      ),
      spend,
    );

    await expect(watched.text({ messages: [] })).rejects.toMatchObject({ kind: 'rate-limit' });
    await expect(watched.text({ messages: [] })).rejects.toMatchObject({ kind: 'quota' });
    expect((await watched.text({ messages: [] })).text).toBe('done');
    expect(spend).not.toHaveBeenCalled();
  });

  it('still passes the error on when the mark can’t be kept', async () => {
    const error = usedUp();
    const watched = watchAllowance(scriptedProvider([{ error }], { id: 'free' }), () =>
      Promise.reject(new Error('IndexedDB closed')),
    );

    await expect(watched.text({ messages: [] })).rejects.toBe(error);
  });
});
