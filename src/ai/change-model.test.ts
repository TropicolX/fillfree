import { describe, expect, it } from 'vitest';
import { canChangeModel, changeModel, modelsFor } from './change-model';
import { keyName, type Connection } from './connection';
import { DEFAULT_CAPABILITIES, type ProviderDeps } from './connections';
import { ProviderError } from './errors';
import { FREE_CONNECTION_ID } from './openrouter/free-connection';
import type { Capabilities } from './provider';
import type { ProviderKind } from './providers';

const KEY = 'key-for-a-test-not-real';

const connection = (kind: ProviderKind, extra: Partial<Connection> = {}): Connection => ({
  id: kind,
  kind,
  model: 'the-old-model',
  capabilities: DEFAULT_CAPABILITIES[kind],
  ...extra,
});

interface Asked {
  url: string;
  key: string | null;
  /** The model a request asks, where its body names one. */
  model: string | undefined;
}

/** A stand-in for a provider's API: records what it's asked, and answers as `answer` says. */
function api(answer: (asked: Asked) => Response) {
  const asked: Asked[] = [];
  const fetch: typeof globalThis.fetch = (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : {}));
    const body =
      typeof init?.body === 'string' ? (JSON.parse(init.body) as { model?: string }) : {};
    const request = { url, key: headers.get('authorization'), model: body.model };
    // As `fetch` does: a request whose signal has stopped it is never sent.
    if (init?.signal?.aborted === true) return Promise.reject(init.signal.reason as Error);
    asked.push(request);
    return Promise.resolve(answer(request));
  };
  return { asked, fetch };
}

const deps = (fetch: typeof globalThis.fetch, keys: Record<string, string> = {}): ProviderDeps => ({
  secrets: { get: (name) => Promise.resolve(keys[name]) },
  chatgpt: { accessToken: () => Promise.resolve('chatgpt-token-not-real') },
  fetch,
});

/** The connections setting, as far as a model change writes to it. */
function store() {
  const changes: { id: string; model: string; capabilities: Capabilities }[] = [];
  return {
    changes,
    setModel: (id: string, model: string, capabilities: Capabilities) => {
      changes.push({ id, model, capabilities });
      return Promise.resolve();
    },
  };
}

/** How the chat endpoint OpenRouter and local servers speak answers the small test request. */
const chatAnswer = ({ model }: Asked) =>
  Response.json({ model, choices: [{ message: { content: 'ready' }, finish_reason: 'stop' }] });

