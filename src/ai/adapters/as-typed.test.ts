import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { Provider } from '../provider';
import { anthropic } from './anthropic';
import { chatGpt } from './chatgpt';
import { gemini } from './gemini';
import { openAi } from './openai';
import { openAiCompatible } from './openai-compatible';

/* An answer in a shape told as it's typed, by every AI that types one (SPEC 3). */

const CAPABILITIES = { strong: true, structured: true, streaming: true, contextTokens: 400_000 };
const KEY = 'test-not-a-real-key';
const Fit = z.object({ score: z.number().int() });
const USED = { inputTokens: 40, outputTokens: 6 };

/** An AI, and how it sends an answer as it's typed: each piece, then how it ends. */
interface Typing {
  ai: (fetched: typeof fetch) => Provider;
  /** The events that carry `pieces`, and end the answer unless it's `cut`. */
  events: (pieces: readonly string[], cut?: 'cut') => readonly object[];
  /** What of the request asks for the shape and for it as it's typed. */
  asks: object;
  url?: string;
}

const openAiEvents: Typing['events'] = (pieces, cut) => [
  ...pieces.map((delta) => ({ type: 'response.output_text.delta', delta })),
  ...(cut
    ? []
    : [
        {
          type: 'response.completed',
          response: {
            model: 'lark-1-001',
            status: 'completed',
            output: [
              { type: 'message', content: [{ type: 'output_text', text: pieces.join('') }] },
            ],
            usage: { input_tokens: 40, output_tokens: 6 },
          },
        },
      ]),
];
const OPENAI_ASKS = { stream: true, text: { format: { type: 'json_schema', name: 'job_fit' } } };

