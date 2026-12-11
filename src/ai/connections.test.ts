import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLogSink } from '../lib/logger';
import { AppDb } from '../storage/db';
import { SettingsRepository } from '../storage/settings';
import { FREE_CONNECTION_ID, keyName, type Connection } from './connection';
import {
  Connections,
  DEFAULT_CAPABILITIES,
  providerFor,
  testConnection,
  type ProviderDeps,
} from './connections';
import type { ProviderKind } from './providers';
import { scriptedProvider } from './scripted-provider';

const connection = (kind: ProviderKind, extra: Partial<Connection> = {}): Connection => ({
  id: kind,
  kind,
  model: 'a-model',
  capabilities: DEFAULT_CAPABILITIES[kind],
  ...extra,
});

/** Records where each request goes, and answers every one with a server error. */
function recorder() {
  const sent: { url: string; headers: Headers }[] = [];
  const fetch: typeof globalThis.fetch = (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    sent.push({
      url,
      headers: new Headers(init?.headers ?? (input instanceof Request ? input.headers : {})),
    });
    return Promise.resolve(new Response('{}', { status: 500 }));
  };
  return { sent, fetch };
}

const deps = (fetch: typeof globalThis.fetch, keys: Record<string, string> = {}): ProviderDeps => ({
  secrets: { get: (name) => Promise.resolve(keys[name]) },
  chatgpt: { accessToken: () => Promise.resolve('chatgpt-token-not-real') },
  fetch,
});
const ask = { messages: [{ role: 'user' as const, content: 'Hi' }] };

describe('providerFor', () => {
  it.each([
    ['gemini', 'https://generativelanguage.googleapis.com/v1beta/models/a-model:generateContent'],
    ['openai', 'https://api.openai.com/v1/responses'],
    ['anthropic', 'https://api.anthropic.com/v1/messages'],
    ['ollama', 'http://localhost:11434/v1/chat/completions'],
    ['lm-studio', 'http://localhost:1234/v1/chat/completions'],
    ['openrouter', 'https://openrouter.ai/api/v1/chat/completions'],
    ['chatgpt', 'https://api.openai.com/v1/responses'],
  ] as const)('sends %s requests where that provider answers', async (kind, url) => {
    const { sent, fetch } = recorder();
    const provider = await providerFor(
      connection(kind),
      deps(fetch, { [keyName(kind)]: 'test-key-not-real' }),
    );

    await provider.text(ask).catch(() => undefined);

    expect(provider.ref.kind).toBe(kind);
    expect(sent[0]?.url).toBe(url);
  });

  it('writes a request the provider refuses to the console, with its answer', async () => {
    const body = '{"error":{"message":"A made-up reason.","code":"made_up_code"}}';
    const fetch: typeof globalThis.fetch = () =>
      Promise.resolve(new Response(body, { status: 400 }));
    const lines: string[] = [];
    const restore = setLogSink((_level, message, details) => {
      lines.push(message, JSON.stringify(details));
    });
    try {
      const provider = await providerFor(connection('chatgpt'), deps(fetch));
      await expect(provider.text(ask)).rejects.toMatchObject({ kind: 'bad-request' });
    } finally {
      restore();
    }

    expect(lines[0]).toBe('AI request failed: chatgpt, text, bad-request');
    expect(lines[1]).toContain('A made-up reason.');
  });

  it("sends a provider's own key, and only its own", async () => {
    const { sent, fetch } = recorder();
    const keys = {
      [keyName('openai')]: 'openai-key-not-real',
      [keyName('gemini')]: 'gemini-key-not-real',
    };

    await (
      await providerFor(connection('openai'), deps(fetch, keys))
    )
      .text(ask)
      .catch(() => undefined);
    await (
      await providerFor(connection('gemini'), deps(fetch, keys))
    )
      .text(ask)
      .catch(() => undefined);

    expect(sent[0]?.headers.get('authorization')).toBe('Bearer openai-key-not-real');
    expect(sent[1]?.headers.get('x-goog-api-key')).toBe('gemini-key-not-real');
  });

  it.each(['openai', 'gemini', 'anthropic', 'chatgpt'] as const)(
    'keeps the label the person gave the %s connection, so two can be told apart',
    async (kind) => {
      const { sent, fetch } = recorder();
      const keys = { [keyName('work')]: 'key-not-real' };

      const provider = await providerFor(
        connection(kind, { id: 'work', label: 'Work' }),
        deps(fetch, keys),
      );

      expect(provider.ref).toEqual({ kind, label: 'Work' });
      // Named, it still works as the provider it is.
      await provider.text(ask).catch(() => undefined);
      expect(sent).toHaveLength(1);
    },
  );

  it('names a custom endpoint by its host and the label the person gave it', async () => {
    const { fetch } = recorder();
    const custom = connection('compatible', {
      label: 'Work server',
      baseUrl: 'https://llm.example.com/v1',
    });

    expect((await providerFor(custom, deps(fetch))).ref).toEqual({
      kind: 'compatible',
      label: 'Work server',
      host: 'llm.example.com',
    });
  });

  it("says what's missing: a key, an address, or Chrome's built-in AI", async () => {
    const { fetch } = recorder();

    await expect(providerFor(connection('anthropic'), deps(fetch))).rejects.toMatchObject({
      kind: 'auth',
    });
    await expect(providerFor(connection('compatible'), deps(fetch))).rejects.toMatchObject({
      kind: 'bad-request',
    });
    await expect(providerFor(connection('chrome-ai'), deps(fetch))).rejects.toMatchObject({
      kind: 'unavailable',
    });
  });
});

