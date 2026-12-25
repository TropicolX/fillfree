import { describe, expect, it } from 'vitest';
import type { Capabilities } from './provider';
import type { ProviderKind } from './providers';
import { FREE_CONNECTION_ID } from './openrouter/free-connection';
import { route } from './router';
import { scriptedProvider } from './scripted-provider';

const STRONG: Capabilities = {
  strong: true,
  structured: true,
  streaming: true,
  contextTokens: 128_000,
};
const CHROME_AI: Capabilities = {
  strong: false,
  structured: true,
  streaming: true,
  contextTokens: 6_000,
};

const connection = (id: string, kind: ProviderKind, capabilities: Capabilities = STRONG) =>
  scriptedProvider([], { id, ref: { kind }, capabilities });

const chosen = (result: ReturnType<typeof route>) =>
  result.ok ? result.provider.id : result.reason;

describe('route', () => {
  it("picks the user's default when it can do the task", () => {
    const connected = [connection('key', 'openai'), connection('plan', 'chatgpt')];
    expect(chosen(route({ strong: true }, connected, 'key'))).toBe('key');
  });

  it("otherwise takes the first that can, in SPEC 2.3's order, whatever order they were added in", () => {
    const connected = [
      connection('mine', 'anthropic'),
      connection('ollama', 'ollama'),
      connection('free', 'gemini'),
      connection('nano', 'chrome-ai', CHROME_AI),
    ];
    expect(chosen(route({ strong: true }, connected, 'nano'))).toBe('free');
    expect(chosen(route({ strong: true }, connected))).toBe('free');
  });

  it('keeps the order the user added connections of the same kind in', () => {
    const connected = [connection('work', 'openrouter'), connection('home', 'openrouter')];
    expect(chosen(route({}, connected))).toBe('work');
  });

  it('gives a light task to Chrome’s built-in AI first, ahead of the default, to save free requests', () => {
    const connected = [connection('free', 'gemini'), connection('nano', 'chrome-ai', CHROME_AI)];

    expect(chosen(route({}, connected, 'free'))).toBe('nano');
    expect(chosen(route({ strong: false, structured: true }, connected, 'free'))).toBe('nano');
    // A strong task never goes to it, and one too long for it goes where it went before.
    expect(chosen(route({ strong: true }, connected, 'free'))).toBe('free');
    expect(chosen(route({ inputTokens: 10_000 }, connected, 'free'))).toBe('free');
  });

  it('gives a task that wants the best to the default, and to Chrome’s built-in AI last', () => {
    const nano = connection('nano', 'chrome-ai', CHROME_AI);
    const connected = [nano, connection('free', 'gemini'), connection('mine', 'anthropic')];
    const needs = { best: true, structured: true, inputTokens: 5_000 };

    expect(chosen(route(needs, connected, 'mine'))).toBe('mine');
    expect(chosen(route(needs, connected))).toBe('free');
    expect(chosen(route(needs, [nano]))).toBe('nano');
    // Theirs to choose: where Chrome's built-in AI is their default, it reads it.
    expect(chosen(route(needs, connected, 'nano'))).toBe('nano');
  });

  it('gives a light task to a light model, such as Chrome’s built-in AI', () => {
    const connected = [connection('nano', 'chrome-ai', CHROME_AI), connection('free', 'gemini')];
    expect(chosen(route({ strong: false }, connected, 'nano'))).toBe('nano');
  });

  it('says why when nothing can take the task', () => {
    const nano = connection('nano', 'chrome-ai', CHROME_AI);
    const plain = connection('plain', 'compatible', { ...STRONG, structured: false });

    expect(chosen(route({}, []))).toBe('none-connected');
    expect(chosen(route({ strong: true }, [nano]))).toBe('needs-stronger');
    expect(chosen(route({ strong: true, structured: true }, [nano, plain]))).toBe(
      'needs-structured',
    );
    expect(chosen(route({ inputTokens: 20_000 }, [nano]))).toBe('too-large');
  });

  it('gives a search only to a connection that can search the web', () => {
    const searching = Object.assign(
      connection('claude', 'anthropic', {
        ...STRONG,
        webSearch: { perSearch: 0.01, quotes: true },
      }),
      { search: () => Promise.reject(new Error('not run here')) },
    );
    const gemini = connection('gemini', 'gemini');

    // Not the default, which can't search.
    expect(chosen(route({ search: true }, [gemini, searching], 'gemini'))).toBe('claude');
    expect(chosen(route({ search: true }, [gemini]))).toBe('needs-search');
  });

  it('gives a search that must quote its pages only to a connection whose search does', () => {
    const searcher = (id: string, kind: 'openai' | 'anthropic', quotes: boolean) =>
      Object.assign(connection(id, kind, { ...STRONG, webSearch: { perSearch: 0.01, quotes } }), {
        search: () => Promise.reject(new Error('not run here')),
      });
    const addresses = searcher('openai', 'openai', false);
    const quoting = searcher('claude', 'anthropic', true);

    // Not the default, whose search gives only the pages' addresses.
    expect(chosen(route({ search: true, quotes: true }, [addresses, quoting], 'openai'))).toBe(
      'claude',
    );
    expect(chosen(route({ search: true, quotes: true }, [addresses]))).toBe('needs-search');
    expect(chosen(route({ search: true }, [addresses]))).toBe('openai');
  });

  it('applies needs in order, so the reason is the first one nothing meets', () => {
    const nano = connection('nano', 'chrome-ai', CHROME_AI);
    expect(chosen(route({ strong: true, inputTokens: 20_000 }, [nano]))).toBe('needs-stronger');
  });
});

