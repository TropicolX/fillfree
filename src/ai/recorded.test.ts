import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { ProviderError } from './errors';
import type { Provider, StructuredAnswer, StructuredRequest } from './provider';
import { recording, replaying, type Recorded } from './recorded';
import { scriptedProvider } from './scripted-provider';

const FIT = z.object({ score: z.number().int() });

const asked = (content: string, maxOutputTokens?: number) => ({
  messages: [
    { role: 'system' as const, content: 'Score the fit.' },
    { role: 'user' as const, content },
  ],
  name: 'job_fit',
  schema: FIT,
  ...(maxOutputTokens === undefined ? {} : { maxOutputTokens }),
});

/** A live run of two structured requests and a text one, kept. */
async function recorded(): Promise<readonly Recorded[]> {
  const live = recording(
    scriptedProvider([
      { value: { score: 82 }, usage: { inputTokens: 120, outputTokens: 8 } },
      { value: { score: 40 } },
      { text: 'Fair.' },
    ]),
  );
  await live.structured(asked('A deckhand, for a ferry job.'));
  await live.structured(asked('A deckhand, for a bank job.'));
  await live.text({ messages: [{ role: 'user', content: 'In a word?' }] });
  return live.recorded;
}

describe('a recording', () => {
  it('passes each request on, and keeps what came back by a hash of what was sent', async () => {
    const live = recording(scriptedProvider([{ value: { score: 82 } }]));

    expect((await live.structured(asked('A deckhand.'))).value).toEqual({ score: 82 });
    const [kept, ...more] = live.recorded;
    expect(more).toEqual([]);
    expect(kept?.sent).toMatch(/^[0-9a-f]{64}$/);
    expect(kept?.shape).toMatch(/^[0-9a-f]{64}$/);
    expect({ ...kept, sent: '', shape: '' }).toEqual({
      sent: '',
      name: 'job_fit',
      shape: '',
      value: { score: 82 },
      model: 'scripted',
    });
  });

  it('keeps no words of what was sent', async () => {
    expect(JSON.stringify(await recorded())).not.toMatch(/deckhand|Score the fit|In a word/);
  });

  it('knows a request by its messages, its kind and its cap on the answer', async () => {
    const live = recording(
      scriptedProvider([{ value: { score: 1 } }, { value: { score: 1 } }, { value: { score: 1 } }]),
    );
    await live.structured(asked('A deckhand.'));
    await live.structured(asked('A deckhand.', 500));
    await live.structured({ ...asked('A deckhand.'), name: 'other' });

    expect(new Set(live.recorded.map(({ sent }) => sent)).size).toBe(3);
  });

  it('keeps nothing of a request that failed, as a replay sends it once', async () => {
    const live = recording(
      scriptedProvider([
        { error: new ProviderError('rate-limit', 'Slow down') },
        { value: { score: 82 } },
      ]),
    );
    await expect(live.structured(asked('A deckhand.'))).rejects.toMatchObject({
      kind: 'rate-limit',
    });
    await live.structured(asked('A deckhand.'));

    expect(live.recorded.map(({ value }) => value)).toEqual([{ score: 82 }]);
  });

  it('gives an answer kept before again, to a request sent the same way, and asks the rest', async () => {
    const kept = await recorded();
    const provider = scriptedProvider([{ value: { score: 7 } }]);
    const live = recording(provider, kept);

    expect((await live.structured(asked('A deckhand, for a bank job.'))).value).toEqual({
      score: 40,
    });
    expect((await live.text({ messages: [{ role: 'user', content: 'In a word?' }] })).text).toBe(
      'Fair.',
    );
    expect((await live.structured(asked('A deckhand, for a café job.'))).value).toEqual({
      score: 7,
    });
    expect(provider.requests).toHaveLength(1);
    expect(live.recorded.map(({ value, text }) => value ?? text)).toEqual([
      { score: 40 },
      'Fair.',
      { score: 7 },
    ]);
  });

  it('gives each answer kept before once, and asks again for one that no longer fits', async () => {
    const kept = await recorded();
    const provider = scriptedProvider([{ value: { score: 9 } }, { value: { level: 'high' } }]);
    const live = recording(provider, kept);

    await live.structured(asked('A deckhand, for a bank job.'));
    expect((await live.structured(asked('A deckhand, for a bank job.'))).value).toEqual({
      score: 9,
    });
    const shape = {
      ...asked('A deckhand, for a ferry job.'),
      schema: z.object({ level: z.string() }),
    };
    expect((await live.structured(shape)).value).toEqual({ level: 'high' });
    expect(provider.requests).toHaveLength(2);
  });

  it('asks again where the shape asked for changed, or a kept answer has none', async () => {
    const kept = await recorded();
    const provider = scriptedProvider([{ value: { score: 5 } }, { value: { score: 6 } }]);
    // The first kept with no shape, as a recording from before shapes were kept.
    const live = recording(
      provider,
      kept.slice(0, 2).map((step, at) => (at === 0 ? { ...step, shape: undefined } : step)),
    );
    const described = {
      ...asked('A deckhand, for a bank job.'),
      schema: FIT.describe('Out of 100'),
    };

    expect((await live.structured(asked('A deckhand, for a ferry job.'))).value).toEqual({
      score: 5,
    });
    expect((await live.structured(described)).value).toEqual({ score: 6 });
    expect(provider.requests).toHaveLength(2);
  });

  it('keeps no streams: one fails when it’s read', async () => {
    const stream = recording(scriptedProvider([])).stream({ messages: [] });

    await expect(stream[Symbol.asyncIterator]().next()).rejects.toMatchObject({
      kind: 'unavailable',
    });
  });
});