describe('modelsFor', () => {
  it('asks a key provider for its models with the key the connection has', async () => {
    const { asked, fetch } = api(() =>
      Response.json({
        data: [{ id: 'gpt-sol' }, { id: 'text-embedding-sol' }, { id: 'gpt-luna' }],
      }),
    );

    const models = await modelsFor(
      connection('openai'),
      deps(fetch, { [keyName('openai')]: KEY, [keyName('gemini')]: 'another-key-not-real' }),
    );

    // Only what can write text, in the provider's order.
    expect(models).toEqual([
      { id: 'gpt-sol', name: 'gpt-sol' },
      { id: 'gpt-luna', name: 'gpt-luna' },
    ]);
    expect(asked).toEqual([
      { url: 'https://api.openai.com/v1/models', key: `Bearer ${KEY}`, model: undefined },
    ]);
  });

  it('asks a local server at its address, with no key when it has none', async () => {
    const { asked, fetch } = api(() => Response.json({ data: [{ id: 'llama-local' }] }));

    const models = await modelsFor(connection('ollama'), deps(fetch));

    expect(models).toEqual([{ id: 'llama-local', name: 'llama-local' }]);
    expect(asked).toEqual([
      { url: 'http://localhost:11434/v1/models', key: null, model: undefined },
    ]);
  });

  it('asks an endpoint the person named at the address they gave, with its key', async () => {
    const { asked, fetch } = api(() => Response.json({ data: [{ id: 'llama-far' }] }));
    const endpoint = connection('compatible', { baseUrl: 'https://llm.example.com/v1' });

    await modelsFor(endpoint, deps(fetch, { [keyName('compatible')]: KEY }));

    expect(asked[0]).toMatchObject({
      url: 'https://llm.example.com/v1/models',
      key: `Bearer ${KEY}`,
    });
  });

  it('offers the free OpenRouter connection only the account’s free models', async () => {
    const { asked, fetch } = api(() =>
      Response.json({
        data: [
          { id: 'wren/two:free', name: 'Wren 2', context_length: 64_000 },
          { id: 'heron/paid', name: 'Heron', context_length: 200_000 },
          {
            id: 'lark/eight:free',
            name: 'Lark 8',
            context_length: 32_000,
            supported_parameters: ['structured_outputs'],
          },
        ],
      }),
    );
    const free = connection('openrouter', { id: FREE_CONNECTION_ID });

    const models = await modelsFor(free, deps(fetch, { [keyName(FREE_CONNECTION_ID)]: KEY }));

    // The ones that take a strict schema first, as when it was connected; none that cost money.
    expect(models).toEqual([
      { id: 'lark/eight:free', name: 'Lark 8', contextTokens: 32_000, structured: true },
      { id: 'wren/two:free', name: 'Wren 2', contextTokens: 64_000, structured: false },
    ]);
    expect(asked[0]?.url).toContain('https://openrouter.ai/api/v1/models/user');
    expect(asked[0]?.key).toBe(`Bearer ${KEY}`);
  });

  it('asks for the ChatGPT plan’s models with its sign-in, and names each by its slug', async () => {
    const { asked, fetch } = api(() =>
      Response.json({
        models: [
          { slug: 'sol-5', display_name: 'Sol 5', visibility: 'list' },
          { slug: 'sol-internal', display_name: 'Internal', visibility: 'hide' },
        ],
      }),
    );

    const models = await modelsFor(connection('chatgpt'), deps(fetch));

    expect(models).toEqual([{ id: 'sol-5', name: 'Sol 5' }]);
    expect(asked[0]?.key).toBe('Bearer chatgpt-token-not-real');
  });

  it('offers nothing for Chrome’s built-in AI, which has one model, and asks nobody', async () => {
    const { asked, fetch } = api(() => Response.json({}));

    expect(await modelsFor(connection('chrome-ai'), deps(fetch))).toEqual([]);
    expect(asked).toEqual([]);
    expect(canChangeModel(connection('chrome-ai'))).toBe(false);
    expect(canChangeModel(connection('ollama'))).toBe(true);
  });
});

