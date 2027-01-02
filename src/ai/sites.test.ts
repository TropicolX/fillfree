import { describe, expect, it, vi } from 'vitest';
import type { Connection } from './connection';
import { DEFAULT_CAPABILITIES } from './connections';
import type { ProviderKind } from './providers';
import { askingFirst, SiteAccessDenied, sitesOf } from './sites';

const connection = (kind: ProviderKind, extra: Partial<Connection> = {}): Connection => ({
  id: kind,
  kind,
  model: 'a-model',
  capabilities: DEFAULT_CAPABILITIES[kind],
  ...extra,
});

describe('the sites a connection’s requests go to', () => {
  it.each([
    ['gemini', ['https://generativelanguage.googleapis.com/*']],
    ['openai', ['https://api.openai.com/*']],
    ['anthropic', ['https://api.anthropic.com/*']],
    ['openrouter', ['https://openrouter.ai/*']],
    // A local server's port doesn't count: match patterns ignore it.
    ['ollama', ['http://localhost/*']],
    ['lm-studio', ['http://localhost/*']],
  ] as const)('is where %s answers', (kind, sites) => {
    expect(sitesOf(connection(kind))).toEqual(sites);
  });

  it('is OpenAI’s API and the site that renews the sign-in, for the ChatGPT plan', () => {
    expect(sitesOf(connection('chatgpt'))).toEqual([
      'https://auth.openai.com/*',
      'https://api.openai.com/*',
    ]);
  });

  it('is wherever a server’s address points', () => {
    expect(
      sitesOf(connection('compatible', { baseUrl: 'https://llm.example.com:8443/v1' })),
    ).toEqual(['https://llm.example.com/*']);
    expect(sitesOf(connection('local', { baseUrl: 'http://192.168.1.20:8080/v1' }))).toEqual([
      'http://192.168.1.20/*',
    ]);
    // With no address kept, there's nowhere to ask about.
    expect(sitesOf(connection('local'))).toEqual([]);
  });

  it('follows an address only for the kinds whose requests do', () => {
    const elsewhere = { baseUrl: 'https://llm.example.com/v1' };

    // A stray address on one of these, as from an imported file, isn't where it's asked.
    expect(sitesOf(connection('gemini', elsewhere))).toEqual([
      'https://generativelanguage.googleapis.com/*',
    ]);
    expect(sitesOf(connection('openai', elsewhere))).toEqual(['https://api.openai.com/*']);
    expect(sitesOf(connection('anthropic', elsewhere))).toEqual(['https://api.anthropic.com/*']);
    // An OpenRouter connection that names another address is asked there.
    expect(sitesOf(connection('openrouter', elsewhere))).toEqual(['https://llm.example.com/*']);
  });

  it('is this computer’s own address, for Claude in its desktop app', () => {
    expect(sitesOf(connection('desktop'))).toEqual(['http://127.0.0.1/*']);
  });

  it('is none for Chrome’s built-in AI, which runs in the browser', () => {
    expect(sitesOf(connection('chrome-ai'))).toEqual([]);
  });
});

describe('asking the browser for a connection’s sites first', () => {
  /** A stand-in for the browser's permissions, answering every ask as told. */
  const browser = (answer: boolean) => {
    const asked: string[][] = [];
    return {
      asked,
      request: ({ origins }: { origins: string[] }) => {
        asked.push(origins);
        return Promise.resolve(answer);
      },
    };
  };

  it('asks as it is called, before anything else, then goes on with what it was given', async () => {
    const permissions = browser(true);
    const run = vi.fn((asked: Connection, more: string) => Promise.resolve(`${asked.id} ${more}`));
    const test = askingFirst(permissions, run);

    const answer = test(connection('openai'), 'tested');

    // Asked already, with no await between the call and the ask, and nothing run yet.
    expect(permissions.asked).toEqual([['https://api.openai.com/*']]);
    expect(run).not.toHaveBeenCalled();
    await expect(answer).resolves.toBe('openai tested');
    expect(run).toHaveBeenCalledOnce();
  });

  it('on a no, sends nothing and says which sites it wasn’t allowed on', async () => {
    const permissions = browser(false);
    const run = vi.fn(() => Promise.resolve());
    const failure = await askingFirst(
      permissions,
      run,
    )(connection('chatgpt')).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(SiteAccessDenied);
    expect((failure as SiteAccessDenied).sites).toEqual([
      'https://auth.openai.com/*',
      'https://api.openai.com/*',
    ]);
    expect(run).not.toHaveBeenCalled();
  });

  it('asks nothing for a connection with no sites', async () => {
    const permissions = browser(false);
    const run = vi.fn(() => Promise.resolve('ready'));

    await expect(askingFirst(permissions, run)(connection('chrome-ai'))).resolves.toBe('ready');
    expect(permissions.asked).toEqual([]);
  });
});
