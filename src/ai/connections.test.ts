import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { proofOf } from '../../helper/proof';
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
  type Trial,
} from './connections';
import { ProviderError, type ProviderErrorKind } from './errors';
import { NotKeptError } from './not-kept';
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

  it('asks Claude’s own app at the helper’s door, with the key made for it', async () => {
    const sent: string[] = [];
    const fetch: typeof globalThis.fetch = async (input, init) => {
      const url = input as string;
      const path = url.replace('http://127.0.0.1:47821', '');
      sent.push(`${path} ${new Headers(init?.headers).get('authorization') ?? 'no key'}`);
      if (path === '/who') {
        const { question } = JSON.parse(init?.body as string) as { question: string };
        return Response.json({ proof: await proofOf('made.for-it', 47821, question) });
      }
      return Response.json(
        path === '/state'
          ? { version: 1, standing: 'waiting', folder: '/home/ada/.fillfree/fillfree' }
          : { is: 'answered', text: 'Hello.' },
      );
    };
    const provider = await providerFor(
      connection('desktop'),
      deps(fetch, { [keyName('desktop')]: 'made.for-it' }),
    );

    expect(await provider.text(ask)).toEqual({ text: 'Hello.', model: 'Claude Sonnet' });
    expect(sent).toEqual(['/who no key', '/state Bearer made.for-it', '/ask Bearer made.for-it']);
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

  it("says what's missing: a key, an address, or Chrome’s built-in AI", async () => {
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
      get: (name) => Promise.resolve(saved.get(name)),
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

  it('says it’s what couldn’t be kept where this computer keeps nothing more', async () => {
    const full = new Connections(new SettingsRepository(db), {
      get: () => Promise.resolve(undefined),
      set: () => Promise.reject(new DOMException('No room.', 'QuotaExceededError')),
      delete: () => Promise.resolve(),
    });
    const saving = full.save(connection('gemini'), 'gemini-key-not-real');
    await expect(saving).rejects.toBeInstanceOf(NotKeptError);
    await expect(saving).rejects.toMatchObject({ cause: { name: 'QuotaExceededError' } });
    expect(await full.list()).toEqual([]);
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

    // Still first, so still the one in use.
    expect(await connections.list()).toEqual([
      connection('openai', { model: 'another-model', capabilities: roomier }),
      connection('gemini'),
    ]);
    expect((await connections.default())?.id).toBe('openai');
    expect(saved).toEqual(keys);
    await expect(connections.setModel('ollama', 'a-model', roomier)).rejects.toThrow(
      'There’s no connection ollama.',
    );
  });

  it('replaces or drops a connection’s key, and leaves the connection where it is', async () => {
    await connections.save(connection('compatible'), 'old-key-not-real');
    await connections.save(connection('gemini'), 'gemini-key-not-real');
    const before = await connections.list();

    await connections.setKey('compatible', 'new-key-not-real');
    expect(saved.get(keyName('compatible'))).toBe('new-key-not-real');
    expect(await connections.list()).toEqual(before);
    await connections.setKey('compatible');
    expect(saved.has(keyName('compatible'))).toBe(false);

    // The server is one that needs no key now, so none is missing.
    expect(await connections.list()).toEqual([connection('compatible'), connection('gemini')]);
    expect(saved.get(keyName('gemini'))).toBe('gemini-key-not-real');
    await expect(connections.setKey('ollama', 'a-key-not-real')).rejects.toThrow(
      'There’s no connection ollama.',
    );
    expect(saved.has(keyName('ollama'))).toBe(false);
  });

  it('switches the default, and refuses one it does not have', async () => {
    await connections.save(connection('gemini'), 'gemini-key-not-real');
    await connections.save(connection('ollama'));

    await connections.makeDefault('ollama');

    expect((await connections.default())?.id).toBe('ollama');
    await expect(connections.makeDefault('openai')).rejects.toThrow();
  });

  describe('signed out, where a key or a sign-in isn’t here', () => {
    const ids = async () => (await connections.connected()).map(({ id }) => id);
    const account = (tokens?: object) =>
      JSON.stringify({ hostId: 'a-host', clientId: 'a-client', ...(tokens && { tokens }) });
    const session = {
      accessToken: 'access-not-real',
      refreshToken: 'refresh-not-real',
      idToken: 'id-not-real',
      clientId: 'a-client',
      expiresAt: 1,
      scopes: [],
    };

    it('counts as connected only what has all it needs, and stands in for the one chosen', async () => {
      await connections.save(connection('ollama'));
      await connections.save(connection('gemini'), 'gemini-key-not-real');
      await connections.save(connection('chatgpt'));
      saved.set('provider:chatgpt:account', account(session));
      await connections.makeDefault('chatgpt');
      expect(await ids()).toEqual(['ollama', 'gemini', 'chatgpt']);
      expect((await connections.default())?.id).toBe('chatgpt');

      // As after a restore: a backup has no key and no sign-in in it.
      saved.clear();
      expect(await ids()).toEqual(['ollama']);
      expect((await connections.default())?.id).toBe('ollama');
      // Still theirs, for Settings to say it's signed out.
      expect((await connections.list()).map(({ id }) => id)).toEqual([
        'ollama',
        'gemini',
        'chatgpt',
      ]);

      // Signed in again, the one they chose is back in use.
      saved.set('provider:chatgpt:account', account(session));
      expect((await connections.default())?.id).toBe('chatgpt');
    });

    it('names the one to connect again: their own choice first, and none where all are here', async () => {
      await connections.save(connection('gemini'), 'gemini-key-not-real');
      await connections.save(connection('ollama'));
      await connections.save(connection('openai'), 'openai-key-not-real');
      expect(await connections.signedOut()).toBeUndefined();

      saved.clear();
      expect((await connections.signedOut())?.id).toBe('gemini');
      await connections.makeDefault('openai');
      expect((await connections.signedOut())?.id).toBe('openai');
      // Their choice is here, so it's the first of the others that isn't.
      await connections.makeDefault('ollama');
      expect((await connections.signedOut())?.id).toBe('gemini');
    });

    it('takes the ChatGPT plan for signed out once OpenAI has ended the session', async () => {
      await connections.save(connection('chatgpt'));
      saved.set('provider:chatgpt:account', account());
      expect(await ids()).toEqual([]);
      expect(await connections.default()).toBeUndefined();
    });

    it('knows a server that may go without a key was given one, and one that wasn’t', async () => {
      await connections.save(connection('compatible'), 'a-key-not-real');
      await connections.save(connection('local'));
      expect(await ids()).toEqual(['compatible', 'local']);
      saved.clear();
      expect(await ids()).toEqual(['local']);

      await connections.setKey('compatible', 'a-key-not-real');
      expect(await ids()).toEqual(['compatible', 'local']);
      // Left with none, it's one that needs none.
      await connections.setKey('compatible');
      expect(await ids()).toEqual(['compatible', 'local']);
    });

    it('leaves out one whose key can’t be read, and keeps the rest', async () => {
      const unread = new Connections(new SettingsRepository(db), {
        get: () => Promise.reject(new Error('IndexedDB closed')),
        set: () => Promise.resolve(),
        delete: () => Promise.resolve(),
      });
      await connections.save(connection('gemini'), 'gemini-key-not-real');
      await connections.save(connection('ollama'));
      expect((await unread.connected()).map(({ id }) => id)).toEqual(['ollama']);
    });

    it('saves one connected again in its own place, so the first of them stays the first', async () => {
      await connections.save(connection('gemini'), 'gemini-key-not-real');
      await connections.save(connection('ollama'));
      saved.clear();
      await connections.save(connection('gemini', { model: 'a-newer-model' }), 'a-key-not-real');
      expect((await connections.list()).map(({ id, model }) => [id, model])).toEqual([
        ['gemini', 'a-newer-model'],
        ['ollama', connection('ollama').model],
      ]);
      expect((await connections.default())?.id).toBe('gemini');
    });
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

  it('removes Claude’s desktop app with both its keys, and nobody else’s removal touches them', async () => {
    saved.set('desktop:pair', 'made.for-it');
    await connections.save(connection('desktop'), 'made.for-it');
    await connections.save(connection('gemini'), 'gemini-key-not-real');
    await connections.remove('gemini');
    expect([...saved.keys()]).toEqual(['desktop:pair', keyName('desktop')]);
    await connections.remove('desktop');
    expect([...saved.keys()]).toEqual([]);
  });

  it('forgets a chosen default that was removed, even if it is connected again', async () => {
    await connections.save(connection('gemini'), 'gemini-key-not-real');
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

  const trial: Trial = {
    messages: [{ role: 'user', content: 'Tell us a little about yourself.' }],
    keep: (answer) => (answer.includes('!') ? undefined : answer.trim()),
  };
  const failing = (kind: ProviderErrorKind) => ({ error: new ProviderError(kind, 'Not this.') });

  it('asks what it’s given in place of the plain question, and gives back what can be shown', async () => {
    const provider = scriptedProvider([{ text: ' I plan ferries. ' }]);
    await expect(testConnection(provider, undefined, trial)).resolves.toBe('I plan ferries.');
    expect(provider.requests).toEqual([{ messages: trial.messages, thinking: 'off' }]);

    // One that can't be shown still says the AI answers, so it's asked nothing more.
    const loud = scriptedProvider([{ text: 'I love ferries!' }]);
    await expect(testConnection(loud, undefined, trial)).resolves.toBeUndefined();
    expect(loud.requests).toHaveLength(1);
  });

  it.each(['bad-request', 'refused', 'too-large'] as const)(
    'asks the plain question of one that won’t do that (%s)',
    async (kind) => {
      const provider = scriptedProvider([failing(kind), { text: 'ready' }]);
      await expect(testConnection(provider, undefined, trial)).resolves.toBeUndefined();
      expect(provider.requests[1]?.messages).toEqual([
        { role: 'user', content: 'Reply with the single word: ready' },
      ]);
    },
  );

  it.each(['auth', 'quota', 'network', 'overloaded', 'cancelled'] as const)(
    'asks nothing more of one that isn’t answering (%s)',
    async (kind) => {
      const provider = scriptedProvider([failing(kind), { text: 'ready' }]);
      await expect(testConnection(provider, undefined, trial)).rejects.toMatchObject({ kind });
      expect(provider.requests).toHaveLength(1);
    },
  );
});
