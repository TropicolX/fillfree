import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { Capabilities, StreamEvent } from '../provider';
import { openAiCompatible, openRouterLimit, type CompatibleConfig } from './openai-compatible';

const CAPABILITIES: Capabilities = {
  strong: true,
  structured: true,
  streaming: true,
  contextTokens: 32_000,
};

interface Sent {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

/** A fetch that records each request and answers with the next response. */
function server(...responses: (Response | Error)[]) {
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
    if (!next) throw new Error('no response scripted');
    return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
  };
  return { sent, fakeFetch };
}

const json = (body: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' }, ...init });

const completion = (content: string) =>
  json({
    model: 'llama3.2',
    choices: [{ message: { content } }],
    usage: { prompt_tokens: 40, completion_tokens: 6 },
  });

function provider(fakeFetch: typeof fetch, extra: Partial<CompatibleConfig> = {}) {
  return openAiCompatible({
    id: 'ollama',
    ref: { kind: 'ollama', host: 'localhost:11434' },
    baseUrl: 'http://localhost:11434/v1/',
    model: 'llama3.2',
    capabilities: CAPABILITIES,
    fetch: fakeFetch,
    ...extra,
  });
}

const ask = (content: string, signal?: AbortSignal) => ({
  messages: [{ role: 'user' as const, content }],
  signal,
});

describe('the OpenAI-compatible adapter', () => {
  it('sends the chat to /chat/completions and reads the answer', async () => {
    const { sent, fakeFetch } = server(completion('Hello.'));

    const answer = await provider(fakeFetch).text({ ...ask('Hi'), maxOutputTokens: 50 });

    expect(answer).toEqual({
      text: 'Hello.',
      model: 'llama3.2',
      usage: { inputTokens: 40, outputTokens: 6 },
    });
    expect(sent[0]?.url).toBe('http://localhost:11434/v1/chat/completions');
    expect(sent[0]?.body).toEqual({
      model: 'llama3.2',
      messages: [{ role: 'user', content: 'Hi' }],
      max_tokens: 50,
    });
    expect(sent[0]?.headers).not.toHaveProperty('authorization');
  });

  it("sends the key, when there is one, only as the request's bearer token", async () => {
    const { sent, fakeFetch } = server(completion('ok'));

    await provider(fakeFetch, { apiKey: 'sk-or-test-not-real' }).text(ask('Hi'));

    expect(sent[0]?.headers['authorization']).toBe('Bearer sk-or-test-not-real');
    expect(JSON.stringify(sent[0]?.body)).not.toContain('sk-or-test-not-real');
  });

  it('asks for a strict JSON schema and checks the answer against it', async () => {
    const Fit = z.object({ score: z.number().int(), gaps: z.array(z.string()) });
    const { sent, fakeFetch } = server(completion('{"score":82,"gaps":["Kotlin"]}'));

    const answer = await provider(fakeFetch).structured({
      ...ask('fit'),
      name: 'job_fit',
      schema: Fit,
    });

    expect(answer.value).toEqual({ score: 82, gaps: ['Kotlin'] });
    expect(sent[0]?.body['response_format']).toMatchObject({
      type: 'json_schema',
      json_schema: {
        name: 'job_fit',
        strict: true,
        schema: { type: 'object', required: ['score', 'gaps'], additionalProperties: false },
      },
    });
    expect(JSON.stringify(sent[0]?.body)).not.toContain('$schema');
  });

  it('fails a structured answer that is not JSON, or not the shape asked for, as invalid output', async () => {
    const Fit = z.object({ score: z.number() });
    const { fakeFetch } = server(completion('about 80'), completion('{"score":"high"}'));
    const fit = provider(fakeFetch);
    const request = { ...ask('fit'), name: 'job_fit', schema: Fit };

    await expect(fit.structured(request)).rejects.toMatchObject({ kind: 'invalid-output' });
    await expect(fit.structured(request)).rejects.toMatchObject({ kind: 'invalid-output' });
  });

  it('streams the text as it comes, then the usage from the last chunk', async () => {
    const lines = [
      { model: 'llama3.2', choices: [{ delta: { content: 'why ' } }] },
      { choices: [{ delta: { content: 'Parcel?' } }] },
      { choices: [], usage: { prompt_tokens: 50, completion_tokens: 3 } },
    ].map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`);
    const { sent, fakeFetch } = server(new Response([...lines, 'data: [DONE]\n\n'].join('')));

    const events: StreamEvent[] = [];
    for await (const event of provider(fakeFetch).stream(ask('draft'))) events.push(event);

    expect(events).toEqual([
      { type: 'text', text: 'why ' },
      { type: 'text', text: 'Parcel?' },
      { type: 'done', model: 'llama3.2', usage: { inputTokens: 50, outputTokens: 3 } },
    ]);
    expect(sent[0]?.body).toMatchObject({ stream: true, stream_options: { include_usage: true } });
  });

  it("turns the server's failures into ProviderErrors the UI can explain", async () => {
    const { fakeFetch } = server(
      json(
        { error: { message: 'Rate limit reached' } },
        { status: 429, headers: { 'retry-after': '20' } },
      ),
      json({ error: { message: 'Invalid API key' } }, { status: 401 }),
      new TypeError('Failed to fetch'),
      json({ unexpected: true }),
    );
    const local = provider(fakeFetch);

    await expect(local.text(ask('Hi'))).rejects.toMatchObject({
      kind: 'rate-limit',
      details: { retryAfterMs: 20_000 },
    });
    await expect(local.text(ask('Hi'))).rejects.toMatchObject({ kind: 'auth' });
    await expect(local.text(ask('Hi'))).rejects.toMatchObject({ kind: 'network' });
    await expect(local.text(ask('Hi'))).rejects.toMatchObject({ kind: 'invalid-output' });
  });

  /** A stream that sends "Dear " and then the given chunk, as a server failing partway does. */
  const cutOff = (last: object) =>
    new Response(
      [{ choices: [{ delta: { content: 'Dear ' } }] }, last]
        .map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`)
        .join(''),
    );

  it.each([
    [{ code: 502, message: 'Provider disconnected' }, 'error', 'overloaded'],
    [{ code: 429, message: 'Rate limit exceeded' }, 'error', 'rate-limit'],
    [{ code: 'server_error', message: 'Provider disconnected' }, 'error', 'overloaded'],
    [undefined, 'error', 'overloaded'],
    [undefined, 'content_filter', 'refused'],
  ])(
    'fails a stream that the server ends with %o (finish reason %s) as %s',
    async (error, finish, kind) => {
      const { fakeFetch } = server(
        cutOff({ error, choices: [{ delta: { content: '' }, finish_reason: finish }] }),
      );
      const events: StreamEvent[] = [];
      const reading = (async () => {
        for await (const event of provider(fakeFetch).stream(ask('draft'))) events.push(event);
      })();

      await expect(reading).rejects.toMatchObject({ kind });
      expect(events).toEqual([{ type: 'text', text: 'Dear ' }]);
    },
  );

  it('fails a stream that stops before the server says it finished', async () => {
    const { fakeFetch } = server(cutOff({ choices: [{ delta: { content: 'Parcel' } }] }));
    const events: StreamEvent[] = [];
    const reading = (async () => {
      for await (const event of provider(fakeFetch).stream(ask('draft'))) events.push(event);
    })();

    await expect(reading).rejects.toMatchObject({ kind: 'overloaded' });
    expect(events).toEqual([
      { type: 'text', text: 'Dear ' },
      { type: 'text', text: 'Parcel' },
    ]);
  });

  it('fails a structured answer cut off at the length limit, even when its JSON parses', async () => {
    const { fakeFetch } = server(
      json({ choices: [{ message: { content: '{"score":82}' }, finish_reason: 'length' }] }),
    );
    const request = { ...ask('Hi'), name: 'job_fit', schema: z.object({ score: z.number() }) };

    await expect(provider(fakeFetch).structured(request)).rejects.toMatchObject({
      kind: 'invalid-output',
    });
  });

  it('fails an answer cut off at the length limit, streamed or not', async () => {
    const { fakeFetch } = server(
      json({ choices: [{ message: { content: 'Dear hiring' }, finish_reason: 'length' }] }),
      cutOff({ choices: [{ delta: { content: 'hiring' }, finish_reason: 'length' }] }),
    );
    const local = provider(fakeFetch);

    await expect(local.text(ask('Hi'))).rejects.toMatchObject({
      kind: 'invalid-output',
      message: expect.stringContaining('cut off') as unknown,
    });
    const events: StreamEvent[] = [];
    const reading = (async () => {
      for await (const event of local.stream(ask('draft'))) events.push(event);
    })();
    await expect(reading).rejects.toMatchObject({ kind: 'invalid-output' });
    expect(events).toEqual([{ type: 'text', text: 'Dear ' }]);
  });

  it('accepts a stream that finishes its choice without sending [DONE]', async () => {
    const { fakeFetch } = server(
      cutOff({ choices: [{ delta: { content: 'team' }, finish_reason: 'stop' }] }),
    );
    const events: StreamEvent[] = [];
    for await (const event of provider(fakeFetch).stream(ask('draft'))) events.push(event);

    expect(events.at(-1)).toEqual({ type: 'done', model: 'llama3.2', usage: undefined });
  });

  it('fails an answer that carries an error, or was stopped by a filter, though it came with 200', async () => {
    const { fakeFetch } = server(
      json({ error: { code: 429, message: 'Rate limit exceeded' } }),
      json({ choices: [{ message: { content: 'Dear' }, finish_reason: 'content_filter' }] }),
    );
    const local = provider(fakeFetch);

    await expect(local.text(ask('Hi'))).rejects.toMatchObject({ kind: 'rate-limit' });
    await expect(local.text(ask('Hi'))).rejects.toMatchObject({ kind: 'refused' });
  });

  it('stops when cancelled', async () => {
    const stop = new AbortController();
    stop.abort();
    const { fakeFetch } = server(new DOMException('The operation was aborted.', 'AbortError'));

    await expect(provider(fakeFetch).text(ask('Hi', stop.signal))).rejects.toMatchObject({
      kind: 'cancelled',
    });
  });
});

describe('searching the web through OpenRouter', () => {
  const POSTING = 'https://jobs.ashbyhq.com/northwind/5f6e7d8c';
  const CAREERS = 'https://northwind.example/careers';
  const cited = (url: string, title: string, content?: string) => ({
    type: 'url_citation',
    url_citation: { url, title, ...(content === undefined ? {} : { content }) },
  });
  const OPENROUTER = {
    ref: { kind: 'openrouter' as const },
    baseUrl: 'https://openrouter.ai/api/v1',
  };

  it('searches with OpenRouter’s web plugin on Exa’s engine, and gives every page it cites once, with what it quotes', async () => {
    const { sent, fakeFetch } = server(
      json({
        model: 'openai/gpt-oss-20b:free',
        choices: [
          {
            message: {
              content: 'It is on Ashby.',
              annotations: [
                cited(POSTING, 'Harbour Pilot', 'We crew the night crossings.'),
                cited(POSTING, 'Harbour Pilot', 'We keep 12 islands connected.'),
                cited(POSTING, 'Harbour Pilot', 'We crew the night crossings.'),
                // A page cited with none of its words quotes nothing.
                cited(CAREERS, 'Careers'),
              ],
            },
            finish_reason: 'stop',
          },
        ],
        usage: { prompt_tokens: 900, completion_tokens: 12 },
      }),
    );
    const searcher = provider(fakeFetch, OPENROUTER);

    expect(searcher.capabilities.webSearch).toEqual({ perSearch: 0.007, quotes: true });
    const answer = await searcher.search?.({
      messages: [{ role: 'user', content: 'Where is it posted?' }],
      maxSearches: 2,
    });

    expect(sent[0]?.body['plugins']).toEqual([{ id: 'web', engine: 'exa', max_results: 5 }]);
    expect(answer).toMatchObject({
      text: 'It is on Ashby.',
      sources: [
        { url: POSTING, title: 'Harbour Pilot' },
        { url: CAREERS, title: 'Careers' },
      ],
      quoted: [
        {
          url: POSTING,
          title: 'Harbour Pilot',
          words: ['We crew the night crossings.', 'We keep 12 islands connected.'],
        },
      ],
      searches: 1,
    });
  });

  it('can’t search through a local server or another endpoint', () => {
    const { fakeFetch } = server();
    const local = provider(fakeFetch);

    expect('search' in local).toBe(false);
    expect(local.capabilities.webSearch).toBeUndefined();
  });
});

describe('an answer without thinking', () => {
  const OFF = { enabled: false };
  const LOW = { effort: 'low' };
  const refused = (message: string, status = 400) =>
    json({ error: { code: status, message } }, { status });
  const mandatory = () =>
    refused('Reasoning is mandatory for this endpoint and cannot be disabled.');
  const openRouter = (fakeFetch: typeof fetch, model: string) =>
    provider(fakeFetch, { ref: { kind: 'openrouter', host: 'openrouter.ai' }, model });
  const quick = { ...ask('Hi'), thinking: 'off' as const };
  const askedFor = (sent: readonly Sent[]) => sent.map(({ body }) => body['reasoning']);

  it('is asked of OpenRouter only where the request wants it, in every way it’s asked', async () => {
    const { sent, fakeFetch } = server(
      completion('ok'),
      completion('{"ok":true}'),
      new Response('data: [DONE]\n\n'),
      completion('ok'),
    );
    const eight = openRouter(fakeFetch, 'lark/eight:free');

    await eight.text({ ...quick, maxOutputTokens: 50 });
    await eight.structured({ ...quick, name: 'ok', schema: z.object({ ok: z.boolean() }) });
    await eight.stream(quick)[Symbol.asyncIterator]().next();
    await eight.text(ask('Hi'));

    expect(askedFor(sent)).toEqual([OFF, OFF, OFF, undefined]);
    expect(sent[0]?.body).toMatchObject({ model: 'lark/eight:free', max_tokens: 50 });
    expect(sent[1]?.body).toHaveProperty('response_format');
    expect(sent[2]?.body).toMatchObject({ stream: true });
  });

  it('is never asked of another server, which may not know the setting', async () => {
    const { sent, fakeFetch } = server(completion('ok'));

    await provider(fakeFetch).text(quick);

    expect(sent[0]?.body).not.toHaveProperty('reasoning');
  });

  it('is with less thinking from a model that can’t do without, which is turned down once', async () => {
    const { sent, fakeFetch } = server(mandatory(), completion('one'), completion('two'));

    await expect(openRouter(fakeFetch, 'lark/always:free').text(quick)).resolves.toMatchObject({
      text: 'one',
    });
    // Another connection to the same model, as each task makes its own.
    await openRouter(fakeFetch, 'lark/always:free').text(quick);

    expect(askedFor(sent)).toEqual([OFF, LOW, LOW]);
  });

  it('is as the model thinks where it takes neither, and fails as any other then', async () => {
    const { sent, fakeFetch } = server(
      mandatory(),
      refused('This model doesn’t take that reasoning effort.'),
      completion('ok'),
      refused('Something about reasoning.'),
    );
    const stubborn = openRouter(fakeFetch, 'lark/stubborn:free');

    await expect(stubborn.text(quick)).resolves.toMatchObject({ text: 'ok' });
    await expect(stubborn.text(quick)).rejects.toMatchObject({ kind: 'bad-request' });

    expect(askedFor(sent)).toEqual([OFF, LOW, undefined, undefined]);
  });

  it('isn’t asked for again after any other failure', async () => {
    const { sent, fakeFetch } = server(
      refused('The messages are empty.'),
      refused('Reasoning is busy.', 503),
      completion('ok'),
    );
    const eight = openRouter(fakeFetch, 'lark/other:free');

    await expect(eight.text(quick)).rejects.toMatchObject({ kind: 'bad-request' });
    await expect(eight.text(quick)).rejects.toMatchObject({ kind: 'overloaded' });
    await eight.text(quick);

    expect(askedFor(sent)).toEqual([OFF, OFF, OFF]);
  });
});

describe('OpenRouter’s own limits', () => {
  const NOW = new Date('2026-12-02T15:00:00Z').getTime();
  /** OpenRouter's rate-limit headers, with the reset it gives, if any. */
  const limited = (reset?: number, limit?: number) =>
    new Headers({
      ...(reset === undefined ? {} : { 'x-ratelimit-reset': String(reset) }),
      ...(limit === undefined ? {} : { 'x-ratelimit-limit': String(limit) }),
    });

  it('tells the day’s used-up allowance from the minute’s by when it resets', () => {
    // The day's: at the next UTC day, never retried, as a failed request counts against it too.
    const tomorrow = new Date('2026-12-03T00:00:00Z').getTime();
    expect(openRouterLimit(429, 'Rate limit exceeded', limited(tomorrow), NOW)).toMatchObject({
      kind: 'quota',
      details: { resetsAt: tomorrow },
    });
    // The minute's: waited out.
    expect(openRouterLimit(429, 'Rate limit exceeded', limited(NOW + 40_000), NOW)).toMatchObject({
      kind: 'rate-limit',
      details: { retryAfterMs: 40_000 },
    });
  });

  it('keeps how many requests the day’s allowance holds, where the refusal says', () => {
    const tomorrow = new Date('2026-12-03T00:00:00Z').getTime();
    expect(openRouterLimit(429, 'Rate limit exceeded', limited(tomorrow, 50), NOW)).toMatchObject({
      kind: 'quota',
      details: { resetsAt: tomorrow, limit: 50 },
    });
    // The minute's limit isn't the day's: nothing kept.
    expect(
      openRouterLimit(429, 'Rate limit exceeded', limited(NOW + 40_000, 20), NOW),
    ).not.toHaveProperty('details.limit');
  });

  it('reads a refusal naming the day without a reset as the day’s, and leaves the rest to the usual mapping', () => {
    expect(
      openRouterLimit(429, 'Rate limit exceeded: free-models-per-day', limited(), NOW),
    ).toMatchObject({
      kind: 'quota',
      details: { resetsAt: new Date('2026-12-03T00:00:00Z').getTime() },
    });
    // From the model's own provider behind OpenRouter, or not a 429 at all: the usual mapping.
    expect(openRouterLimit(429, 'Provider returned error', limited(), NOW)).toBeUndefined();
    expect(
      openRouterLimit(503, 'Rate limit exceeded', limited(NOW + 999_999), NOW),
    ).toBeUndefined();
  });

  it('applies only to OpenRouter, whose reset header it knows', async () => {
    const day = new Date(Date.now() + 9 * 60 * 60_000).getTime();
    const refused = () =>
      json(
        { error: { code: 429, message: 'Rate limit exceeded' } },
        { status: 429, headers: { 'x-ratelimit-reset': String(day) } },
      );
    const openRouter = provider(server(refused()).fakeFetch, {
      ref: { kind: 'openrouter', host: 'openrouter.ai' },
    });
    const local = provider(server(refused()).fakeFetch);

    await expect(openRouter.text(ask('Hi'))).rejects.toMatchObject({
      kind: 'quota',
      details: { resetsAt: day },
    });
    await expect(local.text(ask('Hi'))).rejects.toMatchObject({ kind: 'rate-limit' });
  });
});
