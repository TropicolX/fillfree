import { describe, expect, it, vi } from 'vitest';
import type { Connection } from './connection';
import { DEFAULT_CAPABILITIES } from './connections';
import { ProviderError } from './errors';
import { FREE_CONNECTION_ID } from './openrouter/free-connection';
import { NoRouteError, type Task } from './run-task';
import { scriptedProvider, type ScriptedProvider } from './scripted-provider';
import type { Spent } from './spent';
import { runOnYourAi, type YourConnections } from './your-ai';

const connection = (id: string, kind: Connection['kind']): Connection => ({
  id,
  kind,
  model: `${id}-model`,
  capabilities: DEFAULT_CAPABILITIES[kind],
});

/** A strong task that asks for a fixed shape, as the resume fill does. */
const task: Task<string> = {
  name: 'test task',
  needs: { strong: true, structured: true },
  run: async (provider) => {
    const { text, model } = await provider.text({ messages: [] });
    return { value: `${provider.id}: ${text}`, model };
  },
};

const log = { record: () => Promise.resolve() };

/**
 * The person's connections as fillfree keeps them, with what's used up for now: all of them
 * connected, but for the ones named as signed out.
 */
function connectionsOf(
  list: Connection[],
  chosen?: Connection,
  spent: Spent = {},
  signedOut: readonly string[] = [],
) {
  const spends: [string, number][] = [];
  const limits: [string, number][] = [];
  const connections: YourConnections = {
    list: () => Promise.resolve(list),
    connected: () => Promise.resolve(list.filter(({ id }) => !signedOut.includes(id))),
    default: () => Promise.resolve(chosen),
    spent: () => Promise.resolve(spent),
    spend: (id, until) => {
      spends.push([id, until]);
      return Promise.resolve();
    },
    keepLimit: (id, limit) => {
      limits.push([id, limit]);
      return Promise.resolve();
    },
  };
  return { connections, spends, limits };
}

describe("running a task on the person's AI", () => {
  it("uses their default when it can take the task, and leaves out one that can't be set up", async () => {
    const { connections } = connectionsOf(
      [
        connection('broken', 'openai'),
        connection('free', 'openrouter'),
        connection('mine', 'anthropic'),
      ],
      connection('mine', 'anthropic'),
    );
    const build = (each: Connection) =>
      each.id === 'broken'
        ? Promise.reject(new ProviderError('auth', 'No key.'))
        : Promise.resolve(
            scriptedProvider([{ text: 'done' }], {
              id: each.id,
              ref: { kind: each.kind },
              capabilities: each.capabilities,
            }),
          );
    const onSending = vi.fn();

    expect(await runOnYourAi(task, { connections, build, log, onSending })).toBe('mine: done');
    expect(onSending).toHaveBeenCalledOnce();
  });

  it('tries a dropped connection again only where the task says it’s safe to', async () => {
    const { connections } = connectionsOf([connection('mine', 'anthropic')]);
    const build = (each: Connection) =>
      Promise.resolve(
        scriptedProvider(
          [{ error: new ProviderError('network', 'Connection error.') }, { text: 'done' }],
          { id: each.id, ref: { kind: each.kind }, capabilities: each.capabilities },
        ),
      );
    vi.useFakeTimers();
    try {
      const retried = runOnYourAi(task, { connections, build, log, retryOn: ['network'] });
      await vi.runAllTimersAsync();
      expect(await retried).toBe('mine: done');
    } finally {
      vi.useRealTimers();
    }
    await expect(runOnYourAi(task, { connections, build, log })).rejects.toMatchObject({
      kind: 'network',
    });
  });

  it('leaves out the ones signed out, and says so where that’s all of them', async () => {
    const [mine, free] = [connection('mine', 'anthropic'), connection('free', 'openrouter')];
    const build = vi.fn((each: Connection) =>
      Promise.resolve(
        scriptedProvider([{ text: 'done' }], {
          id: each.id,
          ref: { kind: each.kind },
          capabilities: each.capabilities,
        }),
      ),
    );
    const one = connectionsOf([mine, free], free, {}, ['mine']);
    expect(await runOnYourAi(task, { connections: one.connections, build, log })).toBe(
      'free: done',
    );
    expect(build.mock.calls.map(([{ id }]) => id)).toEqual(['free']);

    const both = connectionsOf([mine, free], undefined, {}, ['mine', 'free']);
    await expect(runOnYourAi(task, { connections: both.connections, build, log })).rejects.toEqual(
      new NoRouteError('signed-out'),
    );
  });

  it('logs its requests against the application it’s for', async () => {
    const { connections } = connectionsOf([connection('mine', 'anthropic')]);
    const build = (each: Connection) =>
      Promise.resolve(
        scriptedProvider([{ text: 'done' }], {
          id: each.id,
          ref: { kind: each.kind },
          capabilities: each.capabilities,
        }),
      );
    const record = vi.fn(() => Promise.resolve());
    const application = { address: 'https://jobs.example/harbour-pilot', title: 'Harbour Pilot' };

    await runOnYourAi(task, { connections, build, log: { record }, application });
    expect(record).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ application }));
  });

  it('sends nothing, and says nothing is being sent, when no connected AI can take it', async () => {
    const chrome = connection('chrome-ai', 'chrome-ai');
    const provider = scriptedProvider([], { id: 'chrome-ai', capabilities: chrome.capabilities });
    const onSending = vi.fn();

    await expect(
      runOnYourAi(task, {
        connections: connectionsOf([chrome], chrome).connections,
        build: () => Promise.resolve(provider),
        log,
        onSending,
      }),
    ).rejects.toEqual(new NoRouteError('needs-stronger'));
    expect(onSending).not.toHaveBeenCalled();
    expect(provider.requests).toHaveLength(0);
  });
});

