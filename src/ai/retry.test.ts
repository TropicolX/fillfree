import { describe, expect, it, vi } from 'vitest';
import { ProviderError } from './errors';
import { withRetry } from './retry';

const rateLimited = (retryAfterMs?: number) =>
  new ProviderError('rate-limit', '429', retryAfterMs === undefined ? {} : { retryAfterMs });

/** Records each wait instead of sleeping. */
function fakeSleep() {
  const waits: number[] = [];
  const sleep = (ms: number) => {
    waits.push(ms);
    return Promise.resolve();
  };
  return { waits, sleep };
}

describe('withRetry', () => {
  it('backs off exponentially with jitter between tries, then succeeds', async () => {
    const { waits, sleep } = fakeSleep();
    const request = vi
      .fn<(attempt: number) => Promise<string>>()
      .mockRejectedValueOnce(rateLimited())
      .mockRejectedValueOnce(rateLimited())
      .mockResolvedValue('drafted answer');
    const result = await withRetry(request, { sleep, random: () => 1, baseDelayMs: 1_000 });
    expect(result).toBe('drafted answer');
    expect(waits).toEqual([1_000, 2_000]);
    expect(request.mock.calls.map(([attempt]) => attempt)).toEqual([1, 2, 3]);
  });

  it('spreads waits with jitter between half and all of the backoff', async () => {
    const { waits, sleep } = fakeSleep();
    const request = vi.fn().mockRejectedValueOnce(rateLimited()).mockResolvedValue('ok');
    await withRetry(request, { sleep, random: () => 0, baseDelayMs: 1_000 });
    expect(waits).toEqual([500]);
  });

  it('waits as long as the provider asked when it said', async () => {
    const { waits, sleep } = fakeSleep();
    const request = vi.fn().mockRejectedValueOnce(rateLimited(7_000)).mockResolvedValue('ok');
    await withRetry(request, { sleep, random: () => 0 });
    expect(waits).toEqual([7_000]);
  });

  it('gives up at once when the provider asks for a longer wait than fillfree will make', async () => {
    const { waits, sleep } = fakeSleep();
    const request = vi.fn().mockRejectedValue(rateLimited(10 * 60_000));
    await expect(withRetry(request, { sleep, maxDelayMs: 60_000 })).rejects.toMatchObject({
      kind: 'rate-limit',
    });
    expect(waits).toEqual([]);
  });

  it('stops after the last attempt with the last error', async () => {
    const { sleep } = fakeSleep();
    const request = vi.fn().mockRejectedValue(new ProviderError('overloaded', '529'));
    await expect(withRetry(request, { sleep, attempts: 3 })).rejects.toMatchObject({
      kind: 'overloaded',
    });
    expect(request).toHaveBeenCalledTimes(3);
  });

  it('retries the failures the caller names, when repeating the request is safe', async () => {
    const offline = new ProviderError('network', 'Failed to fetch');
    const offlineOnce = () => vi.fn().mockRejectedValueOnce(offline).mockResolvedValue('ok');

    await expect(withRetry(offlineOnce(), fakeSleep())).rejects.toBe(offline);
    const request = offlineOnce();
    await expect(withRetry(request, { ...fakeSleep(), retryOn: ['network'] })).resolves.toBe('ok');
    expect(request).toHaveBeenCalledTimes(2);
  });

  it.each(['auth', 'quota', 'bad-request', 'too-large', 'refused'] as const)(
    'never retries %s, which waiting cannot fix',
    async (kind) => {
      const request = vi.fn().mockRejectedValue(new ProviderError(kind, kind));
      await expect(withRetry(request, fakeSleep())).rejects.toMatchObject({ kind });
      expect(request).toHaveBeenCalledTimes(1);
    },
  );

  it('stops waiting the moment the user cancels', async () => {
    const controller = new AbortController();
    const request = vi.fn().mockRejectedValue(rateLimited(30_000));
    const pending = withRetry(request, { signal: controller.signal });
    await vi.waitFor(() => {
      expect(request).toHaveBeenCalledTimes(1);
    });
    controller.abort();
    await expect(pending).rejects.toMatchObject({ kind: 'cancelled' });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('tells the caller before each wait', async () => {
    const onRetry = vi.fn();
    const request = vi.fn().mockRejectedValueOnce(rateLimited(2_000)).mockResolvedValue('ok');
    await withRetry(request, { ...fakeSleep(), onRetry });
    expect(onRetry).toHaveBeenCalledWith(expect.objectContaining({ attempt: 1, delayMs: 2_000 }));
  });
});
