import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { ProviderError } from './errors';
import { movingOn } from './moving';
import { FREE_CONNECTION_ID } from './openrouter/free-connection';
import type { ProviderKind } from './providers';
import { scriptedProvider, type ScriptStep } from './scripted-provider';

const MIDNIGHT_UTC = Date.UTC(2099, 0, 1);
const usedUp = new ProviderError('quota', "Today's free requests are used up.", {
  resetsAt: MIDNIGHT_UTC,
});
const ai = (id: string, kind: ProviderKind, steps: ScriptStep[] = []) =>
  scriptedProvider(steps, { id, ref: { kind } });
const ask = { messages: [], name: 'next_step', schema: z.string() };
const STRONG = { strong: true, structured: true };

describe('the AI for a run of many requests', () => {
  it('asks a request that meets a used-up allowance again of the next free AI, tells of the move, and stays there', async () => {
    const free = ai(FREE_CONNECTION_ID, 'openrouter', [{ error: usedUp }]);
    const google = ai('google', 'gemini', [{ value: 'first' }, { value: 'second' }]);
    const mine = ai('mine', 'anthropic');
    const moved = vi.fn();
    const routed = movingOn(
      STRONG,
      { connected: [mine, google, free], defaultId: FREE_CONNECTION_ID, spent: {} },
      moved,
    );
    if (!routed.ok) throw new Error(routed.reason);
    const { provider } = routed;

    expect(provider.id).toBe(FREE_CONNECTION_ID);
    expect((await provider.structured(ask)).value).toBe('first');
    expect((await provider.structured(ask)).value).toBe('second');
    expect(provider.id).toBe('google');
    expect(moved.mock.calls).toEqual([[google, free, MIDNIGHT_UTC]]);
    expect([free.requests.length, google.requests.length, mine.requests.length]).toEqual([1, 2, 0]);
  });

  it('hands the refusal back where no free AI is left, and asks a paid key nothing', async () => {
    const free = ai(FREE_CONNECTION_ID, 'openrouter', [{ error: usedUp }]);
    const mine = ai('mine', 'anthropic');
    const moved = vi.fn();
    const routed = movingOn(
      STRONG,
      { connected: [mine, free], defaultId: FREE_CONNECTION_ID, spent: {} },
      moved,
    );
    if (!routed.ok) throw new Error(routed.reason);

    await expect(routed.provider.structured(ask)).rejects.toBe(usedUp);
    expect(mine.requests).toHaveLength(0);
    expect(moved).not.toHaveBeenCalled();
  });

  it('starts on none where the ones they have are signed out, and says so', () => {
    expect(movingOn(STRONG, { connected: [], areSignedOut: true, spent: {} })).toEqual({
      ok: false,
      reason: 'signed-out',
    });
  });

  it('moves on for a used-up allowance only, not a per-minute limit or another failure', async () => {
    const tooMany = new ProviderError('rate-limit', 'Too many requests.');
    const free = ai(FREE_CONNECTION_ID, 'openrouter', [{ error: tooMany }]);
    const google = ai('google', 'gemini');
    const routed = movingOn(STRONG, {
      connected: [google, free],
      defaultId: FREE_CONNECTION_ID,
      spent: {},
    });
    if (!routed.ok) throw new Error(routed.reason);

    await expect(routed.provider.structured(ask)).rejects.toBe(tooMany);
    expect(google.requests).toHaveLength(0);
  });

  it('starts on the stand-in where the one it would use is out already, saying which, or says why there’s none', () => {
    const free = ai(FREE_CONNECTION_ID, 'openrouter');
    const google = ai('google', 'gemini');
    const spent = { [FREE_CONNECTION_ID]: MIDNIGHT_UTC };

    const moved = vi.fn();
    const routed = movingOn(
      STRONG,
      { connected: [google, free], defaultId: FREE_CONNECTION_ID, spent },
      moved,
    );
    expect(routed.ok && [routed.provider.id, routed.instead?.id]).toEqual([
      'google',
      FREE_CONNECTION_ID,
    ]);
    expect(moved.mock.calls).toEqual([[google, free, MIDNIGHT_UTC]]);
    expect(
      movingOn(STRONG, {
        connected: [google, free],
        defaultId: FREE_CONNECTION_ID,
        spent: { ...spent, google: MIDNIGHT_UTC + 1 },
      }),
    ).toEqual({ ok: false, reason: 'all-spent', until: MIDNIGHT_UTC });
  });
});
