import { describe, expect, it } from 'vitest';
import { changeKey, pastedKey } from './change-key';
import { keyName, type Connection } from './connection';
import { DEFAULT_CAPABILITIES, type ProviderDeps } from './connections';
import { FREE_CONNECTION_ID } from './openrouter/free-connection';
import type { ProviderKind } from './providers';

const OLD = 'old-key-for-a-test-not-real';
const NEW = 'new-key-for-a-test-not-real';

const connection = (kind: ProviderKind, extra: Partial<Connection> = {}): Connection => ({
  id: kind,
  kind,
  model: 'a-model',
  capabilities: DEFAULT_CAPABILITIES[kind],
  ...extra,
});

/**
 * A stand-in for a provider that speaks the chat endpoint: it answers whoever sends `accepts`
 * (anyone, with none), refuses the rest, and records the key each request came with.
 */
function api(accepts?: string, onAnswer: () => void = () => undefined) {
  const keys: (string | null)[] = [];
  const fetch: typeof globalThis.fetch = (input, init) => {
    // As `fetch` does: a request whose signal has stopped it is never sent.
    if (init?.signal?.aborted === true) return Promise.reject(init.signal.reason as Error);
    const key = new Headers(init?.headers).get('authorization');
    keys.push(key);
    if (accepts !== undefined && key !== `Bearer ${accepts}`) {
      return Promise.resolve(
        Response.json({ error: { message: 'No such key.' } }, { status: 401 }),
      );
    }
    onAnswer();
    return Promise.resolve(
      Response.json({
        model: 'a-model',
        choices: [{ message: { content: 'ready' }, finish_reason: 'stop' }],
      }),
    );
  };
  return { keys, fetch };
}

const deps = (fetch: typeof globalThis.fetch, kept: Record<string, string> = {}): ProviderDeps => ({
  secrets: { get: (name) => Promise.resolve(kept[name]) },
  chatgpt: { accessToken: () => Promise.resolve('chatgpt-token-not-real') },
  fetch,
});

/** The connections setting, as far as a key change writes to it. */
function store() {
  const set: { id: string; key: string | undefined }[] = [];
  return {
    set,
    setKey: (id: string, key?: string) => {
      set.push({ id, key });
      return Promise.resolve();
    },
  };
}

describe('changeKey', () => {
  it('tries the new key, not the one it has, and keeps it once the provider answers', async () => {
    const { keys, fetch } = api(NEW);
    const kept = store();

    await changeKey(connection('openrouter'), `  ${NEW}\n`, {
      connections: kept,
      deps: deps(fetch, { [keyName('openrouter')]: OLD }),
    });

    // As pasted, less the space round it.
    expect(keys).toEqual([`Bearer ${NEW}`]);
    expect(kept.set).toEqual([{ id: 'openrouter', key: NEW }]);
  });

  it('keeps the key it had when the provider refuses the new one', async () => {
    const { fetch } = api(OLD);
    const kept = store();

    await expect(
      changeKey(connection('openrouter'), NEW, {
        connections: kept,
        deps: deps(fetch, { [keyName('openrouter')]: OLD }),
      }),
    ).rejects.toMatchObject({ kind: 'auth' });
    expect(kept.set).toEqual([]);
  });

  it('says it couldn’t be kept, where it answered and this computer had no room for it', async () => {
    const full = new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    await expect(
      changeKey(connection('openrouter'), NEW, {
        connections: { setKey: () => Promise.reject(full) },
        deps: deps(api(NEW).fetch, { [keyName('openrouter')]: OLD }),
      }),
    ).rejects.toMatchObject({ name: 'NotKeptError', cause: full });
  });

  it('for a server that asks for no key any more, tries without one and drops the old', async () => {
    const { keys, fetch } = api();
    const kept = store();
    const server = connection('compatible', { baseUrl: 'https://llm.example.com/v1' });

    await changeKey(server, '   ', {
      connections: kept,
      deps: deps(fetch, { [keyName('compatible')]: OLD }),
    });

    expect(keys).toEqual([null]);
    expect(kept.set).toEqual([{ id: 'compatible', key: undefined }]);
  });

  it('refuses no key at all for a provider that always needs one, with nothing sent', async () => {
    const { keys, fetch } = api();
    const kept = store();

    await expect(
      changeKey(connection('gemini'), ' ', { connections: kept, deps: deps(fetch) }),
    ).rejects.toMatchObject({ kind: 'auth', message: 'Gemini needs a key.' });
    expect(keys).toEqual([]);
    expect(kept.set).toEqual([]);
  });

  it.each([
    ['a ChatGPT plan, which is signed in to', connection('chatgpt')],
    ['Ollama, which takes none', connection('ollama')],
    ['Chrome’s built-in AI', connection('chrome-ai')],
    ['Claude’s desktop app, whose key fillfree made', connection('desktop')],
    [
      'the free OpenRouter connection, whose key was signed in for',
      connection('openrouter', { id: FREE_CONNECTION_ID }),
    ],
  ])('refuses a pasted key for %s, with nothing sent or kept', async (_, target) => {
    const { keys, fetch } = api();
    const kept = store();

    expect(pastedKey(target)).toBe('never');
    await expect(
      changeKey(target, NEW, { connections: kept, deps: deps(fetch) }),
    ).rejects.toMatchObject({ kind: 'auth' });
    expect(keys).toEqual([]);
    expect(kept.set).toEqual([]);
  });

  it('keeps nothing when it’s stopped just as the provider answers', async () => {
    const stopping = new AbortController();
    const { keys, fetch } = api(NEW, () => {
      stopping.abort();
    });
    const kept = store();

    await expect(
      changeKey(connection('openrouter'), NEW, {
        connections: kept,
        deps: deps(fetch, { [keyName('openrouter')]: OLD }),
        signal: stopping.signal,
      }),
    ).rejects.toBeDefined();
    expect(keys).toHaveLength(1);
    expect(kept.set).toEqual([]);
  });

  it('says which connections take a pasted key', () => {
    expect(pastedKey(connection('openai'))).toBe('always');
    expect(pastedKey(connection('openrouter'))).toBe('always');
    expect(pastedKey(connection('local'))).toBe('maybe');
    expect(pastedKey(connection('compatible'))).toBe('maybe');
    expect(pastedKey(connection('lm-studio'))).toBe('never');
  });
});
