import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import type { Ask } from '../../../helper/hub';
import { DEFAULT_CAPABILITIES } from '../connections';
import { toProviderError } from '../errors';
import type { Message } from '../provider';
import { desktopClaude } from './claude';
import type { Asked } from './door';

const USER: Message[] = [{ role: 'user', content: 'Why the lighthouse?' }];
const open = (standing: 'waiting' | 'writing' | 'between' | 'stopped' | 'away'): Asked => ({
  is: 'open',
  standing,
});

/** Claude at a door that says these, in order, and the last from then on; each ask takes its time. */
function claudeAt(...says: Asked[]) {
  const asks: { ask: Ask; within: number }[] = [];
  const cancelled: string[] = [];
  let time = 0;
  const claude = desktopClaude({
    id: 'desktop',
    capabilities: DEFAULT_CAPABILITIES.desktop,
    door: {
      ask: (ask, within) => {
        asks.push({ ask, within });
        const said = says.length > 1 ? says.shift() : says[0];
        if (said?.is === 'open') time += within;
        return Promise.resolve(said ?? { is: 'closed' });
      },
      cancel: (id) => Promise.resolve(void cancelled.push(id)),
    },
    wait: (ms) => Promise.resolve((time += ms)),
    now: () => time,
  });
  return { claude, asks, cancelled, time: () => time };
}
const failed = (trying: Promise<unknown>) =>
  trying.then(
    () => undefined,
    (error: unknown) => {
      const { kind, details } = toProviderError(error);
      return [kind, details.code];
    },
  );

describe('a request', () => {
  it('is the same question at the door till it’s answered, however long Claude takes', async () => {
    const { claude, asks, cancelled } = claudeAt(
      ...[open('waiting'), open('writing'), open('between'), open('writing')],
      { is: 'answered', text: 'For the view.' },
    );
    expect(await claude.text({ messages: USER })).toEqual({
      text: 'For the view.',
      model: 'Claude Sonnet',
    });
    expect(new Set(asks.map(({ ask }) => ask.id)).size).toBe(1);
    expect(asks.map(({ within }) => within)).toEqual([1500, 20_000, 20_000, 20_000, 20_000]);
    expect(cancelled).toEqual([]);
  });

  it('is written as one text: what fillfree asks for, then what it’s about, turn by turn', async () => {
    const { claude, asks } = claudeAt({ is: 'answered', text: 'Yes.' });
    await claude.text({ messages: [{ role: 'system', content: 'Be plain.' }, ...USER] });
    expect(asks[0]?.ask.text).toBe('Be plain.\n\nWhy the lighthouse?');
    await claude.text({
      messages: [
        ...USER,
        { role: 'assistant', content: 'The view.' },
        { role: 'user', content: 'Say more.' },
      ],
    });
    expect(asks[1]?.ask.text).toBe(
      'They said:\nWhy the lighthouse?\n\nYou answered:\nThe view.\n\nThey said:\nSay more.',
    );
    expect(asks[1]?.ask.id).not.toBe(asks[0]?.ask.id);
  });

  it('asks for a shape by its schema, and checks what comes', async () => {
    const request = {
      messages: USER,
      name: 'fit',
      schema: z.object({ score: z.number().max(10) }),
    };
    const good = claudeAt({ is: 'answered', value: { score: 7 } });
    expect((await good.claude.structured(request)).value).toEqual({ score: 7 });
    expect(good.asks[0]?.ask.schema).toMatchObject({ properties: { score: { type: 'number' } } });
    const { claude } = claudeAt({ is: 'answered', value: { score: 70 } });
    expect(await failed(claude.structured(request))).toEqual(['invalid-output', undefined]);
  });

  it('is streamed all at once', async () => {
    const { claude } = claudeAt({ is: 'answered', text: 'For the view.' });
    const events = [];
    for await (const event of claude.stream({ messages: USER })) events.push(event);
    expect(events).toEqual([
      { type: 'text', text: 'For the view.' },
      { type: 'done', model: 'Claude Sonnet' },
    ]);
  });
});

describe('a request nobody answers', () => {
  it.each([
    [{ is: 'closed' } as const, 'closed'],
    [open('away'), 'away'],
    [open('stopped'), 'stopped'],
  ])('fails after some seconds of %o, and is let go at the door', async (says, code) => {
    const { claude, asks, cancelled, time } = claudeAt(says);
    expect(await failed(claude.text({ messages: USER }))).toEqual(['unavailable', code]);
    expect(time()).toBeGreaterThan(8000);
    expect(time()).toBeLessThan(12_000);
    expect(cancelled).toEqual([asks[0]?.ask.id]);
  });

  it('goes on where somebody’s there again in time, as when another copy takes the door', async () => {
    const closed = { is: 'closed' } as const;
    const { claude } = claudeAt(
      ...[open('writing'), ...Array<Asked>(10).fill(closed), open('waiting')],
      ...Array<Asked>(10).fill(closed),
      { is: 'answered', text: 'Yes.' },
    );
    expect((await claude.text({ messages: USER })).text).toBe('Yes.');
  });

  it('fails at once where fillfree was turned off in Claude, or is too old there', async () => {
    const refused = claudeAt({ is: 'refused' });
    expect(await failed(refused.claude.text({ messages: USER }))).toEqual(['auth', 'refused']);
    const older = claudeAt({ is: 'older' });
    expect(await failed(older.claude.text({ messages: USER }))).toEqual(['unavailable', 'older']);
    expect([refused.time(), older.time()]).toEqual([0, 0]);
  });

  it('isn’t tried again by itself where Claude passed over it twice, and says which it was', async () => {
    const passed = claudeAt({ is: 'failed', why: 'unanswered' });
    expect(await failed(passed.claude.text({ messages: USER }))).toEqual([
      'unavailable',
      'passed-over',
    ]);
    const shape = claudeAt({ is: 'failed', why: 'shape' });
    expect(await failed(shape.claude.text({ messages: USER }))).toEqual([
      'invalid-output',
      undefined,
    ]);
  });
});

it.each<Asked>([{ is: 'closed' }, { is: 'answered', text: 'For the view.' }])(
  'stopped by the person, is over at the door too, where it just said %o',
  async (says) => {
    const stop = new AbortController();
    const cancel = vi.fn(() => Promise.resolve());
    const claude = desktopClaude({
      id: 'desktop',
      capabilities: DEFAULT_CAPABILITIES.desktop,
      door: {
        ask: () => {
          stop.abort();
          return Promise.resolve(says);
        },
        cancel,
      },
    });
    expect(await failed(claude.text({ messages: USER, signal: stop.signal }))).toEqual([
      'cancelled',
      undefined,
    ]);
    expect(cancel).toHaveBeenCalledOnce();
  },
);