const AIS: Readonly<Record<string, Typing>> = {
  Claude: {
    ai: (fetched) => anthropic({ id: 'a', apiKey: KEY, fetch: fetched }),
    events: (pieces, cut) => [
      {
        type: 'message_start',
        message: {
          id: 'msg_1',
          type: 'message',
          role: 'assistant',
          model: 'lark-1-001',
          content: [],
          stop_reason: null,
          stop_sequence: null,
          usage: { input_tokens: 40, output_tokens: 1 },
        },
      },
      { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
      ...pieces.map((text) => ({
        type: 'content_block_delta',
        index: 0,
        delta: { type: 'text_delta', text },
      })),
      ...(cut
        ? []
        : [
            { type: 'content_block_stop', index: 0 },
            {
              type: 'message_delta',
              delta: { stop_reason: 'end_turn', stop_sequence: null },
              usage: { output_tokens: 6 },
            },
            { type: 'message_stop' },
          ]),
    ],
    asks: {
      stream: true,
      max_tokens: 16_000,
      output_config: {
        effort: 'low',
        format: { type: 'json_schema', schema: { required: ['score'] } },
      },
    },
  },
  OpenAI: {
    ai: (fetched) =>
      openAi({ id: 'o', apiKey: KEY, model: 'lark-1', capabilities: CAPABILITIES, fetch: fetched }),
    events: openAiEvents,
    asks: OPENAI_ASKS,
  },
  ChatGPT: {
    ai: (fetched) =>
      chatGpt({
        id: 'c',
        token: () => Promise.resolve(KEY),
        model: 'lark-1',
        capabilities: CAPABILITIES,
        fetch: fetched,
      }),
    events: openAiEvents,
    asks: OPENAI_ASKS,
  },
  Gemini: {
    ai: (fetched) =>
      gemini({ id: 'g', apiKey: KEY, model: 'lark-1', capabilities: CAPABILITIES, fetch: fetched }),
    events: (pieces, cut) =>
      pieces.map((text, at) => ({
        candidates: [
          {
            content: { role: 'model', parts: [{ text }] },
            ...(cut || at < pieces.length - 1 ? {} : { finishReason: 'STOP' }),
          },
        ],
        usageMetadata: { promptTokenCount: 40, candidatesTokenCount: 6 },
        modelVersion: 'lark-1-001',
      })),
    asks: { generationConfig: { responseMimeType: 'application/json' } },
    url: ':streamGenerateContent?alt=sse',
  },
  'OpenRouter, or a server of their own': {
    ai: (fetched) =>
      openAiCompatible({
        id: 'r',
        ref: { kind: 'ollama', host: 'localhost:11434' },
        baseUrl: 'http://localhost:11434/v1',
        model: 'lark-1',
        capabilities: CAPABILITIES,
        fetch: fetched,
      }),
    events: (pieces, cut) => [
      ...pieces.map((content) => ({ model: 'lark-1-001', choices: [{ delta: { content } }] })),
      ...(cut
        ? []
        : [
            { choices: [{ delta: {}, finish_reason: 'stop' }] },
            { choices: [], usage: { prompt_tokens: 40, completion_tokens: 6 } },
          ]),
    ],
    asks: {
      stream: true,
      stream_options: { include_usage: true },
      response_format: { type: 'json_schema', json_schema: { name: 'job_fit', strict: true } },
    },
  },
};

const sentAs = (events: readonly object[]) =>
  new Response(
    events
      .map((event) => {
        const name = 'type' in event ? `event: ${String(event.type)}\n` : '';
        return `${name}data: ${JSON.stringify(event)}\n\n`;
      })
      .join(''),
    { headers: { 'content-type': 'text/event-stream' } },
  );

/** Asks for a fit, keeping what it's told as it comes and what was sent. */
async function asked(ai: Typing['ai'], response: Response) {
  const soFar: string[] = [];
  let sent: { url: string; body: unknown } | undefined;
  const provider = ai((url, init) => {
    // Every adapter sends a JSON string.
    const body: unknown = JSON.parse(typeof init?.body === 'string' ? init.body : '{}');
    sent = { url: url instanceof Request ? url.url : String(url), body };
    return Promise.resolve(response);
  });
  const answer = await provider
    .structured({
      messages: [{ role: 'user', content: 'How well does it fit?' }],
      name: 'job_fit',
      schema: Fit,
      thinking: 'off',
      onText: (text) => soFar.push(text),
    })
    .then(
      (value) => ({ ok: value }),
      (error: unknown) => ({ error }),
    );
  return { answer, soFar, sent };
}

describe.each(Object.entries(AIS))('an answer %s types', (_, { ai, events, asks, url = '' }) => {
  const PIECES = ['{"score"', ':8', '2}'];

  it('is told so far as it comes, and read at its end as any other', async () => {
    const { answer, soFar, sent } = await asked(ai, sentAs(events(PIECES)));
    expect(soFar).toEqual(['{"score"', '{"score":8', '{"score":82}']);
    expect(answer).toEqual({ ok: { value: { score: 82 }, model: 'lark-1-001', usage: USED } });
    expect(sent?.body).toMatchObject(asks);
    expect(sent?.url).toContain(url);
  });

  it('fails where it stops partway, or isn’t the shape asked for', async () => {
    const stopped = await asked(ai, sentAs(events(PIECES, 'cut')));
    expect(stopped.answer).toMatchObject({ error: { kind: 'overloaded' } });
    expect(stopped.soFar).toHaveLength(3);
    const other = await asked(ai, sentAs(events(['{"score":"high"}'])));
    expect(other.answer).toMatchObject({ error: { kind: 'invalid-output' } });
    const words = await asked(ai, sentAs(events(['It fits well.'])));
    expect(words.answer).toMatchObject({ error: { kind: 'invalid-output' } });
  });
});

it('tells all of an answer another Claude goes on with, in a block of its own', async () => {
  const { ai, events } = AIS['Claude'] ?? {};
  if (ai === undefined || events === undefined) throw new Error('No such AI.');
  const [opens, starts, first, ...rest] = events(['{"score"', ':8', '2}']);
  const at = (index: number, event: object | undefined) => ({ ...event, index });
  const { answer, soFar } = await asked(
    ai,
    sentAs([
      { ...opens },
      at(0, starts),
      at(0, first),
      { type: 'content_block_stop', index: 0 },
      {
        type: 'content_block_start',
        index: 1,
        content_block: {
          type: 'fallback',
          from: { model: 'lark-1' },
          to: { model: 'lark-8b' },
        },
      },
      { type: 'content_block_stop', index: 1 },
      at(2, starts),
      ...rest.map((event) => ('index' in event ? at(2, event) : event)),
    ]),
  );
  expect(soFar).toEqual(['{"score"', '{"score":8', '{"score":82}']);
  expect(answer).toMatchObject({ ok: { value: { score: 82 } } });
});

it('reads an answer whole from a server that sends a shape no other way', async () => {
  const { ai } = AIS['OpenRouter, or a server of their own'] ?? {};
  if (ai === undefined) throw new Error('No such AI.');
  const { answer, soFar } = await asked(
    ai,
    Response.json({
      model: 'lark-1',
      choices: [{ message: { content: '{"score":82}' } }],
      usage: { prompt_tokens: 40, completion_tokens: 6 },
    }),
  );
  expect(answer).toMatchObject({ ok: { value: { score: 82 }, usage: USED } });
  expect(soFar).toEqual([]);
});
