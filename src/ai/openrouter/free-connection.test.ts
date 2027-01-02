import { describe, expect, it } from 'vitest';
import type { Connection } from '../connection';
import type { SignInTabs } from '../sign-in-tab';
import type { ConnectBrowser } from './connect';
import { connectFreeOpenRouter, FREE_CONNECTION_ID, freeConnection } from './free-connection';
import { KEYS_URL } from './sign-in';

const KEY = 'sk-or-v1-test-not-a-real-key-0001';

/** How a free model answers the small request that tests it. */
type Outcome = 'answers' | 'busy' | 'gone' | 'down' | 'refuses-key' | 'day-used-up';

const FAILURES: Record<Exclude<Outcome, 'answers'>, Response> = {
  // Rate-limited upstream, as OpenRouter's free models often are.
  busy: Response.json(
    { error: { message: 'Provider returned error', code: 429 } },
    { status: 429 },
  ),
  gone: Response.json({ error: { message: 'No endpoints found for this model' } }, { status: 404 }),
  down: Response.json({ error: { message: 'Upstream error' } }, { status: 502 }),
  'refuses-key': Response.json({ error: { message: 'User not found.' } }, { status: 401 }),
  'day-used-up': Response.json(
    { error: { message: 'Rate limit exceeded: free-models-per-day. Up to 50 requests per day.' } },
    { status: 429 },
  ),
};

/**
 * A stand-in for OpenRouter's API once the person is signed in: the account's models, most used
 * first, and its chat endpoint, where each model answers as `outcomes` says.
 */
function openRouter(
  models: readonly { id: string; structured?: boolean }[],
  outcomes: Readonly<Record<string, Outcome>> = {},
) {
  const tested: string[] = [];
  const keys: (string | null)[] = [];
  const fetch: typeof globalThis.fetch = (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    keys.push(new Headers(init?.headers).get('authorization'));
    if (url.startsWith('https://openrouter.ai/api/v1/models/user')) {
      const data = models.map(({ id, structured = false }) => ({
        id,
        name: id,
        context_length: 64_000,
        supported_parameters: structured ? ['tools', 'structured_outputs'] : ['tools'],
      }));
      return Promise.resolve(Response.json({ data, total_count: data.length, links: {} }));
    }
    const { model } = JSON.parse(typeof init?.body === 'string' ? init.body : '{}') as {
      model: string;
    };
    tested.push(model);
    const outcome = outcomes[model] ?? 'answers';
    return Promise.resolve(
      outcome === 'answers'
        ? Response.json({
            model,
            choices: [{ message: { content: 'ready' }, finish_reason: 'stop' }],
          })
        : FAILURES[outcome].clone(),
    );
  };
  return { fetch, tested, keys };
}

/** The connections setting, as far as connecting saves to it. */
function connections(before: Connection[] = []) {
  const saved: { connection: Connection; key: string | undefined }[] = [];
  return {
    saved,
    list: () => Promise.resolve(before),
    save: (connection: Connection, key?: string) => {
      saved.push({ connection, key });
      return Promise.resolve();
    },
  };
}

