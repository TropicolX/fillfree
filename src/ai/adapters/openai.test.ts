import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { StreamEvent } from '../provider';
import { openAi } from './openai';

const KEY = 'sk-test-not-a-real-key';

interface Sent {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

/** A fetch that records each request and answers with the next response, as OpenAI would. */
function api(...responses: (Response | Error)[]) {
  const sent: Sent[] = [];
  const fakeFetch: typeof fetch = (input, init) => {
    sent.push({
      url: typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
      headers: Object.fromEntries(new Headers(init?.headers).entries()),
      // The adapter always sends a JSON string.
      body: JSON.parse(typeof init?.body === 'string' ? init.body : '{}') as Record<
        string,
        unknown
      >,
    });
    const next = responses.shift();
    if (!next) return Promise.reject(new Error('no response scripted'));
    return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
  };
  return { sent, fakeFetch };
}

const json = (body: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' }, ...init });

/** A response as the Responses API returns it, with the given output parts. */
const response = (parts: object[], extra: Record<string, unknown> = {}) => ({
  id: 'resp_1',
  object: 'response',
  model: 'gpt-test',
  status: 'completed',
  output: [{ type: 'message', role: 'assistant', content: parts }],
  error: null,
  incomplete_details: null,
  usage: { input_tokens: 40, output_tokens: 6, total_tokens: 46 },
  ...extra,
});
const said = (text: string) => ({ type: 'output_text', text, annotations: [] });

const openai = (fakeFetch: typeof fetch) =>
  openAi({
    id: 'openai',
    apiKey: KEY,
    model: 'gpt-test',
    capabilities: { strong: true, structured: true, streaming: true, contextTokens: 400_000 },
    fetch: fakeFetch,
  });

const ask = (signal?: AbortSignal) => ({
  messages: [
    { role: 'system' as const, content: 'You write short notes.' },
    { role: 'user' as const, content: 'Hi' },
  ],
  signal,
});

/** Streams the given events, keeping what arrived before a failure. */
function readStream(events: object[]) {
  const body = events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('');
  const { fakeFetch } = api(new Response(body));
  const seen: StreamEvent[] = [];
  const reading = (async () => {
    for await (const event of openai(fakeFetch).stream(ask())) seen.push(event);
  })();
  return { seen, reading };
}
const delta = (text: string) => ({ type: 'response.output_text.delta', delta: text });

describe('the OpenAI adapter', () => {
  it('sends the chat to the Responses API, stores nothing, and reads the answer', async () => {
    const { sent, fakeFetch } = api(json(response([said('Hello.')])));

    const answer = await openai(fakeFetch).text(ask());

    expect(answer).toEqual({
      text: 'Hello.',
      model: 'gpt-test',
      usage: { inputTokens: 40, outputTokens: 6 },
    });
    expect(sent[0]?.url).toBe('https://api.openai.com/v1/responses');
    expect(sent[0]?.headers['authorization']).toBe(`Bearer ${KEY}`);
    expect(sent[0]?.body).toEqual({
      model: 'gpt-test',
      instructions: 'You write short notes.',
      input: [{ role: 'user', content: 'Hi' }],
      store: false,
    });
  });

  it('asks for a strict JSON schema and checks the answer against it', async () => {
    const Fit = z.object({ score: z.number().int(), gaps: z.array(z.string()) });
    const { sent, fakeFetch } = api(
      json(response([said('{"score":82,"gaps":["Kotlin"]}')])),
      json(response([said('{"score":"high","gaps":[]}')])),
    );
    const request = { ...ask(), name: 'job_fit', schema: Fit };

    expect((await openai(fakeFetch).structured(request)).value).toEqual({
      score: 82,
      gaps: ['Kotlin'],
    });
    expect(sent[0]?.body['text']).toMatchObject({
      format: { type: 'json_schema', name: 'job_fit', strict: true },
    });
    expect(JSON.stringify(sent[0]?.body['text'])).not.toContain('$schema');
    await expect(openai(fakeFetch).structured(request)).rejects.toMatchObject({
      kind: 'invalid-output',
    });
  });

  it.each([
    ['refused', response([{ type: 'refusal', refusal: 'I can’t help with that.' }])],
    [
      'refused',
      response([said('Dear')], {
        status: 'incomplete',
        incomplete_details: { reason: 'content_filter' },
      }),
    ],
    [
      'invalid-output',
      response([said('Dear')], {
        status: 'incomplete',
        incomplete_details: { reason: 'max_output_tokens' },
      }),
    ],
    [
      'rate-limit',
      response([], {
        status: 'failed',
        error: { code: 'rate_limit_exceeded', message: 'Slow down' },
      }),
    ],
    [
      'overloaded',
      response([], { status: 'failed', error: { code: 'server_error', message: 'Oops' } }),
    ],
  ])('fails an answer that did not finish whole as %s (case %#)', async (kind, body) => {
    const { fakeFetch } = api(json(body));
    await expect(openai(fakeFetch).text(ask())).rejects.toMatchObject({ kind });
  });

  it('sends a union as anyOf, which strict schemas take, not oneOf', async () => {
    const Step = z.object({
      step: z.discriminatedUnion('action', [
        z.object({ action: z.literal('click'), id: z.string() }),
        z.object({ action: z.literal('stop'), reason: z.string() }),
      ]),
    });
    const { sent, fakeFetch } = api(
      json(response([said('{"step":{"action":"click","id":"e4"}}')])),
    );

    const answered = await openai(fakeFetch).structured({
      ...ask(),
      name: 'next_step',
      schema: Step,
    });

    expect(answered.value).toEqual({ step: { action: 'click', id: 'e4' } });
    const schema = JSON.stringify(sent[0]?.body['text']);
    expect(schema).toContain('"anyOf"');
    expect(schema).not.toContain('"oneOf"');
  });
  it('streams the text as it comes, then the model and the usage', async () => {
    const { seen, reading } = readStream([
      { type: 'response.created', response: response([], { status: 'in_progress' }) },
      delta('why '),
      delta('Parcel?'),
      { type: 'response.completed', response: response([said('why Parcel?')]) },
    ]);

    await reading;
    expect(seen).toEqual([
      { type: 'text', text: 'why ' },
      { type: 'text', text: 'Parcel?' },
      { type: 'done', model: 'gpt-test', usage: { inputTokens: 40, outputTokens: 6 } },
    ]);
  });

  it.each([
    [{ type: 'error', code: 'server_error', message: 'Oops' }, 'overloaded'],
    [
      {
        type: 'response.failed',
        response: response([], {
          status: 'failed',
          error: { code: 'rate_limit_exceeded', message: 'Slow down' },
        }),
      },
      'rate-limit',
    ],
    [
      {
        type: 'response.incomplete',
        response: response([said('Dear')], {
          status: 'incomplete',
          incomplete_details: { reason: 'max_output_tokens' },
        }),
      },
      'invalid-output',
    ],
    [
      {
        type: 'response.completed',
        response: response([{ type: 'refusal', refusal: 'No.' }]),
      },
      'refused',
    ],
  ])('fails a stream that ends with %o as %s', async (last, kind) => {
    const { seen, reading } = readStream([delta('Dear '), last]);

    await expect(reading).rejects.toMatchObject({ kind });
    expect(seen).toEqual([{ type: 'text', text: 'Dear ' }]);
  });

  it('fails a stream that stops before OpenAI says how it ended', async () => {
    const { seen, reading } = readStream([delta('Dear ')]);

    await expect(reading).rejects.toMatchObject({ kind: 'overloaded' });
    expect(seen).toEqual([{ type: 'text', text: 'Dear ' }]);
  });

  it("turns OpenAI's errors into ProviderErrors the UI can explain", async () => {
    const error = (status: number, code: string, headers = {}) =>
      json({ error: { message: code, type: code, code, param: null } }, { status, headers });
    const { fakeFetch } = api(
      error(401, 'invalid_api_key'),
      error(429, 'rate_limit_exceeded', { 'retry-after': '20' }),
      error(429, 'insufficient_quota'),
      new TypeError('Failed to fetch'),
    );
    const openAiApi = openai(fakeFetch);

    await expect(openAiApi.text(ask())).rejects.toMatchObject({ kind: 'auth' });
    await expect(openAiApi.text(ask())).rejects.toMatchObject({
      kind: 'rate-limit',
      details: { retryAfterMs: 20_000 },
    });
    await expect(openAiApi.text(ask())).rejects.toMatchObject({ kind: 'quota' });
    await expect(openAiApi.text(ask())).rejects.toMatchObject({ kind: 'network' });
  });

  it('stops when cancelled', async () => {
    const stop = new AbortController();
    stop.abort();
    const { fakeFetch } = api(new DOMException('The operation was aborted.', 'AbortError'));

    await expect(openai(fakeFetch).text(ask(stop.signal))).rejects.toMatchObject({
      kind: 'cancelled',
    });
  });
});

describe('searching the web through the OpenAI adapter', () => {
  const POSTING = 'https://jobs.lever.co/northwind/1b2c3d4e';
  const CAREERS = 'https://northwind.example/careers';

  it('searches with the Responses API’s own tool, capped, and gives every page it consulted once, quoting none', async () => {
    const { sent, fakeFetch } = api(
      json(
        response([], {
          output: [
            {
              type: 'web_search_call',
              id: 'ws_1',
              status: 'completed',
              action: {
                type: 'search',
                query: 'Northwind harbour pilot',
                sources: [
                  { type: 'url', url: CAREERS },
                  // A real-time feed is a source with no address, not a page.
                  { type: 'api', name: 'oai-weather' },
                  { type: 'url', url: POSTING },
                ],
              },
            },
            // Opening a page it found isn't a search, and isn't charged as one.
            {
              type: 'web_search_call',
              id: 'ws_2',
              status: 'completed',
              action: { type: 'open_page', url: POSTING },
            },
            {
              type: 'message',
              role: 'assistant',
              content: [
                {
                  type: 'output_text',
                  text: 'It is posted on Lever.',
                  annotations: [
                    {
                      type: 'url_citation',
                      url: POSTING,
                      title: 'Harbour Pilot',
                      start_index: 0,
                      end_index: 5,
                    },
                  ],
                },
              ],
            },
          ],
        }),
      ),
    );
    const searcher = openai(fakeFetch);

    // Whatever capabilities the connection was saved with, it says what a search costs.
    // Its citations give a page's address and title, never its words.
    expect(searcher.capabilities.webSearch).toEqual({ perSearch: 0.01, quotes: false });
    const answer = await searcher.search?.({
      messages: [{ role: 'user', content: 'Where is it posted?' }],
      maxSearches: 2,
    });

    expect(sent[0]?.body).toMatchObject({
      tools: [{ type: 'web_search' }],
      include: ['web_search_call.action.sources'],
      max_tool_calls: 2,
      store: false,
    });
    expect(answer).toMatchObject({
      text: 'It is posted on Lever.',
      // Sources come without titles; a citation gives the one it has.
      sources: [
        { url: CAREERS, title: '' },
        { url: POSTING, title: 'Harbour Pilot' },
      ],
      quoted: [],
      searches: 1,
      model: 'gpt-test',
    });
  });
});
