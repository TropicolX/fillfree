import { describe, expect, it } from 'vitest';
import { freeOpenRouterModels, freeRequestsToday, listModels } from './models';

/** A fetch that answers each URL from a table, and records the headers it was sent. */
function server(routes: Record<string, unknown>) {
  const sent: { url: string; headers: Headers }[] = [];
  const fetch: typeof globalThis.fetch = (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    sent.push({ url, headers: new Headers(init?.headers) });
    const path = Object.keys(routes).find((prefix) => url.startsWith(prefix));
    return Promise.resolve(
      path === undefined ? new Response('{}', { status: 404 }) : Response.json(routes[path]),
    );
  };
  return { sent, fetch };
}

describe('listModels', () => {
  it("lists OpenAI's text models with the key, leaving out embeddings, speech and images", async () => {
    const { sent, fetch } = server({
      'https://api.openai.com/v1/models': {
        data: [
          { id: 'gpt-sol' },
          { id: 'text-embedding-3-large' },
          { id: 'tts-1' },
          { id: 'gpt-image-1' },
          { id: 'o-luna' },
        ],
      },
    });

    await expect(listModels('openai', { apiKey: 'openai-key-not-real', fetch })).resolves.toEqual([
      { id: 'gpt-sol', name: 'gpt-sol' },
      { id: 'o-luna', name: 'o-luna' },
    ]);
    expect(sent[0]?.headers.get('authorization')).toBe('Bearer openai-key-not-real');
  });

  it("lists Claude's active models, with their names and context, through Anthropic's SDK", async () => {
    const { sent, fetch } = server({
      'https://api.anthropic.com/v1/models': {
        data: [
          {
            type: 'model',
            id: 'claude-new',
            display_name: 'Claude New',
            created_at: '2026-01-01T00:00:00Z',
            lifecycle: 'active',
            max_input_tokens: 200000,
          },
          {
            type: 'model',
            id: 'claude-old',
            display_name: 'Claude Old',
            created_at: '2024-01-01T00:00:00Z',
            lifecycle: 'retired',
            max_input_tokens: 200000,
          },
        ],
        has_more: false,
        first_id: 'claude-new',
        last_id: 'claude-old',
      },
    });

    await expect(
      listModels('anthropic', { apiKey: 'anthropic-key-not-real', fetch }),
    ).resolves.toEqual([{ id: 'claude-new', name: 'Claude New', contextTokens: 200_000 }]);
    expect(sent[0]?.url.startsWith('https://api.anthropic.com/v1/models')).toBe(true);
  });

  it("lists Gemini's models that write text, across pages", async () => {
    const pages = [
      {
        models: [
          {
            name: 'models/gemini-sol',
            displayName: 'Gemini Sol',
            inputTokenLimit: 1048576,
            supportedGenerationMethods: ['generateContent'],
          },
          { name: 'models/embedding-001', supportedGenerationMethods: ['embedContent'] },
        ],
        nextPageToken: 'page-2',
      },
      { models: [{ name: 'models/gemini-luna', supportedGenerationMethods: ['generateContent'] }] },
    ];
    const sent: string[] = [];
    const fetch: typeof globalThis.fetch = (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      sent.push(`${url} ${new Headers(init?.headers).get('x-goog-api-key') ?? ''}`);
      return Promise.resolve(Response.json(pages.shift()));
    };

    await expect(listModels('gemini', { apiKey: 'gemini-key-not-real', fetch })).resolves.toEqual([
      { id: 'gemini-sol', name: 'Gemini Sol', contextTokens: 1_048_576 },
      { id: 'gemini-luna', name: 'models/gemini-luna' },
    ]);
    expect(sent).toEqual([
      'https://generativelanguage.googleapis.com/v1beta/models gemini-key-not-real',
      'https://generativelanguage.googleapis.com/v1beta/models?pageToken=page-2 gemini-key-not-real',
    ]);
  });

  it("lists OpenRouter's models with their names and context, without a key", async () => {
    const { sent, fetch } = server({
      'https://openrouter.ai/api/v1/models': {
        data: [{ id: 'vendor/model', name: 'Vendor: Model', context_length: 131072 }],
      },
    });

    await expect(listModels('openrouter', { fetch })).resolves.toEqual([
      { id: 'vendor/model', name: 'Vendor: Model', contextTokens: 131_072 },
    ]);
    expect(sent[0]?.headers.has('authorization')).toBe(false);
  });

  it('keeps a model whose name or context the provider sent as null', async () => {
    const { fetch } = server({
      'https://openrouter.ai/api/v1/models': {
        data: [{ id: 'vendor/model', name: null, context_length: null }],
      },
    });

    await expect(listModels('openrouter', { fetch })).resolves.toEqual([
      { id: 'vendor/model', name: 'vendor/model' },
    ]);
  });

  it("lists a local server's models at its address", async () => {
    const { sent, fetch } = server({
      'http://localhost:11434/v1/models': { data: [{ id: 'llama-local' }] },
    });

    await expect(
      listModels('ollama', { baseUrl: 'http://localhost:11434/v1/', fetch }),
    ).resolves.toEqual([{ id: 'llama-local', name: 'llama-local' }]);
    expect(sent[0]?.url).toBe('http://localhost:11434/v1/models');
  });

  it('says what went wrong as the error the UI explains', async () => {
    const refused: typeof globalThis.fetch = () =>
      Promise.resolve(new Response('{"error":"bad key"}', { status: 401 }));
    const offline: typeof globalThis.fetch = () => Promise.reject(new TypeError('Failed to fetch'));
    const odd: typeof globalThis.fetch = () => Promise.resolve(Response.json({ nope: true }));

    await expect(listModels('openai', { apiKey: 'k', fetch: refused })).rejects.toMatchObject({
      kind: 'auth',
    });
    await expect(
      listModels('ollama', { baseUrl: 'http://localhost:11434/v1', fetch: offline }),
    ).rejects.toMatchObject({ kind: 'network' });
    await expect(listModels('openrouter', { fetch: odd })).rejects.toMatchObject({
      kind: 'invalid-output',
    });
    await expect(listModels('compatible', { fetch: odd })).rejects.toMatchObject({
      kind: 'bad-request',
    });
    await expect(listModels('anthropic', { apiKey: 'k', fetch: refused })).rejects.toMatchObject({
      kind: 'auth',
    });
  });
});

