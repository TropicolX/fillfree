import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { StreamEvent } from '../provider';
import { anthropic } from './anthropic';

const KEY = 'sk-ant-test-not-a-real-key';

interface Sent {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

/** A fetch that records each request and answers with the next response, as Anthropic's API would. */
function api(...responses: (Response | Error)[]) {
  const sent: Sent[] = [];
  const fakeFetch: typeof fetch = (input, init) => {
    sent.push({
      url: typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
      headers: Object.fromEntries(new Headers(init?.headers).entries()),
      // The SDK always sends a JSON string.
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

function json(body: unknown, init: ResponseInit = {}) {
  const headers = new Headers(init.headers);
  headers.set('content-type', 'application/json');
  return new Response(JSON.stringify(body), { ...init, headers });
}

const message = (text: string, extra: Record<string, unknown> = {}) =>
  json({
    id: 'msg_1',
    type: 'message',
    role: 'assistant',
    model: 'claude-opus-5-5',
    content: [{ type: 'text', text }],
    stop_reason: 'end_turn',
    stop_sequence: null,
    usage: {
      input_tokens: 40,
      output_tokens: 6,
      cache_creation_input_tokens: 0,
      cache_read_input_tokens: 10,
    },
    ...extra,
  });

const apiError = (
  status: number,
  type: string,
  text: string,
  extra: Record<string, unknown> = {},
  headers = {},
) => json({ type: 'error', error: { type, message: text, ...extra } }, { status, headers });

const ask = (signal?: AbortSignal) => ({
  messages: [
    { role: 'system' as const, content: 'You write short notes.' },
    { role: 'user' as const, content: 'Hi' },
  ],
  signal,
});

describe('the Anthropic adapter', () => {
  it("sends fillfree's system message as the system prompt, with the key only in its header", async () => {
    const { sent, fakeFetch } = api(message('Hello.'));

    const answer = await anthropic({ id: 'claude', apiKey: KEY, fetch: fakeFetch }).text(ask());

    // Cached input counts too: 40 new plus 10 read from the cache.
    expect(answer).toEqual({
      text: 'Hello.',
      model: 'claude-opus-5-5',
      usage: { inputTokens: 50, outputTokens: 6 },
    });
    expect(sent[0]?.url).toMatch(/^https:\/\/api\.anthropic\.com\/v1\/messages/);
    expect(sent[0]?.body).toMatchObject({
      model: 'claude-opus-5-5',
      max_tokens: 16_000,
      system: 'You write short notes.',
      messages: [{ role: 'user', content: 'Hi' }],
    });
    expect(sent[0]?.body).not.toHaveProperty('temperature');
    // SDK 1.x sends the key as a bearer token.
    expect(sent[0]?.headers['authorization']).toBe(`Bearer ${KEY}`);
    expect(sent[0]?.headers['anthropic-dangerous-direct-browser-access']).toBe('true');
    expect(JSON.stringify(sent[0]?.body)).not.toContain(KEY);
  });

  it('asks for refusal fallbacks only on the models that take them', async () => {
    const { sent, fakeFetch } = api(message('a'), message('b'));

    await anthropic({ id: 'opus', apiKey: KEY, fetch: fakeFetch }).text(ask());
    await anthropic({ id: 'haiku', apiKey: KEY, model: 'claude-haiku-5-5', fetch: fakeFetch }).text(
      ask(),
    );

    expect(sent[0]?.body['fallbacks']).toBe('default');
    expect(sent[0]?.headers['anthropic-beta']).toContain('server-side-fallback-2026-07-01');
    expect(sent[1]?.body).not.toHaveProperty('fallbacks');
    expect(sent[1]?.headers['anthropic-beta'] ?? '').not.toContain('server-side-fallback');
  });

  describe('an answer without thinking', () => {
    const quick = { ...ask(), thinking: 'off' as const };
    const claude = (fakeFetch: typeof fetch, model?: string) =>
      anthropic({ id: 'claude', apiKey: KEY, fetch: fakeFetch, ...(model ? { model } : {}) });

    it('is with the least Claude does, only where the request wants it, however it’s asked', async () => {
      const { sent, fakeFetch } = api(
        message('ok'),
        message('{"ok":true}'),
        new Response(''),
        message('ok'),
      );
      const opus = claude(fakeFetch);

      await opus.text({ ...quick, maxOutputTokens: 50 });
      await opus.structured({ ...quick, name: 'ok', schema: z.object({ ok: z.boolean() }) });
      await expect(opus.stream(quick)[Symbol.asyncIterator]().next()).rejects.toThrow();
      await opus.text(ask());

      const [text, structured, streamed, slow] = sent.map(({ body }) => body['output_config']);
      expect(text).toEqual({ effort: 'low' });
      expect(structured).toMatchObject({ effort: 'low', format: { type: 'json_schema' } });
      expect(streamed).toEqual({ effort: 'low' });
      expect(slow).toBeUndefined();
      expect(sent[0]?.body['max_tokens']).toBe(50);
      // Asked for in words as well, after what the request itself says.
      const [, , , asItWas] = sent.map(({ body }) => body['system']);
      for (const { body } of sent.slice(0, 3))
        expect(body['system']).toBe(`${String(asItWas)}\n\nAnswer directly without deliberating.`);
    });

    it('is never asked of a model that refuses the setting', async () => {
      const older = [
        'claude-haiku-4-5',
        'claude-haiku-4-5-20251001',
        'claude-sonnet-4-5',
        'claude-sonnet-4-5-20250929',
        'claude-sonnet-4-20250514',
        'claude-sonnet-4-0',
        'claude-opus-4-20250514',
        'claude-opus-4-0',
        'claude-opus-4-1',
        'claude-opus-4-1-20250805',
        'claude-3-5-haiku-20241022',
      ];
      const since = [
        'claude-opus-4-5',
        'claude-opus-4-5-20251101',
        'claude-opus-4-6',
        'claude-sonnet-4-6',
        'claude-opus-5-5',
        'claude-opus-5-6',
        'claude-sonnet-5-6',
        'claude-fable-5-2',
        // One that isn't out yet.
        'claude-sonnet-6',
      ];
      const asked = async (model: string) => {
        const { sent, fakeFetch } = api(message('ok'));
        await claude(fakeFetch, model).text(quick);
        const { output_config: effort, system, thinking } = sent[0]?.body ?? {};
        return { effort, thinking, isToldTo: String(system).includes('without deliberating') };
      };
      const low = { effort: 'low' };
      for (const model of older) expect(await asked(model), model).toEqual({ isToldTo: false });
      for (const model of since)
        expect(await asked(model), model).toEqual({ effort: low, isToldTo: true });
      // Some can do without it altogether, and need no telling.
      for (const [model, type] of [
        ['claude-haiku-5-5', 'disabled'],
        ['claude-haiku-5-5-20261001', 'disabled'],
        ['claude-opus-5', 'disabled'],
        ['claude-sonnet-5', 'disabled'],
        ['claude-sonnet-5-5', 'between_tools'],
      ] as const)
        expect(await asked(model), model).toEqual({
          effort: low,
          thinking: { type },
          isToldTo: false,
        });
    });

    it('is only where the request wants it on those too', async () => {
      const { sent, fakeFetch } = api(message('ok'));
      await claude(fakeFetch, 'claude-haiku-5-5').text(ask());
      expect(sent[0]?.body['thinking']).toBeUndefined();
    });
  });

  it("asks for the schema's shape and checks the answer against it", async () => {
    const Fit = z.object({ score: z.number().int(), gaps: z.array(z.string()) });
    const { sent, fakeFetch } = api(
      message('{"score":82,"gaps":["Kotlin"]}'),
      message('{"score":"high","gaps":[]}'),
    );
    const claude = anthropic({ id: 'claude', apiKey: KEY, fetch: fakeFetch });
    const request = { ...ask(), name: 'job_fit', schema: Fit };

    expect((await claude.structured(request)).value).toEqual({ score: 82, gaps: ['Kotlin'] });
    expect(sent[0]?.body['output_config']).toMatchObject({ format: { type: 'json_schema' } });
    await expect(claude.structured(request)).rejects.toMatchObject({ kind: 'invalid-output' });
  });

  it('fails a structured answer declined partway through as refused, not as bad output', async () => {
    const { fakeFetch } = api(
      message('{"score": 8', {
        stop_reason: 'refusal',
        stop_details: { type: 'refusal', category: 'cyber', explanation: null },
      }),
    );
    const claude = anthropic({ id: 'claude', apiKey: KEY, fetch: fakeFetch });
    const schema = z.object({ score: z.number() });

    await expect(claude.structured({ ...ask(), name: 'job_fit', schema })).rejects.toMatchObject({
      kind: 'refused',
    });
  });

  it('fails a structured answer cut off at the length limit, even when its JSON parses', async () => {
    const { fakeFetch } = api(message('{"score":82,"gaps":[]}', { stop_reason: 'max_tokens' }));
    const claude = anthropic({ id: 'claude', apiKey: KEY, fetch: fakeFetch });
    const schema = z.object({ score: z.number(), gaps: z.array(z.string()) });

    await expect(claude.structured({ ...ask(), name: 'job_fit', schema })).rejects.toMatchObject({
      kind: 'invalid-output',
    });
  });

  it('says when a structured answer was cut off at the length limit', async () => {
    const { fakeFetch } = api(message('{"score":82,"gaps":["Ko', { stop_reason: 'max_tokens' }));
    const claude = anthropic({ id: 'claude', apiKey: KEY, fetch: fakeFetch });
    const schema = z.object({ score: z.number(), gaps: z.array(z.string()) });

    await expect(claude.structured({ ...ask(), name: 'job_fit', schema })).rejects.toMatchObject({
      kind: 'invalid-output',
      message: expect.stringContaining('cut off') as unknown,
    });
  });

  it('streams the text as it comes, then the model and the usage', async () => {
    const events = [
      [
        'message_start',
        {
          type: 'message_start',
          message: {
            id: 'msg_1',
            type: 'message',
            role: 'assistant',
            model: 'claude-opus-5-5',
            content: [],
            stop_reason: null,
            stop_sequence: null,
            usage: { input_tokens: 50, output_tokens: 1 },
          },
        },
      ],
      [
        'content_block_start',
        { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
      ],
      [
        'content_block_delta',
        { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'why ' } },
      ],
      [
        'content_block_delta',
        { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Parcel?' } },
      ],
      ['content_block_stop', { type: 'content_block_stop', index: 0 }],
      [
        'message_delta',
        {
          type: 'message_delta',
          delta: { stop_reason: 'end_turn', stop_sequence: null },
          usage: { output_tokens: 3 },
        },
      ],
      ['message_stop', { type: 'message_stop' }],
    ] as const;
    const body = events
      .map(([name, data]) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`)
      .join('');
    const { sent, fakeFetch } = api(
      new Response(body, { headers: { 'content-type': 'text/event-stream' } }),
    );

    const seen: StreamEvent[] = [];
    for await (const event of anthropic({ id: 'claude', apiKey: KEY, fetch: fakeFetch }).stream(
      ask(),
    )) {
      seen.push(event);
    }

    expect(seen).toEqual([
      { type: 'text', text: 'why ' },
      { type: 'text', text: 'Parcel?' },
      { type: 'done', model: 'claude-opus-5-5', usage: { inputTokens: 50, outputTokens: 3 } },
    ]);
    expect(sent[0]?.body).toMatchObject({ stream: true, max_tokens: 64_000 });
  });

  it('fails a declined request as refused, naming the kind', async () => {
    const { fakeFetch } = api(
      message('', {
        content: [],
        stop_reason: 'refusal',
        stop_details: { type: 'refusal', category: 'cyber', explanation: null },
      }),
    );

    await expect(
      anthropic({ id: 'claude', apiKey: KEY, fetch: fakeFetch }).text(ask()),
    ).rejects.toMatchObject({
      kind: 'refused',
      message: 'Claude declined this request (cyber).',
    });
  });

  it("turns Anthropic's errors into ProviderErrors the UI can explain, and doesn't retry them itself", async () => {
    const { sent, fakeFetch } = api(
      apiError(401, 'authentication_error', 'invalid x-api-key'),
      apiError(
        429,
        'rate_limit_error',
        'Number of requests has exceeded your rate limit',
        {},
        { 'retry-after': '20' },
      ),
      apiError(529, 'overloaded_error', 'Overloaded'),
      apiError(
        400,
        'invalid_request_error',
        'Your credit balance is too low to access the Anthropic API.',
      ),
      apiError(429, 'rate_limit_error', 'You have reached your monthly spend limit.', {
        details: { error_code: 'enforced_spend_limit_reached' },
      }),
      new TypeError('Failed to fetch'),
    );
    const claude = anthropic({ id: 'claude', apiKey: KEY, fetch: fakeFetch });

    await expect(claude.text(ask())).rejects.toMatchObject({ kind: 'auth' });
    await expect(claude.text(ask())).rejects.toMatchObject({
      kind: 'rate-limit',
      details: { retryAfterMs: 20_000 },
    });
    await expect(claude.text(ask())).rejects.toMatchObject({ kind: 'overloaded' });
    await expect(claude.text(ask())).rejects.toMatchObject({ kind: 'quota' });
    await expect(claude.text(ask())).rejects.toMatchObject({
      kind: 'quota',
      details: { code: 'enforced_spend_limit_reached' },
    });
    await expect(claude.text(ask())).rejects.toMatchObject({ kind: 'network' });
    // One request per call: fillfree's own backoff decides about retrying.
    expect(sent).toHaveLength(6);
  });

  /** What Anthropic streams before the first words, and the first words. */
  const OPENING = [
    [
      'message_start',
      {
        type: 'message_start',
        message: {
          id: 'msg_1',
          type: 'message',
          role: 'assistant',
          model: 'claude-opus-5-5',
          content: [],
          stop_reason: null,
          stop_sequence: null,
          usage: { input_tokens: 50, output_tokens: 1 },
        },
      },
    ],
    [
      'content_block_start',
      { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
    ],
    [
      'content_block_delta',
      { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Dear ' } },
    ],
  ] as const;

  /** Streams `events` and stops, keeping what arrived before a failure. */
  function readStream(events: readonly (readonly [string, unknown])[]) {
    const body = events
      .map(([name, data]) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`)
      .join('');
    const { fakeFetch } = api(
      new Response(body, { headers: { 'content-type': 'text/event-stream' } }),
    );
    const seen: StreamEvent[] = [];
    const reading = (async () => {
      const claude = anthropic({ id: 'claude', apiKey: KEY, fetch: fakeFetch });
      for await (const event of claude.stream(ask())) seen.push(event);
    })();
    return { seen, reading };
  }

  it('fails an answer cut off at the length limit, so it never passes as whole', async () => {
    const { fakeFetch } = api(message('Dear hiring team, I', { stop_reason: 'max_tokens' }));

    await expect(
      anthropic({ id: 'claude', apiKey: KEY, fetch: fakeFetch }).text(ask()),
    ).rejects.toMatchObject({
      kind: 'invalid-output',
      message: expect.stringContaining('cut off') as unknown,
    });
  });

  it('fails a stream cut off at the length limit', async () => {
    const { seen, reading } = readStream([
      ...OPENING,
      ['content_block_stop', { type: 'content_block_stop', index: 0 }],
      [
        'message_delta',
        {
          type: 'message_delta',
          delta: { stop_reason: 'max_tokens', stop_sequence: null },
          usage: { output_tokens: 3 },
        },
      ],
      ['message_stop', { type: 'message_stop' }],
    ]);

    await expect(reading).rejects.toMatchObject({ kind: 'invalid-output' });
    expect(seen).toEqual([{ type: 'text', text: 'Dear ' }]);
  });

  it('fails a stream that stops before Claude finishes, so a cut-off draft never passes as whole', async () => {
    const { seen, reading } = readStream(OPENING);

    await expect(reading).rejects.toMatchObject({ kind: 'overloaded' });
    expect(seen).toEqual([{ type: 'text', text: 'Dear ' }]);
  });

  it.each([
    ['overloaded_error', 'overloaded'],
    ['api_error', 'overloaded'],
    ['timeout_error', 'timeout'],
    ['rate_limit_error', 'rate-limit'],
    ['invalid_request_error', 'bad-request'],
  ])('reads %s sent partway through a stream as %s', async (type, kind) => {
    const { seen, reading } = readStream([
      ...OPENING,
      ['error', { type: 'error', error: { type, message: 'Something went wrong' } }],
    ]);

    await expect(reading).rejects.toMatchObject({ kind });
    expect(seen).toEqual([{ type: 'text', text: 'Dear ' }]);
  });

  it('stops when cancelled', async () => {
    const stop = new AbortController();
    stop.abort();
    const { fakeFetch } = api(message('never'));

    await expect(
      anthropic({ id: 'claude', apiKey: KEY, fetch: fakeFetch }).text(ask(stop.signal)),
    ).rejects.toMatchObject({
      kind: 'cancelled',
    });
  });
});