describe("Chrome’s built-in AI beside the person's AI", () => {
  /** A light task, as the why card's draft is. */
  const light: Task<string> = { ...task, name: 'why draft', needs: { inputTokens: 800 } };
  const free = connection(FREE_CONNECTION_ID, 'openrouter');
  const build = (each: Connection) =>
    Promise.resolve(
      scriptedProvider([{ text: 'done' }], {
        id: each.id,
        ref: { kind: each.kind },
        capabilities: each.capabilities,
      }),
    );
  const ready = () =>
    scriptedProvider([{ text: 'done' }], {
      id: 'on-device',
      ref: { kind: 'chrome-ai' },
      capabilities: DEFAULT_CAPABILITIES['chrome-ai'],
    });

  it('takes their light tasks where it’s ready on this device', async () => {
    const onDevice = ready();
    const { connections } = connectionsOf([free], free);

    expect(
      await runOnYourAi(light, {
        connections,
        build,
        onDevice: () => Promise.resolve(onDevice),
        log,
      }),
    ).toBe('on-device: done');
    // Not their strong ones.
    expect(
      await runOnYourAi(task, {
        connections,
        build,
        onDevice: () => Promise.resolve(ready()),
        log,
      }),
    ).toBe(`${FREE_CONNECTION_ID}: done`);
  });

  it('changes nothing where it isn’t ready, or can’t be asked', async () => {
    const { connections } = connectionsOf([free], free);

    for (const onDevice of [
      () => Promise.resolve(undefined),
      () => Promise.reject(new Error('LanguageModel threw')),
    ]) {
      expect(await runOnYourAi(light, { connections, build, onDevice, log })).toBe(
        `${FREE_CONNECTION_ID}: done`,
      );
    }
  });

  it('joins no one where they chose no AI, and isn’t added twice where it’s theirs', async () => {
    const onDevice = vi.fn(() => Promise.resolve(ready()));
    const out = connectionsOf([free], undefined, {}, [free.id]).connections;
    await expect(runOnYourAi(light, { connections: out, build, onDevice, log })).rejects.toEqual(
      new NoRouteError('signed-out'),
    );
    await expect(
      runOnYourAi(light, { connections: connectionsOf([]).connections, build, onDevice, log }),
    ).rejects.toEqual(new NoRouteError('none-connected'));

    const theirs = connection('nano', 'chrome-ai');
    const { connections } = connectionsOf([free, theirs], free);
    expect(await runOnYourAi(light, { connections, build, onDevice, log })).toBe('nano: done');
    expect(onDevice).not.toHaveBeenCalled();
  });
});

describe("running a task on the person's AI while a free allowance is used up", () => {
  const MIDNIGHT_UTC = Date.UTC(2099, 0, 1);
  const free = connection(FREE_CONNECTION_ID, 'openrouter');
  const google = connection('google', 'gemini');
  const mine = connection('mine', 'anthropic');

  /** Each connection as a provider playing its own script, so a test can see what each was asked. */
  function playing(scripts: Record<string, ScriptedProvider>) {
    return (each: Connection) => {
      const provider = scripts[each.id];
      return provider ? Promise.resolve(provider) : Promise.reject(new Error('Not set up.'));
    };
  }
  const as = (each: Connection, steps: Parameters<typeof scriptedProvider>[0]) =>
    scriptedProvider(steps, {
      id: each.id,
      ref: { kind: each.kind },
      capabilities: each.capabilities,
    });

  it('keeps the used-up allowance for every page, as the AI says when it comes back and how much it holds, and moves the task to the next free one', async () => {
    const usedUp = new ProviderError('quota', "Today's free requests are used up.", {
      resetsAt: MIDNIGHT_UTC,
      limit: 50,
    });
    const scripts = {
      [FREE_CONNECTION_ID]: as(free, [{ error: usedUp }]),
      google: as(google, [{ text: 'done' }]),
      mine: as(mine, []),
    };
    const { connections, spends, limits } = connectionsOf([mine, google, free], free);

    expect(await runOnYourAi(task, { connections, build: playing(scripts), log })).toBe(
      'google: done',
    );
    expect(spends).toEqual([[FREE_CONNECTION_ID, MIDNIGHT_UTC]]);
    expect(limits).toEqual([[FREE_CONNECTION_ID, 50]]);
    expect(scripts[FREE_CONNECTION_ID].requests).toHaveLength(1);
    expect(scripts.mine.requests).toHaveLength(0);
  });

  it('passes by one already used up, and says when the first comes back where every free one is, sending nothing', async () => {
    const scripts = {
      [FREE_CONNECTION_ID]: as(free, []),
      google: as(google, [{ text: 'done' }]),
      mine: as(mine, []),
    };
    const build = playing(scripts);
    const onSending = vi.fn();

    const spentFree = connectionsOf([mine, google, free], free, {
      [FREE_CONNECTION_ID]: MIDNIGHT_UTC,
    });
    expect(await runOnYourAi(task, { connections: spentFree.connections, build, log })).toBe(
      'google: done',
    );
    const spentAll = connectionsOf([mine, google, free], free, {
      [FREE_CONNECTION_ID]: MIDNIGHT_UTC,
      google: MIDNIGHT_UTC + 1,
    });
    await expect(
      runOnYourAi(task, { connections: spentAll.connections, build, log, onSending }),
    ).rejects.toEqual(new NoRouteError('all-spent', MIDNIGHT_UTC));
    expect(onSending).not.toHaveBeenCalled();
    expect(scripts[FREE_CONNECTION_ID].requests).toHaveLength(0);
    expect(scripts.mine.requests).toHaveLength(0);
  });
});
