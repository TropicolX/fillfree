import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { ProviderError } from './errors';
import type { StreamEvent } from './provider';
import { scriptedProvider } from './scripted-provider';

const ask = (content: string, signal?: AbortSignal) => ({
  messages: [{ role: 'user' as const, content }],
  signal,
});

const FIT = z.object({ score: z.number().int().min(0).max(100) });

async function collect(events: AsyncIterable<StreamEvent>) {
  const seen: StreamEvent[] = [];
  for await (const event of events) seen.push(event);
  return seen;
}

describe('the scripted provider', () => {
  it('answers in script order and records what it was asked', async () => {
    const provider = scriptedProvider([{ text: 'first' }, { text: 'second' }]);

    expect((await provider.text(ask('one'))).text).toBe('first');
    expect((await provider.text(ask('two'))).text).toBe('second');
    expect(provider.requests.map((request) => request.messages[0]?.content)).toEqual([
      'one',
      'two',
    ]);
    expect(provider.remaining()).toBe(0);
  });

  it("checks structured answers against the request's schema, as a real adapter does", async () => {
    const provider = scriptedProvider([{ value: { score: 82 } }, { value: { score: 'high' } }]);
    const request = { ...ask('fit'), name: 'job_fit', schema: FIT };

    expect((await provider.structured(request)).value).toEqual({ score: 82 });
    await expect(provider.structured(request)).rejects.toMatchObject({ kind: 'invalid-output' });
  });

  it('streams text in pieces, then says it is done', async () => {
    const usage = { inputTokens: 120, outputTokens: 9 };
    const provider = scriptedProvider([{ stream: ['why ', 'Parcel?'], usage }]);

    expect(await collect(provider.stream(ask('draft')))).toEqual([
      { type: 'text', text: 'why ' },
      { type: 'text', text: 'Parcel?' },
      { type: 'done', model: 'scripted', usage },
    ]);
  });

  it('fails the way the script says', async () => {
    const limited = new ProviderError('rate-limit', 'Too many requests', { retryAfterMs: 2_000 });
    const provider = scriptedProvider([{ error: limited }]);

    await expect(provider.text(ask('one'))).rejects.toBe(limited);
  });

  it('fails a cancelled request as cancelled, before or during a stream', async () => {
    const stopped = new AbortController();
    stopped.abort();
    const provider = scriptedProvider([{ text: 'unused' }, { stream: ['a', 'b', 'c'] }]);

    await expect(provider.text(ask('one', stopped.signal))).rejects.toMatchObject({
      kind: 'cancelled',
    });
    expect(provider.remaining()).toBe(2);

    const stop = new AbortController();
    await provider.text(ask('one'));
    const seen: StreamEvent[] = [];
    const reading = (async () => {
      for await (const event of provider.stream(ask('draft', stop.signal))) {
        seen.push(event);
        stop.abort();
      }
    })();
    await expect(reading).rejects.toMatchObject({ kind: 'cancelled' });
    expect(seen).toEqual([{ type: 'text', text: 'a' }]);
  });

  it('says plainly when a test asks for more than it scripted, or the wrong kind', async () => {
    const provider = scriptedProvider([{ text: 'only' }]);

    await expect(
      provider.structured({ ...ask('fit'), name: 'job_fit', schema: FIT }),
    ).rejects.toThrow("Answer 1 in the script isn't a value answer.");
    await expect(provider.text(ask('more'))).rejects.toThrow(
      'The script ran out: answer 2 was asked for.',
    );
  });
});
