import { describe, expect, it } from 'vitest';
import { parseSse, type SseEvent } from './sse';

/** A stream that delivers `text` in the given pieces, as a network might. */
function streamOf(pieces: readonly string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const piece of pieces) controller.enqueue(encoder.encode(piece));
      controller.close();
    },
  });
}

async function read(pieces: readonly string[]): Promise<SseEvent[]> {
  const events: SseEvent[] = [];
  for await (const event of parseSse(streamOf(pieces))) events.push(event);
  return events;
}

const STREAM = [
  ': keep-alive',
  'event: delta',
  'id: 7',
  'data: {"text":"why "}',
  '',
  'data: line one',
  'data: line two',
  '',
  'data:[DONE]',
  '',
  '',
].join('\r\n');

const EXPECTED: SseEvent[] = [
  { event: 'delta', data: '{"text":"why "}', id: '7' },
  { event: 'message', data: 'line one\nline two', id: '7' },
  { event: 'message', data: '[DONE]', id: '7' },
];

describe('parseSse', () => {
  it('reads events, fields, comments and multi-line data', async () => {
    expect(await read([STREAM])).toEqual(EXPECTED);
  });

  it('gives the same events however the bytes are split, CRLFs included', async () => {
    for (let cut = 1; cut < STREAM.length; cut++) {
      expect(await read([STREAM.slice(0, cut), STREAM.slice(cut)]), `cut at ${cut}`).toEqual(
        EXPECTED,
      );
    }
    // One character per chunk (the stream is ASCII; bytes split inside a character are tested below).
    const characters = Array.from({ length: STREAM.length }, (_, index) => STREAM.charAt(index));
    expect(await read(characters)).toEqual(EXPECTED);
  });

  it('accepts LF and lone CR line endings', async () => {
    expect(await read(['data: a\n\ndata: b\r\r'])).toEqual([
      { event: 'message', data: 'a', id: undefined },
      { event: 'message', data: 'b', id: undefined },
    ]);
  });

  it('keeps multi-byte characters whole when a chunk splits them', async () => {
    const bytes = new TextEncoder().encode('data: Łukasz ✓\n\n');
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const byte of bytes) controller.enqueue(new Uint8Array([byte]));
        controller.close();
      },
    });
    const events: SseEvent[] = [];
    for await (const event of parseSse(stream)) events.push(event);
    expect(events).toEqual([{ event: 'message', data: 'Łukasz ✓', id: undefined }]);
  });

  it('drops an event the stream ends in the middle of', async () => {
    expect(await read(['data: done\n\ndata: cut off'])).toEqual([
      { event: 'message', data: 'done', id: undefined },
    ]);
  });

  /** A stream that stays open after `text`, as a model still writing does, and notes a cancel. */
  function openStream(text: string) {
    const seen = { cancelled: false };
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(text));
      },
      cancel() {
        seen.cancelled = true;
      },
    });
    return { stream, seen };
  }

  it('cancels the rest of the stream when the reader stops early', async () => {
    const { stream, seen } = openStream('data: first\n\ndata: second\n\n');
    for await (const event of parseSse(stream)) {
      expect(event.data).toBe('first');
      break;
    }
    expect(seen.cancelled).toBe(true);
  });

  it('cancels the rest of the stream when the reader fails', async () => {
    const { stream, seen } = openStream('data: first\n\n');
    const reading = (async () => {
      for await (const event of parseSse(stream)) throw new Error(`cannot use ${event.data}`);
    })();
    await expect(reading).rejects.toThrow('cannot use first');
    expect(seen.cancelled).toBe(true);
  });

  it('leaves a stream that ended by itself alone', async () => {
    let cancelled = false;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('data: all\n\n'));
        controller.close();
      },
      cancel() {
        cancelled = true;
      },
    });
    for await (const event of parseSse(stream)) expect(event.data).toBe('all');
    expect(cancelled).toBe(false);
  });
});
