import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { setLogSink, type LogLevel } from '../lib/logger';
import { ProviderError } from './errors';
import { failuresLogged } from './failures-logged';
import { scriptedProvider } from './scripted-provider';

let lines: { level: LogLevel; message: string; details: unknown[] }[];
let restore: () => void;

beforeEach(() => {
  lines = [];
  restore = setLogSink((level, message, details) => {
    lines.push({ level, message, details });
  });
});
afterEach(() => {
  restore();
});

const ask = { messages: [{ role: 'user' as const, content: 'Hi' }] };
const refused = new ProviderError(
  'bad-request',
  'HTTP 400: {"error":{"message":"A made-up reason the request was refused."}}',
  { status: 400, code: 'made_up_code' },
);

describe('failuresLogged', () => {
  it('writes a failed request to the console with what the provider answered', async () => {
    const provider = failuresLogged(
      scriptedProvider([{ error: refused }], { ref: { kind: 'chatgpt' } }),
    );
    const request = { ...ask, name: 'next_step', schema: z.object({ step: z.string() }) };

    await expect(provider.structured(request)).rejects.toBe(refused);

    expect(lines).toEqual([
      {
        level: 'warn',
        message: 'AI request failed: chatgpt, structured next_step, bad-request',
        details: [
          {
            message: 'HTTP 400: {"error":{"message":"A made-up reason the request was refused."}}',
            status: 400,
            code: 'made_up_code',
          },
        ],
      },
    ]);
  });

  it('writes a stream that fails, and a text request', async () => {
    const provider = failuresLogged(scriptedProvider([{ error: refused }, { error: refused }]));

    const read = async () => {
      const events = [];
      for await (const event of provider.stream(ask)) events.push(event);
      return events;
    };
    await expect(read()).rejects.toBe(refused);
    await expect(provider.text(ask)).rejects.toBe(refused);

    expect(lines.map(({ message }) => message)).toEqual([
      'AI request failed: compatible, stream, bad-request',
      'AI request failed: compatible, text, bad-request',
    ]);
  });

  it('writes nothing for an answer, or for a request the person stopped', async () => {
    const provider = failuresLogged(scriptedProvider([{ text: 'Hello' }, { text: 'unread' }]));
    const stop = new AbortController();
    stop.abort();

    await expect(provider.text(ask)).resolves.toMatchObject({ text: 'Hello' });
    await expect(provider.text({ ...ask, signal: stop.signal })).rejects.toMatchObject({
      kind: 'cancelled',
    });

    expect(lines).toEqual([]);
  });

  it('keeps the provider it wraps: its id, its name and what it can do', () => {
    const inner = scriptedProvider([], { id: 'work', ref: { kind: 'openai', label: 'Work' } });
    const provider = failuresLogged(inner);

    expect(provider.id).toBe('work');
    expect(provider.ref).toEqual({ kind: 'openai', label: 'Work' });
    expect(provider.capabilities).toEqual(inner.capabilities);
    expect('search' in provider).toBe(false);
  });
});