describe('a replay', () => {
  it('answers the requests recorded, as they came back, with nothing left', async () => {
    const replay = replaying(await recorded());

    expect(await replay.structured(asked('A deckhand, for a ferry job.'))).toEqual({
      value: { score: 82 },
      model: 'scripted',
      usage: { inputTokens: 120, outputTokens: 8 },
    });
    expect((await replay.structured(asked('A deckhand, for a bank job.'))).value).toEqual({
      score: 40,
    });
    expect((await replay.text({ messages: [{ role: 'user', content: 'In a word?' }] })).text).toBe(
      'Fair.',
    );
    expect(replay.problems).toEqual([]);
    expect(replay.remaining()).toBe(0);
  });

  it('answers requests sent at once, whichever came back first live', async () => {
    // Live, the bank job's answer comes back before the ferry job's, though asked second.
    const waiting = new Map<string, () => void>();
    const slow: Provider = {
      ...scriptedProvider([]),
      structured: <T>(request: StructuredRequest<T>) =>
        new Promise<StructuredAnswer<T>>((resolve) => {
          const words = request.messages[1]?.content ?? '';
          const value = request.schema.parse({ score: words.length });
          waiting.set(words, () => {
            resolve({ value, model: 'slow' });
          });
        }),
    };
    const live = recording(slow);
    const ferry = 'A deckhand, for a ferry job.';
    const bank = 'A deckhand, for a bank job.';
    const both = Promise.all([live.structured(asked(ferry)), live.structured(asked(bank))]);
    await vi.waitFor(() => {
      expect(waiting.size).toBe(2);
    });
    waiting.get(bank)?.();
    waiting.get(ferry)?.();
    await both;
    expect(live.recorded.map(({ value }) => value)).toEqual([
      { score: bank.length },
      { score: ferry.length },
    ]);

    const replay = replaying(live.recorded);
    expect((await replay.structured(asked(ferry))).value).toEqual({ score: ferry.length });
    expect((await replay.structured(asked(bank))).value).toEqual({ score: bank.length });
    expect(replay.problems).toEqual([]);
    expect(replay.remaining()).toBe(0);
  });

  it('gives each answer once: a request sent once more than recorded fails', async () => {
    const replay = replaying(await recorded());
    await replay.text({ messages: [{ role: 'user', content: 'In a word?' }] });

    await expect(
      replay.text({ messages: [{ role: 'user', content: 'In a word?' }] }),
    ).rejects.toMatchObject({ kind: 'invalid-output' });
    expect(replay.problems).toEqual(['Request 2 (text) wasn’t recorded: record again.']);
  });

  it('answers what was recorded once it’s been kept as JSON and read back', async () => {
    const replay = replaying(JSON.parse(JSON.stringify(await recorded())) as Recorded[]);

    expect((await replay.structured(asked('A deckhand, for a ferry job.'))).value).toEqual({
      score: 82,
    });
  });

  it('fails a request sent otherwise than recorded, and says so', async () => {
    const replay = replaying(await recorded());

    await expect(replay.structured(asked('A deckhand, for a ship job.'))).rejects.toMatchObject({
      kind: 'invalid-output',
    });
    expect(replay.problems).toEqual(['Request 1 (job_fit) wasn’t recorded: record again.']);
    expect(replay.remaining()).toBe(3);
  });

  it('fails a request past the end of the recording, and says so', async () => {
    const replay = replaying([]);

    await expect(replay.text({ messages: [{ role: 'user', content: 'More?' }] })).rejects.toThrow();
    expect(replay.problems).toEqual(['Request 1 (text) wasn’t recorded: record again.']);
  });

  it('fails an answer that no longer fits the shape asked for, and says so', async () => {
    const replay = replaying(await recorded());
    const stricter = {
      ...asked('A deckhand, for a ferry job.'),
      schema: z.object({ fit: z.string() }),
    };

    await expect(replay.structured(stricter)).rejects.toMatchObject({ kind: 'invalid-output' });
    expect(replay.problems).toEqual(['The answer recorded for job_fit doesn’t fit its shape now.']);
  });
});