describe('freeRequestsToday', () => {
  it('reads what’s left of the account’s free requests today from its key’s own record', async () => {
    const { sent, fetch } = server({
      'https://openrouter.ai/api/v1/key': {
        data: {
          label: 'fillfree',
          is_free_tier: true,
          free_model_daily_requests: { used: 12, limit: 50, remaining: 38 },
        },
      },
    });

    expect(await freeRequestsToday({ apiKey: 'sk-or-test-not-a-real-key', fetch })).toEqual({
      used: 12,
      limit: 50,
      remaining: 38,
    });
    expect(sent[0]?.headers.get('authorization')).toBe('Bearer sk-or-test-not-a-real-key');
  });

  it('fails where the record isn’t in the shape it knows', async () => {
    const { fetch } = server({ 'https://openrouter.ai/api/v1/key': { data: { label: 'x' } } });

    await expect(freeRequestsToday({ apiKey: 'k', fetch })).rejects.toMatchObject({
      kind: 'invalid-output',
    });
  });
});

describe('freeOpenRouterModels', () => {
  it("lists the account's free models, most used first, asking with the person's key", async () => {
    const { sent, fetch } = server({
      'https://openrouter.ai/api/v1/models/user': {
        data: [
          {
            id: 'acme/lark-8b:free',
            name: 'Lark 8B (free)',
            context_length: 32_000,
            supported_parameters: ['tools', 'structured_outputs'],
          },
          { id: 'acme/lark-70b', name: 'Lark 70B', supported_parameters: ['structured_outputs'] },
          { id: 'beta/wren:free' },
        ],
      },
    });

    const models = await freeOpenRouterModels({ apiKey: 'sk-or-test-not-a-real-key', fetch });

    expect(models).toEqual([
      { id: 'acme/lark-8b:free', name: 'Lark 8B (free)', contextTokens: 32_000, structured: true },
      { id: 'beta/wren:free', name: 'beta/wren:free', structured: false },
    ]);
    expect(sent[0]?.url).toBe('https://openrouter.ai/api/v1/models/user?sort=most-popular');
    expect(sent[0]?.headers.get('authorization')).toBe('Bearer sk-or-test-not-a-real-key');
  });

  it('puts the free models that take a strict JSON schema first, each group in its order', async () => {
    const { fetch } = server({
      'https://openrouter.ai/api/v1/models/user': {
        data: [
          { id: 'a/most-used:free', supported_parameters: ['response_format'] },
          { id: 'b/second:free', supported_parameters: ['structured_outputs'] },
          { id: 'c/third:free', supported_parameters: null },
          { id: 'd/fourth:free', supported_parameters: ['structured_outputs', 'tools'] },
        ],
      },
    });

    const models = await freeOpenRouterModels({ apiKey: 'sk-or-test-not-a-real-key', fetch });

    expect(models.map(({ id }) => id)).toEqual([
      'b/second:free',
      'd/fourth:free',
      'a/most-used:free',
      'c/third:free',
    ]);
  });
});