describe('connecting OpenRouter with a free model', () => {
  it('saves the first free model that answers, with the key', async () => {
    const api = openRouter([{ id: 'lark/eight:free', structured: true }, { id: 'wren/two:free' }]);
    const store = connections();

    const { connection, waits } = await freeConnection(KEY, {
      connections: store,
      fetch: api.fetch,
    });

    expect(waits).toBeUndefined();
    expect(connection).toEqual({
      id: FREE_CONNECTION_ID,
      kind: 'openrouter',
      model: 'lark/eight:free',
      capabilities: { strong: true, structured: true, streaming: true, contextTokens: 64_000 },
    });
    expect(store.saved).toEqual([{ connection, key: KEY }]);
    expect(api.tested).toEqual(['lark/eight:free']);
    expect(api.keys.every((header) => header === `Bearer ${KEY}`)).toBe(true);
  });

  it("moves on from a free model that's busy, gone or down, and says which take a strict schema", async () => {
    const api = openRouter(
      [
        { id: 'lark/eight:free', structured: true },
        { id: 'heron/one:free', structured: true },
        { id: 'wren/two:free' },
      ],
      { 'lark/eight:free': 'busy', 'heron/one:free': 'gone' },
    );
    const store = connections();

    const { connection, waits } = await freeConnection(KEY, {
      connections: store,
      fetch: api.fetch,
    });

    expect(api.tested).toEqual(['lark/eight:free', 'heron/one:free', 'wren/two:free']);
    expect(connection.model).toBe('wren/two:free');
    // One that answered is no reason to say another was busy.
    expect(waits).toBeUndefined();
    // The router won't send it a task that needs a strict JSON schema.
    expect(connection.capabilities.structured).toBe(false);
    expect(store.saved).toHaveLength(1);
  });

  it('signing in again, tries the model they had first, while it’s still free', async () => {
    const api = openRouter([{ id: 'lark/eight:free' }, { id: 'wren/two:free' }]);
    const { connection: first } = await freeConnection(KEY, {
      connections: connections(),
      fetch: api.fetch,
    });
    const had = (model: string) => connections([{ ...first, model }]);
    const { connection: again } = await freeConnection(KEY, {
      connections: had('wren/two:free'),
      fetch: api.fetch,
    });
    expect(again.model).toBe('wren/two:free');
    const { connection: gone } = await freeConnection(KEY, {
      connections: had('gone/one:free'),
      fetch: api.fetch,
    });
    expect(gone.model).toBe('lark/eight:free');
    expect(api.tested).toEqual(['lark/eight:free', 'wren/two:free', 'lark/eight:free']);
  });

  it("tries three at most, so a bad hour doesn't use up the person's free requests", async () => {
    const models = ['a', 'b', 'c', 'd'].map((name) => ({ id: `${name}/model:free` }));
    const api = openRouter(models, Object.fromEntries(models.map(({ id }) => [id, 'down'])));
    const store = connections();

    // They're signed in all the same: the connection's kept for when a model can answer.
    await expect(
      freeConnection(KEY, { connections: store, fetch: api.fetch }),
    ).resolves.toMatchObject({
      connection: { model: 'a/model:free' },
      waits: { kind: 'overloaded' },
    });
    expect(api.tested).toHaveLength(3);
    expect(store.saved).toMatchObject([{ connection: { model: 'a/model:free' }, key: KEY }]);
  });

  it('stops at once when the key is refused, and keeps nothing', async () => {
    const api = openRouter([{ id: 'lark/eight:free' }, { id: 'wren/two:free' }], {
      'lark/eight:free': 'refuses-key',
    });
    const store = connections();

    await expect(
      freeConnection(KEY, { connections: store, fetch: api.fetch }),
    ).rejects.toMatchObject({ kind: 'auth' });
    expect(api.tested).toEqual(['lark/eight:free']);
    expect(store.saved).toEqual([]);
  });

  it('stops at once when the day of free requests is used up, and keeps the sign-in', async () => {
    const api = openRouter([{ id: 'lark/eight:free' }, { id: 'wren/two:free' }], {
      'lark/eight:free': 'day-used-up',
    });
    const store = connections();

    await expect(
      freeConnection(KEY, { connections: store, fetch: api.fetch }),
    ).resolves.toMatchObject({ waits: { kind: 'quota' } });
    expect(api.tested).toEqual(['lark/eight:free']);
    expect(store.saved).toMatchObject([{ connection: { model: 'lark/eight:free' }, key: KEY }]);
  });

  it("says so when the account's privacy settings leave it no free model", async () => {
    const api = openRouter([{ id: 'lark/eight' }]);
    const store = connections();

    await expect(
      freeConnection(KEY, { connections: store, fetch: api.fetch }),
    ).rejects.toMatchObject({ reason: 'no-free-models', kind: 'model-not-found' });
    expect(api.tested).toEqual([]);
    expect(store.saved).toEqual([]);
  });

  it("asks for OpenRouter's sites from the click, before anything else", async () => {
    const asked: string[][] = [];
    const browser: ConnectBrowser = {
      permissions: {
        request: ({ origins }) => {
          asked.push(origins);
          return Promise.resolve(false);
        },
      },
      tabs: {
        create: () => Promise.reject(new Error('No tab should open')),
        remove: () => Promise.resolve(),
        onUpdated: { addListener: () => undefined, removeListener: () => undefined },
        onRemoved: { addListener: () => undefined, removeListener: () => undefined },
      },
    };
    const store = connections();

    const connecting = connectFreeOpenRouter(browser, { connections: store });
    expect(asked).toHaveLength(1);

    await expect(connecting).rejects.toMatchObject({ reason: 'no-access' });
    expect(store.saved).toEqual([]);
  });

  it('says when the sign-in is done, before it tries a free model', async () => {
    const order: string[] = [];
    const api = openRouter([{ id: 'lark/eight:free', structured: true }]);
    const fetch: typeof globalThis.fetch = (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url === KEYS_URL) {
        order.push('key');
        return Promise.resolve(Response.json({ key: KEY }));
      }
      if (url.endsWith('/chat/completions')) order.push('tried a model');
      return api.fetch(input, init);
    };
    // A tab that comes back from OpenRouter's page with a code for the sign-in it was opened for.
    const updated = new Set<Parameters<SignInTabs['onUpdated']['addListener']>[0]>();
    const tabs: SignInTabs = {
      create: ({ url }) => {
        const asked = new URL(url).searchParams;
        const answer = `${asked.get('callback_url') ?? ''}?code=c1&state=${asked.get('state') ?? ''}`;
        setTimeout(() => {
          for (const listener of updated) listener(1, { url: answer }, { url: answer });
        });
        return Promise.resolve({ id: 1 });
      },
      remove: () => Promise.resolve(),
      onUpdated: { addListener: (l) => updated.add(l), removeListener: (l) => updated.delete(l) },
      onRemoved: { addListener: () => undefined, removeListener: () => undefined },
    };

    await connectFreeOpenRouter(
      { permissions: { request: () => Promise.resolve(true) }, tabs },
      {
        connections: connections(),
        fetch,
        port: () => 54_321,
        onSignedIn: () => order.push('signed in'),
        onTrying: () => order.push('trying'),
      },
    );

    expect(order).toEqual(['key', 'signed in', 'trying', 'tried a model']);
  });
});