describe('route, while a free allowance is used up', () => {
  const NOW = Date.UTC(2026, 11, 2, 15);
  const MIDNIGHT_UTC = Date.UTC(2026, 11, 3);
  const MIDNIGHT_PACIFIC = Date.UTC(2026, 11, 3, 8);
  const free = connection(FREE_CONNECTION_ID, 'openrouter');
  const google = connection('google', 'gemini');
  const mine = connection('mine', 'anthropic');

  it('passes by the one it would pick for the next free one that can do the task, and says which it stands in for', () => {
    const routed = route(
      { strong: true },
      [mine, google, free],
      FREE_CONNECTION_ID,
      {
        [FREE_CONNECTION_ID]: MIDNIGHT_UTC,
      },
      NOW,
    );

    expect(routed).toEqual({ ok: true, provider: google, instead: free });
  });

  it('never moves work to a paid key: with only paid ones left, it says when the first free one comes back', () => {
    const openRouterKey = connection('pasted', 'openrouter');
    const spent = { [FREE_CONNECTION_ID]: MIDNIGHT_UTC, google: MIDNIGHT_PACIFIC };

    expect(
      route({ strong: true }, [mine, openRouterKey, google, free], 'google', spent, NOW),
    ).toEqual({ ok: false, reason: 'all-spent', until: MIDNIGHT_UTC });
  });

  it('gives the one it would pick its work back once its allowance has come back', () => {
    const spent = { [FREE_CONNECTION_ID]: MIDNIGHT_UTC };

    expect(chosen(route({}, [google, free], FREE_CONNECTION_ID, spent, MIDNIGHT_UTC))).toBe(
      FREE_CONNECTION_ID,
    );
  });

  it('stands in only a free one that can do the task, not Chrome’s built-in AI for a strong one', () => {
    const nano = connection('nano', 'chrome-ai', CHROME_AI);
    const spent = { google: MIDNIGHT_PACIFIC };

    expect(route({ strong: true }, [nano, google], 'google', spent, NOW)).toEqual({
      ok: false,
      reason: 'all-spent',
      until: MIDNIGHT_PACIFIC,
    });
    expect(chosen(route({ strong: false }, [nano, google], 'google', spent, NOW))).toBe('nano');
  });

  it("leaves a paid key that's the person's own choice alone, spent or not", () => {
    expect(
      chosen(route({}, [mine, free], 'mine', { [FREE_CONNECTION_ID]: MIDNIGHT_UTC }, NOW)),
    ).toBe('mine');
  });
});
