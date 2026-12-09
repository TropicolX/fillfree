import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { StreamEvent } from '../provider';
import { nextMidnight } from '../errors';
import { gemini } from './gemini';

const KEY = 'AIza-test-not-a-real-key';

interface Sent {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

/** A fetch that records each request and answers with the next response, as Google's API would. */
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

/** An answer as generateContent returns it; `null` leaves the finish reason out, as chunks do. */
const answer = (parts: object[], finishReason: string | null = 'STOP') => ({
  candidates: [{ content: { role: 'model', parts }, ...(finishReason ? { finishReason } : {}) }],
  usageMetadata: { promptTokenCount: 40, candidatesTokenCount: 6, thoughtsTokenCount: 4 },
  modelVersion: 'gemini-test-001',
});

const google = (fakeFetch: typeof fetch) =>
  gemini({
    id: 'gemini',
    apiKey: KEY,
    model: 'gemini-test',
    capabilities: { strong: true, structured: true, streaming: true, contextTokens: 1_000_000 },
    fetch: fakeFetch,
  });

const ask = (signal?: AbortSignal) => ({
  messages: [
    { role: 'system' as const, content: 'You write short notes.' },
    { role: 'user' as const, content: 'Hi' },
    { role: 'assistant' as const, content: 'Hello.' },
    { role: 'user' as const, content: 'Again' },
  ],
  signal,
});

describe('the Gemini adapter', () => {
  it('sends the chat to generateContent, with the key in a header, and reads the answer', async () => {
    const { sent, fakeFetch } = api(
      json(answer([{ text: 'Thinking it over', thought: true }, { text: 'Hello again.' }])),
    );

    expect(await google(fakeFetch).text(ask())).toEqual({
      text: 'Hello again.',
      model: 'gemini-test-001',
      usage: { inputTokens: 40, outputTokens: 10 },
    });
    expect(sent[0]?.url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-test:generateContent',
    );
    expect(sent[0]?.headers['x-goog-api-key']).toBe(KEY);
    expect(sent[0]?.body).toEqual({
      systemInstruction: { parts: [{ text: 'You write short notes.' }] },
      contents: [
        { role: 'user', parts: [{ text: 'Hi' }] },
        { role: 'model', parts: [{ text: 'Hello.' }] },
        { role: 'user', parts: [{ text: 'Again' }] },
      ],
      generationConfig: {},
    });
  });

  it('asks for JSON in the schema and checks the answer against it', async () => {
    const Fit = z.object({ score: z.number().int(), gaps: z.array(z.string()) });
    const { sent, fakeFetch } = api(
      json(answer([{ text: '{"score":82,"gaps":["Kotlin"]}' }])),
      json(answer([{ text: '{"score":"high","gaps":[]}' }])),
    );
    const request = { ...ask(), name: 'job_fit', schema: Fit, maxOutputTokens: 500 };

    expect((await google(fakeFetch).structured(request)).value).toEqual({
      score: 82,
      gaps: ['Kotlin'],
    });
    expect(sent[0]?.body['generationConfig']).toMatchObject({
      maxOutputTokens: 500,
      responseMimeType: 'application/json',
      responseJsonSchema: { type: 'object', required: ['score', 'gaps'] },
    });
    await expect(google(fakeFetch).structured(request)).rejects.toMatchObject({
      kind: 'invalid-output',
    });
  });

  it.each([
    ['refused', { promptFeedback: { blockReason: 'SAFETY' } }],
    ['refused', answer([{ text: 'Dear' }], 'RECITATION')],
    ['invalid-output', answer([{ text: 'Dear' }], 'MAX_TOKENS')],
    ['invalid-output', answer([{ text: 'Dear' }], 'MALFORMED_RESPONSE')],
  ])('fails an answer that did not finish whole as %s (case %#)', async (kind, body) => {
    const { fakeFetch } = api(json(body));
    await expect(google(fakeFetch).text(ask())).rejects.toMatchObject({ kind });
  });

  it("turns Google's errors into ProviderErrors the UI can explain", async () => {
    const error = (status: number, text: string, details: object[] = []) =>
      json({ error: { code: status, message: text, status: 'X', details } }, { status });
    const { fakeFetch } = api(
      error(400, 'API key not valid. Please pass a valid API key.', [
        { '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason: 'API_KEY_INVALID' },
      ]),
      error(429, 'You exceeded your current quota.', [
        {
          '@type': 'type.googleapis.com/google.rpc.QuotaFailure',
          violations: [{ quotaId: 'GenerateRequestsPerMinutePerProjectPerModel-FreeTier' }],
        },
        { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '17s' },
      ]),
      error(429, 'You exceeded your current quota.', [
        {
          '@type': 'type.googleapis.com/google.rpc.QuotaFailure',
          violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' }],
        },
      ]),
      error(429, 'You exceeded your current quota.', [
        {
          '@type': 'type.googleapis.com/google.rpc.QuotaFailure',
          violations: [
            { quotaId: 'GenerateRequestsPerMinutePerProjectPerModel-FreeTier', quotaValue: '10' },
            // Tokens a day, listed first: a count of tokens, never taken for requests.
            {
              quotaId: 'GenerateContentInputTokensPerDayPerProjectPerModel-FreeTier',
              quotaValue: '1000000',
            },
            { quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier', quotaValue: '250' },
          ],
        },
      ]),
      error(503, 'The model is overloaded. Please try again later.'),
      error(
        400,
        'The input token count (1234567) exceeds the maximum number of tokens allowed (1048576).',
      ),
      new TypeError('Failed to fetch'),
    );
    const free = google(fakeFetch);

    await expect(free.text(ask())).rejects.toMatchObject({ kind: 'auth' });
    await expect(free.text(ask())).rejects.toMatchObject({
      kind: 'rate-limit',
      details: { retryAfterMs: 17_000 },
    });
    // The day's requests come back at midnight Pacific.
    const unnamed: unknown = await free.text(ask()).catch((error: unknown) => error);
    expect(unnamed).toMatchObject({
      kind: 'quota',
      details: { resetsAt: nextMidnight('America/Los_Angeles', Date.now()) },
    });
    expect(unnamed).not.toHaveProperty('details.limit');
    // Where it names the day's limit, that's kept: Google shows it nowhere else but AI Studio.
    await expect(free.text(ask())).rejects.toMatchObject({
      kind: 'quota',
      details: { limit: 250 },
    });
    await expect(free.text(ask())).rejects.toMatchObject({ kind: 'overloaded' });
    await expect(free.text(ask())).rejects.toMatchObject({ kind: 'too-large' });
    await expect(free.text(ask())).rejects.toMatchObject({ kind: 'network' });
  });

  it('streams the text as it comes, leaving out the thinking, then the usage', async () => {
    const chunks = [
      answer([{ text: 'Considering', thought: true }], null),
      answer([{ text: 'why ' }], null),
      answer([{ text: 'Parcel?' }]),
    ];
    const { sent, fakeFetch } = api(
      new Response(chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\r\n\r\n`).join('')),
    );

    const seen: StreamEvent[] = [];
    for await (const event of google(fakeFetch).stream(ask())) seen.push(event);

    expect(seen).toEqual([
      { type: 'text', text: 'why ' },
      { type: 'text', text: 'Parcel?' },
      { type: 'done', model: 'gemini-test-001', usage: { inputTokens: 40, outputTokens: 10 } },
    ]);
    expect(sent[0]?.url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-test:streamGenerateContent?alt=sse',
    );
  });

  it.each([
    ['refused', answer([{ text: '' }], 'SAFETY')],
    ['invalid-output', answer([{ text: 'team' }], 'MAX_TOKENS')],
    ['overloaded', answer([{ text: 'team' }], null)],
  ])('fails a stream that ends badly as %s (case %#)', async (kind, last) => {
    const body = [answer([{ text: 'Dear ' }], null), last]
      .map((chunk) => `data: ${JSON.stringify(chunk)}\r\n\r\n`)
      .join('');
    const { fakeFetch } = api(new Response(body));
    const seen: StreamEvent[] = [];
    const reading = (async () => {
      for await (const event of google(fakeFetch).stream(ask())) seen.push(event);
    })();

    await expect(reading).rejects.toMatchObject({ kind });
    expect(seen[0]).toEqual({ type: 'text', text: 'Dear ' });
  });

  it('stops when cancelled', async () => {
    const stop = new AbortController();
    stop.abort();
    const { fakeFetch } = api(new DOMException('The operation was aborted.', 'AbortError'));

    await expect(google(fakeFetch).text(ask(stop.signal))).rejects.toMatchObject({
      kind: 'cancelled',
    });
  });
});
