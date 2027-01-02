import { describe, expect, it, vi } from 'vitest';
import { REDACTED, redactText } from '../../lib/redact';
import { challengeFor } from '../pkce';
import type { SignInTabs } from '../sign-in-tab';
import { connectOpenRouter, OPENROUTER_SITES, type ConnectBrowser } from './connect';
import { KEYS_URL } from './sign-in';

type UpdatedListener = Parameters<SignInTabs['onUpdated']['addListener']>[0];
type RemovedListener = Parameters<SignInTabs['onRemoved']['addListener']>[0];

/** In no shape the redactor's patterns know, so only fillfree registering it can hide it. */
const KEY = 'not-a-real-openrouter-key-0001';

/**
 * A stand-in for OpenRouter: its page answers with a code for the challenge it was sent, and its
 * key exchange gives the key only for that code, with the verifier behind that challenge.
 */
function fakeOpenRouter() {
  const issued = new Map<string, string>();
  const openRouter = {
    exchanges: 0,
    /** Where OpenRouter's page sends the tab once the person allows fillfree. */
    allow(url: string): string {
      const params = new URL(url).searchParams;
      const code = `code-${String(issued.size + 1)}`;
      issued.set(code, params.get('code_challenge') ?? '');
      const answer = new URL(params.get('callback_url') ?? '');
      answer.searchParams.set('code', code);
      answer.searchParams.set('state', params.get('state') ?? '');
      return answer.href;
    },
    /** Where it sends the tab when the person declines: back, with no code and no state. */
    decline: (url: string): string => new URL(url).searchParams.get('callback_url') ?? '',
    fetch: (async (input, init) => {
      openRouter.exchanges += 1;
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      expect(url).toBe(KEYS_URL);
      const body = JSON.parse(typeof init?.body === 'string' ? init.body : '{}') as {
        code: string;
        code_verifier: string;
      };
      const challenge = issued.get(body.code);
      if (challenge === undefined || (await challengeFor(body.code_verifier)) !== challenge) {
        return Response.json({ error: 'Invalid code or code_verifier' }, { status: 403 });
      }
      issued.delete(body.code);
      return Response.json({ key: KEY });
    }) satisfies typeof fetch,
  };
  return openRouter;
}

/** What the person does in the sign-in tab: allow fillfree, say no, close the tab, or nothing yet. */
type Person = 'allows' | 'declines' | 'closes-tab' | 'waits';

/** A browser whose tabs show OpenRouter's page, then the address it sends them to. */
function setUp() {
  const openRouter = fakeOpenRouter();
  const updated = new Set<UpdatedListener>();
  const removed = new Set<RemovedListener>();
  const fake = {
    allow: true,
    person: 'allows' as Person,
    events: [] as string[],
    opened: [] as string[],
    closed: [] as number[],
  };
  const emit = (id: number, url: string) => {
    for (const listener of updated) listener(id, { url }, { url });
  };
  const browser: ConnectBrowser = {
    permissions: {
      request: ({ origins }) => {
        fake.events.push(`asked for ${origins.join(' ')}`);
        return Promise.resolve(fake.allow);
      },
    },
    tabs: {
      create: ({ url }) => {
        fake.events.push('opened a tab');
        fake.opened.push(url);
        const id = fake.opened.length;
        setTimeout(() => {
          emit(id, url);
          if (fake.person === 'allows') emit(id, openRouter.allow(url));
          if (fake.person === 'declines') emit(id, openRouter.decline(url));
          if (fake.person === 'closes-tab') for (const listener of removed) listener(id);
        });
        return Promise.resolve({ id });
      },
      remove: (id) => {
        fake.closed.push(id);
        for (const listener of removed) listener(id);
        return Promise.resolve();
      },
      onUpdated: { addListener: (l) => updated.add(l), removeListener: (l) => updated.delete(l) },
      onRemoved: { addListener: (l) => removed.add(l), removeListener: (l) => removed.delete(l) },
    },
  };
  const connect = (signal?: AbortSignal) =>
    connectOpenRouter(browser, {
      fetch: openRouter.fetch,
      port: () => 54_321,
      ...(signal === undefined ? {} : { signal }),
    });
  return { openRouter, fake, connect };
}

describe('Connect with OpenRouter', () => {
  it("asks for OpenRouter's sites from the click, then trades the sign-in's code for the key", async () => {
    const { openRouter, fake, connect } = setUp();

    const connecting = connect();
    // Asked before anything is awaited, while the browser still counts it as the click.
    expect(fake.events).toEqual([`asked for ${OPENROUTER_SITES.join(' ')}`]);

    await expect(connecting).resolves.toBe(KEY);
    expect(fake.events).toEqual([`asked for ${OPENROUTER_SITES.join(' ')}`, 'opened a tab']);
    expect(new URL(fake.opened[0] ?? '').searchParams.get('callback_url')).toBe(
      'http://localhost:54321/callback',
    );
    expect(openRouter.exchanges).toBe(1);
    expect(fake.closed).toEqual([1]);
    // Hidden from this page's logs before the connection is saved.
    expect(redactText(`the key is ${KEY}`)).toBe(`the key is ${REDACTED}`);
  });

  it("says the browser didn't allow fillfree on OpenRouter, and opens nothing", async () => {
    const { fake, connect } = setUp();
    fake.allow = false;

    await expect(connect()).rejects.toMatchObject({ reason: 'no-access', kind: 'auth' });
    expect(fake.opened).toEqual([]);
  });

  it("tells saying no on OpenRouter's page from closing the tab", async () => {
    for (const [person, reason] of [
      ['declines', 'denied'],
      ['closes-tab', 'closed'],
    ] as const) {
      const { openRouter, fake, connect } = setUp();
      fake.person = person;

      await expect(connect()).rejects.toMatchObject({ reason, kind: 'auth' });
      expect(openRouter.exchanges).toBe(0);
    }
  });

  it('stops when the person stops it, and closes the tab', async () => {
    const { openRouter, fake, connect } = setUp();
    fake.person = 'waits';
    const stop = new AbortController();

    const connecting = connect(stop.signal);
    await vi.waitFor(() => {
      expect(fake.opened).toHaveLength(1);
    });
    stop.abort();

    await expect(connecting).rejects.toMatchObject({ kind: 'cancelled' });
    expect(fake.closed).toEqual([1]);
    expect(openRouter.exchanges).toBe(0);
  });
});
