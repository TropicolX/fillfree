import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { SignInError } from '../chatgpt/authorize';
import type { StreamEvent } from '../provider';
import { chatGpt, chatGptModels } from './chatgpt';

interface Sent {
  url: string;
  token: string;
  body: Record<string, unknown>;
}

/** A fetch that records each request and answers with the next response, as OpenAI would. */
function api(...responses: (Response | Error)[]) {
  const sent: Sent[] = [];
  const fakeFetch: typeof fetch = (input, init) => {
    const headers = new Headers(init?.headers);
    sent.push({
      url: typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
      token: headers.get('authorization')?.replace('Bearer ', '') ?? '',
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

/** A streamed response, as the Responses API sends it. */
const streamed = (...events: object[]) =>
  new Response(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''));
const delta = (text: string) => ({ type: 'response.output_text.delta', delta: text });
const completed = (text: string) => ({
  type: 'response.completed',
  response: {
    model: 'gpt-sol',
    status: 'completed',
    output: [{ type: 'message', content: [{ type: 'output_text', text }] }],
    usage: { input_tokens: 40, output_tokens: 6 },
  },
});
const answer = (text: string) => streamed(delta(text), completed(text));
const error = (status: number, code: string) =>
  Response.json({ error: { code, message: code, param: null } }, { status });

/** A token source that hands out these tokens in turn, and notes what it was told was refused. */
function tokens(...issued: string[]) {
  const rejected: (string | undefined)[] = [];
  const token = (refused?: string) => {
    rejected.push(refused);
    return Promise.resolve(issued.length > 1 ? (issued.shift() ?? '') : (issued[0] ?? ''));
  };
  return { token, rejected };
}

const capabilities = { strong: true, structured: true, streaming: true, contextTokens: 400_000 };
const plan = (fakeFetch: typeof fetch, token = tokens('token-1').token) =>
  chatGpt({ id: 'chatgpt', token, model: 'gpt-sol', capabilities, fetch: fakeFetch });

const ask = {
  messages: [
    { role: 'system' as const, content: 'You write short notes.' },
    { role: 'user' as const, content: 'Hi' },
  ],
  maxOutputTokens: 500,
};

describe('the ChatGPT adapter', () => {
  it('streams every request, stores nothing, and leaves out what this route refuses', async () => {
    const { sent, fakeFetch } = api(answer('Hello.'));

    await expect(plan(fakeFetch).text(ask)).resolves.toEqual({
      text: 'Hello.',
      model: 'gpt-sol',
      usage: { inputTokens: 40, outputTokens: 6 },
    });
    expect(sent).toEqual([
      {
        url: 'https://api.openai.com/v1/responses',
        token: 'token-1',
        body: {
          model: 'gpt-sol',
          instructions: 'You write short notes.',
          input: [{ role: 'user', content: 'Hi' }],
          store: false,
          stream: true,
        },
      },
    ]);
  });

  it('asks for a strict JSON schema and checks the answer against it', async () => {
    const Fit = z.object({ score: z.number().int() });
    const { sent, fakeFetch } = api(answer('{"score":82}'), answer('{"score":"high"}'));
    const request = { ...ask, name: 'job_fit', schema: Fit };

    expect((await plan(fakeFetch).structured(request)).value).toEqual({ score: 82 });
    expect(sent[0]?.body['text']).toMatchObject({
      format: { type: 'json_schema', name: 'job_fit', strict: true },
    });
    await expect(plan(fakeFetch).structured(request)).rejects.toMatchObject({
      kind: 'invalid-output',
    });
  });

  it('sends a union as anyOf, which OpenAI’s strict schemas take, and reads the answer', async () => {
    const Step = z.object({
      step: z.discriminatedUnion('action', [
        z.object({ action: z.literal('click'), id: z.string() }),
        z.object({ action: z.literal('stop'), reason: z.string() }),
      ]),
    });
    const { sent, fakeFetch } = api(answer('{"step":{"action":"stop","reason":"Done."}}'));

    const answered = await plan(fakeFetch).structured({ ...ask, name: 'next_step', schema: Step });

    expect(answered.value).toEqual({ step: { action: 'stop', reason: 'Done.' } });
    const schema = JSON.stringify(sent[0]?.body['text']);
    expect(schema).toContain('"anyOf"');
    expect(schema).not.toContain('"oneOf"');
  });

  it('streams the text as it comes', async () => {
    const { fakeFetch } = api(streamed(delta('why '), delta('Parcel?'), completed('why Parcel?')));

    const seen: StreamEvent[] = [];
    for await (const event of plan(fakeFetch).stream(ask)) seen.push(event);

    expect(seen).toEqual([
      { type: 'text', text: 'why ' },
      { type: 'text', text: 'Parcel?' },
      { type: 'done', model: 'gpt-sol', usage: { inputTokens: 40, outputTokens: 6 } },
    ]);
  });

  it('gets a fresh token once when OpenAI refuses one', async () => {
    const { sent, fakeFetch } = api(error(401, 'invalid_token'), answer('Hello.'));
    const source = tokens('token-1', 'token-2');

    await expect(plan(fakeFetch, source.token).text(ask)).resolves.toMatchObject({
      text: 'Hello.',
    });
    expect(source.rejected).toEqual([undefined, 'token-1']);
    expect(sent.map(({ token }) => token)).toEqual(['token-1', 'token-2']);
  });

  it('says the sign-in has ended when a fresh token is refused too, or none can be had', async () => {
    const { sent, fakeFetch } = api(error(401, 'invalid_token'));

    await expect(plan(fakeFetch).text(ask)).rejects.toMatchObject({ kind: 'auth' });
    expect(sent).toHaveLength(1);

    const signedOut = () => Promise.reject(new SignInError('signed-out', 'Not signed in.'));
    await expect(plan(api().fakeFetch, signedOut).text(ask)).rejects.toMatchObject({
      kind: 'auth',
      reason: 'signed-out',
    });
  });

  it.each([
    [429, 'subscription_sharing_usage_limit_exceeded', 'quota'],
    [503, 'subscription_sharing_usage_unavailable', 'overloaded'],
    [503, 'subscription_sharing_user_unavailable', 'overloaded'],
    [403, 'subscription_sharing_user_not_eligible', 'auth'],
    [403, 'chatpass_v2_scope_not_authorized', 'auth'],
    [400, 'subscription_sharing_unsupported_capability', 'bad-request'],
  ])('explains a %i with %s as %s', async (status, code, kind) => {
    const { fakeFetch } = api(error(status, code));

    await expect(plan(fakeFetch).text(ask)).rejects.toMatchObject({
      kind,
      details: { status, code },
    });
  });

  it('explains a refusal that has no code by its status', async () => {
    const { fakeFetch } = api(new Response('{"detail":"routing unavailable"}', { status: 503 }));

    await expect(plan(fakeFetch).text(ask)).rejects.toMatchObject({ kind: 'overloaded' });
  });

  it('stops a stream when the usage limit arrives in the middle of it', async () => {
    const limit = {
      type: 'response.failed',
      response: {
        status: 'failed',
        error: { code: 'subscription_sharing_usage_limit_exceeded', message: 'Limit reached' },
      },
    };
    const { fakeFetch } = api(streamed(delta('Dear '), limit));

    const seen: StreamEvent[] = [];
    const reading = (async () => {
      for await (const event of plan(fakeFetch).stream(ask)) seen.push(event);
    })();

    await expect(reading).rejects.toMatchObject({ kind: 'quota' });
    expect(seen).toEqual([{ type: 'text', text: 'Dear ' }]);
  });
});

describe("the ChatGPT account's models", () => {
  it('lists the ones meant for display, in the order OpenAI gives them', async () => {
    const { sent, fakeFetch } = api(
      Response.json({
        models: [
          { slug: 'gpt-sol', display_name: 'GPT Sol', visibility: 'list' },
          { slug: 'gpt-internal', display_name: 'Internal', visibility: 'hide' },
          { slug: 'gpt-luna', display_name: 'GPT Luna', visibility: 'list' },
        ],
      }),
    );

    await expect(chatGptModels(tokens('token-1').token, fakeFetch)).resolves.toEqual([
      { slug: 'gpt-sol', name: 'GPT Sol' },
      { slug: 'gpt-luna', name: 'GPT Luna' },
    ]);
    expect(sent[0]).toMatchObject({ url: 'https://api.openai.com/v1/models', token: 'token-1' });
  });

  it('gets a fresh token once when OpenAI refuses one', async () => {
    const { sent, fakeFetch } = api(
      error(401, 'invalid_token'),
      Response.json({ models: [{ slug: 'gpt-sol', display_name: 'GPT Sol', visibility: 'list' }] }),
    );

    await expect(chatGptModels(tokens('token-1', 'token-2').token, fakeFetch)).resolves.toEqual([
      { slug: 'gpt-sol', name: 'GPT Sol' },
    ]);
    expect(sent.map(({ token }) => token)).toEqual(['token-1', 'token-2']);
  });

  it("explains it when the list can't be had", async () => {
    const { fakeFetch } = api(error(403, 'subscription_sharing_user_not_eligible'));

    await expect(chatGptModels(tokens('token-1').token, fakeFetch)).rejects.toMatchObject({
      kind: 'auth',
    });
  });
});