describe('providerFor, as a free model is taken away', () => {
  /** OpenRouter's stand-in: `gone` answers 404, the account lists `listed`, the rest answer. */
  function openRouter(gone: string, listed: string[]) {
    const asked: string[] = [];
    const fetch: typeof globalThis.fetch = (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.endsWith('/models/user?sort=most-popular')) {
        const data = listed.map((id) => ({
          id,
          name: id,
          supported_parameters: ['structured_outputs'],
        }));
        return Promise.resolve(Response.json({ data }));
      }
      const body = typeof init?.body === 'string' ? init.body : '{}';
      const { model } = JSON.parse(body) as { model: string };
      asked.push(model);
      return Promise.resolve(
        model === gone
          ? Response.json(
              { error: { message: `No endpoints found for ${gone}.`, code: 404 } },
              { status: 404 },
            )
          : Response.json({
              model,
              choices: [{ message: { content: 'ready' }, finish_reason: 'stop' }],
            }),
      );
    };
    return { asked, fetch };
  }
  const free = {
    ...connection('openrouter', { id: FREE_CONNECTION_ID, model: 'heron/lark:free' }),
    capabilities: { ...DEFAULT_CAPABILITIES.openrouter, structured: true },
  };
  const keys = { [keyName(FREE_CONNECTION_ID)]: 'free-key-not-real' };

  it('gives the free connection’s gone model way to the account’s next free one, kept on the connection', async () => {
    const { asked, fetch } = openRouter('heron/lark:free', ['heron/lark:free', 'finch/three:free']);
    const keepModel = vi.fn(() => Promise.resolve());

    const provider = await providerFor(free, { ...deps(fetch, keys), keepModel });

    expect((await provider.text(ask)).text).toBe('ready');
    expect(asked).toEqual(['heron/lark:free', 'finch/three:free']);
    expect(keepModel.mock.calls).toEqual([
      [FREE_CONNECTION_ID, 'finch/three:free', expect.objectContaining({ structured: true })],
    ]);
  });

  it('leaves it gone where nothing keeps the model, as connecting and testing do', async () => {
    const { asked, fetch } = openRouter('heron/lark:free', ['heron/lark:free', 'finch/three:free']);

    const provider = await providerFor(free, deps(fetch, keys));

    await expect(provider.text(ask)).rejects.toMatchObject({ kind: 'model-not-found' });
    expect(asked).toEqual(['heron/lark:free']);
  });
});