describe('changeModel', () => {
  it('tries the model with the key the connection has, then keeps it', async () => {
    const { asked, fetch } = api(chatAnswer);
    const saved = store();
    const before = connection('openrouter', {
      label: 'Work',
      capabilities: { ...DEFAULT_CAPABILITIES.openrouter, contextTokens: 131_072 },
    });

    const after = await changeModel(
      before,
      { id: 'lark/seventy', name: 'Lark 70B', contextTokens: 64_000 },
      { connections: saved, deps: deps(fetch, { [keyName('openrouter')]: KEY }) },
    );

    expect(asked).toEqual([
      {
        url: 'https://openrouter.ai/api/v1/chat/completions',
        key: `Bearer ${KEY}`,
        model: 'lark/seventy',
      },
    ]);
    // The rest of the connection is as it was; what it takes in is the new model's.
    expect(after).toEqual({
      ...before,
      model: 'lark/seventy',
      capabilities: { ...DEFAULT_CAPABILITIES.openrouter, contextTokens: 64_000 },
    });
    expect(saved.changes).toEqual([
      { id: 'openrouter', model: 'lark/seventy', capabilities: after.capabilities },
    ]);
  });

  it('keeps nothing when the model doesn’t answer, and says why', async () => {
    const { fetch } = api(() =>
      Response.json({ error: { message: 'No endpoints found for this model' } }, { status: 404 }),
    );
    const saved = store();

    const failure = await changeModel(
      connection('openrouter'),
      { id: 'heron/gone', name: 'Heron' },
      { connections: saved, deps: deps(fetch, { [keyName('openrouter')]: KEY }) },
    ).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(ProviderError);
    expect((failure as ProviderError).kind).toBe('model-not-found');
    expect(saved.changes).toEqual([]);
  });

  it('says it couldn’t be kept, where it answered and this computer had no room for it', async () => {
    const full = new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    await expect(
      changeModel(
        connection('openrouter'),
        { id: 'lark/seventy', name: 'Lark 70B' },
        {
          connections: { setModel: () => Promise.reject(full) },
          deps: deps(api(chatAnswer).fetch, { [keyName('openrouter')]: KEY }),
        },
      ),
    ).rejects.toMatchObject({ name: 'NotKeptError', cause: full });
  });

  it('falls back to what’s careful for its kind when the model doesn’t say what it takes', async () => {
    const { fetch } = api(chatAnswer);
    const saved = store();
    const before = connection('openrouter', {
      capabilities: { ...DEFAULT_CAPABILITIES.openrouter, contextTokens: 1_000_000 },
    });

    const after = await changeModel(
      before,
      { id: 'wren/two', name: 'Wren 2' },
      { connections: saved, deps: deps(fetch, { [keyName('openrouter')]: KEY }) },
    );

    // The last model's million says nothing about this one.
    expect(after.capabilities.contextTokens).toBe(DEFAULT_CAPABILITIES.openrouter.contextTokens);
  });

  it('takes a free model’s word on strict schemas, so tasks that need one go elsewhere', async () => {
    const { fetch } = api(chatAnswer);
    const saved = store();
    const free = connection('openrouter', { id: FREE_CONNECTION_ID });

    const after = await changeModel(
      free,
      { id: 'wren/two:free', name: 'Wren 2', contextTokens: 64_000, structured: false },
      { connections: saved, deps: deps(fetch, { [keyName(FREE_CONNECTION_ID)]: KEY }) },
    );

    expect(after.capabilities).toEqual({
      ...DEFAULT_CAPABILITIES.openrouter,
      structured: false,
      contextTokens: 64_000,
    });
  });

  it('refuses a model that costs money on the free connection, before anything is sent', async () => {
    const { asked, fetch } = api(chatAnswer);
    const saved = store();
    const free = connection('openrouter', { id: FREE_CONNECTION_ID });

    // As from a list held for another connection, or from before a switch.
    await expect(
      changeModel(
        free,
        { id: 'heron/paid', name: 'Heron' },
        { connections: saved, deps: deps(fetch, { [keyName(FREE_CONNECTION_ID)]: KEY }) },
      ),
    ).rejects.toMatchObject({ kind: 'model-not-found' });
    expect(asked).toEqual([]);
    expect(saved.changes).toEqual([]);
  });

  it('keeps nothing when it’s stopped just as the model answers', async () => {
    const stopping = new AbortController();
    // The request has gone and its answer is on the way back when the person calls it off.
    const { asked, fetch } = api((request) => {
      stopping.abort();
      return chatAnswer(request);
    });
    const saved = store();

    await expect(
      changeModel(
        connection('openrouter'),
        { id: 'lark/seventy', name: 'Lark 70B' },
        {
          connections: saved,
          deps: deps(fetch, { [keyName('openrouter')]: KEY }),
          signal: stopping.signal,
        },
      ),
    ).rejects.toBeDefined();
    expect(asked).toHaveLength(1);
    expect(saved.changes).toEqual([]);
  });

  it('stops when asked to, sending and keeping nothing', async () => {
    const { asked, fetch } = api(chatAnswer);
    const saved = store();
    const stopped = AbortSignal.abort();

    await expect(
      changeModel(
        connection('openrouter'),
        { id: 'lark/seventy', name: 'Lark 70B' },
        {
          connections: saved,
          deps: deps(fetch, { [keyName('openrouter')]: KEY }),
          signal: stopped,
        },
      ),
    ).rejects.toMatchObject({ kind: 'cancelled' });
    expect(asked).toEqual([]);
    expect(saved.changes).toEqual([]);
  });
});