describe('Connections', () => {
  let db: AppDb;
  let saved: Map<string, string>;
  let connections: Connections;
  beforeEach(() => {
    db = new AppDb(crypto.randomUUID());
    saved = new Map();
    connections = new Connections(new SettingsRepository(db), {
      set: (name, value) => {
        saved.set(name, value);
        return Promise.resolve();
      },
      delete: (name) => {
        saved.delete(name);
        return Promise.resolve();
      },
    });
  });
  afterEach(async () => {
    db.close();
    await Dexie.delete(db.name);
  });

  it('keeps each connection with its key, and the first is the default until one is chosen', async () => {
    await connections.save(connection('gemini'), 'gemini-key-not-real');
    await connections.save(connection('ollama'));

    expect((await connections.list()).map(({ id }) => id)).toEqual(['gemini', 'ollama']);
    expect(saved.get(keyName('gemini'))).toBe('gemini-key-not-real');
    expect((await connections.default())?.id).toBe('gemini');
  });

  it('keeps only the key a connection was tested with: connecting again with none drops the old one', async () => {
    await connections.save(
      connection('compatible', { baseUrl: 'https://a.example.com/v1' }),
      'key-for-a-not-real',
    );

    await connections.save(connection('compatible', { baseUrl: 'https://b.example.com/v1' }));

    // The old key would otherwise go to the new address.
    expect(saved.has(keyName('compatible'))).toBe(false);
    expect(await connections.list()).toEqual([
      connection('compatible', { baseUrl: 'https://b.example.com/v1' }),
    ]);
  });

  it('changes a connection’s model where it stands, and leaves its key alone', async () => {
    await connections.save(connection('openai'), 'openai-key-not-real');
    await connections.save(connection('gemini'), 'gemini-key-not-real');
    const keys = new Map(saved);
    const roomier = { ...DEFAULT_CAPABILITIES.openai, contextTokens: 400_000 };

    await connections.setModel('openai', 'another-model', roomier);

    // Still first, so still the one in use: saving it again would have moved it to the end.
    expect(await connections.list()).toEqual([
      connection('openai', { model: 'another-model', capabilities: roomier }),
      connection('gemini'),
    ]);
    expect((await connections.default())?.id).toBe('openai');
    expect(saved).toEqual(keys);
    await expect(connections.setModel('ollama', 'a-model', roomier)).rejects.toThrow(
      "There's no connection ollama.",
    );
  });

  it('replaces or drops a connection’s key, and leaves the connection where it is', async () => {
    await connections.save(connection('compatible'), 'old-key-not-real');
    await connections.save(connection('gemini'), 'gemini-key-not-real');
    const before = await connections.list();

    await connections.setKey('compatible', 'new-key-not-real');
    expect(saved.get(keyName('compatible'))).toBe('new-key-not-real');
    await connections.setKey('compatible');
    expect(saved.has(keyName('compatible'))).toBe(false);

    expect(await connections.list()).toEqual(before);
    expect(saved.get(keyName('gemini'))).toBe('gemini-key-not-real');
    await expect(connections.setKey('ollama', 'a-key-not-real')).rejects.toThrow(
      "There's no connection ollama.",
    );
    expect(saved.has(keyName('ollama'))).toBe(false);
  });

  it('switches the default, and refuses one it does not have', async () => {
    await connections.save(connection('gemini'));
    await connections.save(connection('ollama'));

    await connections.makeDefault('ollama');

    expect((await connections.default())?.id).toBe('ollama');
    await expect(connections.makeDefault('openai')).rejects.toThrow();
  });

  it('removes a connection with its key, and the next one takes over as default', async () => {
    await connections.save(connection('gemini'), 'gemini-key-not-real');
    await connections.save(connection('ollama'));

    await connections.remove('gemini');

    expect((await connections.list()).map(({ id }) => id)).toEqual(['ollama']);
    expect(saved.has(keyName('gemini'))).toBe(false);
    expect((await connections.default())?.id).toBe('ollama');
    await connections.remove('ollama');
    expect(await connections.default()).toBeUndefined();
  });

  it('forgets a chosen default that was removed, even if it is connected again', async () => {
    await connections.save(connection('gemini'));
    await connections.save(connection('ollama'));
    await connections.makeDefault('ollama');

    await connections.remove('ollama');
    await connections.save(connection('ollama'));

    expect((await connections.default())?.id).toBe('gemini');
  });

  it('keeps when each used-up free allowance comes back, letting go of those back already', async () => {
    const now = Date.UTC(2026, 11, 2, 15);
    await connections.spend('free', now - 1, now - 2);
    await connections.spend('google', Date.UTC(2026, 11, 3, 8), now);
    await connections.spend('openrouter-free', Date.UTC(2026, 11, 3), now);

    expect(await connections.spent()).toEqual({
      google: Date.UTC(2026, 11, 3, 8),
      'openrouter-free': Date.UTC(2026, 11, 3),
    });
  });

  it('asks a connection again once it’s saved again, given a new key or model, or removed', async () => {
    const later = Date.now() + 3_600_000;
    for (const each of ['google', 'free', 'local', 'gone', 'kept']) {
      await connections.save(connection('gemini', { id: each }), 'key-not-real');
      await connections.spend(each, later);
      await connections.keepLimit(each, 250);
    }

    await connections.save(connection('gemini', { id: 'google' }), 'another-key-not-real');
    await connections.setKey('free', 'a-fresh-key-not-real');
    await connections.setModel('local', 'another-model', connection('gemini').capabilities);
    await connections.remove('gone');

    expect(await connections.spent()).toEqual({ kept: later });
    // The limit it was told goes too: a new key or model may hold another.
    expect(await connections.limits()).toEqual({ kept: 250 });
  });

  it('keeps the day’s limit each connection’s provider named, the latest for each', async () => {
    await connections.keepLimit('google', 250);
    await connections.keepLimit(FREE_CONNECTION_ID, 50);
    await connections.keepLimit(FREE_CONNECTION_ID, 1_000);

    expect(await connections.limits()).toEqual({ google: 250, [FREE_CONNECTION_ID]: 1_000 });
  });

  it('keeps the connections it can read when one stored entry is broken', async () => {
    await db.settings.put({
      key: 'aiConnections',
      value: [connection('gemini'), { id: 'x', kind: 'not-a-provider' }],
    });

    expect((await connections.list()).map(({ id }) => id)).toEqual(['gemini']);
  });
});

describe('testConnection', () => {
  it('passes when the provider answers, and fails when it answers with nothing', async () => {
    await expect(testConnection(scriptedProvider([{ text: 'ready' }]))).resolves.toBeUndefined();
    await expect(testConnection(scriptedProvider([{ text: '  ' }]))).rejects.toMatchObject({
      kind: 'invalid-output',
    });
  });
});
