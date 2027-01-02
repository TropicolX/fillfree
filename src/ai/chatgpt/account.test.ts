import { describe, expect, it, vi } from 'vitest';
import { forgetSecret, REDACTED, redactText } from '../../lib/redact';
import { ChatGptAccount, CHATGPT_SITES, type SignInBrowser } from './account';
import { SigningKeys } from './id-token';
import { MockAuthServer } from './mock-auth-server';
import { revokeTokens, type Tokens } from './tokens';

const NOW = 1_790_032_532_000;
const MINUTE = 60_000;

type UpdatedListener = Parameters<SignInBrowser['tabs']['onUpdated']['addListener']>[0];
type RemovedListener = Parameters<SignInBrowser['tabs']['onRemoved']['addListener']>[0];

/**
 * A browser whose tabs show OpenAI's page and then, once the person has acted, the answer's
 * address, as Chrome and Firefox report them to an extension allowed on 127.0.0.1.
 */
function fakeBrowser(server: MockAuthServer) {
  const updated = new Set<UpdatedListener>();
  const removed = new Set<RemovedListener>();
  const fake = {
    allow: true,
    /** What the person does in the tab: sign in, close it, or nothing yet. */
    person: 'signs-in' as 'signs-in' | 'closes-tab' | 'waits',
    /** Runs after OpenAI's page answers and before fillfree reads the answer. */
    beforeAnswer: (): void => undefined,
    asked: [] as string[][],
    opened: [] as string[],
    closed: [] as number[],
  };
  const emit = (id: number, url: string) => {
    for (const listener of updated) listener(id, { url }, { url });
  };
  const browser: SignInBrowser = {
    permissions: {
      request: ({ origins }) => {
        fake.asked.push(origins);
        return Promise.resolve(fake.allow);
      },
    },
    tabs: {
      create: ({ url }) => {
        fake.opened.push(url);
        const id = fake.opened.length;
        setTimeout(() => {
          emit(id, url);
          if (fake.person === 'closes-tab') for (const listener of removed) listener(id);
          if (fake.person !== 'signs-in') return;
          const answer = server.signIn(url);
          fake.beforeAnswer();
          emit(id, answer);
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
  return { fake, browser };
}

/** A lock like the browser's Web Lock: tasks run one at a time, in order. */
function mutex() {
  let tail: Promise<unknown> = Promise.resolve();
  const lock = <T>(task: () => Promise<T>): Promise<T> => {
    lock.waiting += 1;
    const run = tail.then(() => {
      lock.waiting -= 1;
      return task();
    });
    tail = run.catch(() => undefined);
    return run;
  };
  /** Tasks queued behind the one holding the lock. */
  lock.waiting = 0;
  return lock;
}

/**
 * An account on the mock server, with an in-memory secret store and a clock tests can move.
 * `page()` opens the same account from another fillfree page: same store, same lock.
 */
function setUp() {
  const server = new MockAuthServer();
  let time = NOW;
  const clock = () => time;
  server.now = clock;
  server.person.email = 'sam@example.com';
  const { fake, browser } = fakeBrowser(server);
  const saved = new Map<string, string>();
  const secrets = {
    get: (name: string) => Promise.resolve(saved.get(name)),
    set: (name: string, value: string) => {
      saved.set(name, value);
      return Promise.resolve();
    },
  };
  const lock = mutex();
  const page = () =>
    new ChatGptAccount({
      browser,
      secrets,
      keys: new SigningKeys(server.fetch),
      fetch: server.fetch,
      now: clock,
      port: () => 54_321,
      lock,
      retry: { sleep: () => Promise.resolve() },
    });
  const stored = () =>
    JSON.parse(saved.get('provider:chatgpt:account') ?? '{}') as Record<string, unknown>;
  const later = (ms: number) => {
    time += ms;
  };
  return { server, fake, account: page(), page, stored, later, lock };
}

/** How many times the session was refreshed at OpenAI. */
const refreshes = (server: MockAuthServer) =>
  server.forms.filter(({ form }) => form['grant_type'] === 'refresh_token').length;

const params = (url: string | undefined) => Object.fromEntries(new URL(url ?? '').searchParams);

describe('signing in with ChatGPT', () => {
  it('hides the saved tokens from logs in every page that reads them', async () => {
    const { account, stored } = setUp();
    await account.signIn();
    const tokens = stored()['tokens'] as Record<string, string>;
    const secrets = [tokens['accessToken'], tokens['refreshToken'], tokens['idToken']].map(String);
    // A page that starts after the sign-in has never seen these tokens.
    for (const secret of secrets) forgetSecret(secret);

    await account.account();

    for (const secret of secrets) expect(redactText(secret)).toBe(REDACTED);
  });

  it('signs in in a new tab, closes it, and keeps the session', async () => {
    const { fake, account, stored } = setUp();

    await expect(account.signIn()).resolves.toMatchObject({ email: 'sam@example.com' });

    expect(fake.asked).toEqual([CHATGPT_SITES]);
    expect(fake.opened).toHaveLength(1);
    expect(params(fake.opened[0])).toMatchObject({ client_id: 'dynamic_agent_client' });
    expect(fake.closed).toEqual([1]);
    expect(stored()).toMatchObject({
      hostId: expect.stringMatching(/^urn:uuid:/) as unknown,
      clientId: expect.stringMatching(/^oaiapp_/) as unknown,
      identity: { email: 'sam@example.com' },
      tokens: { scopes: expect.arrayContaining(['chatgpt.tokens.use.direct']) as unknown },
    });
    expect(await account.account()).toMatchObject({
      identity: { email: 'sam@example.com' },
      signedIn: true,
    });
  });

  it('asks for the sites before anything else, while the click is being handled', async () => {
    const { fake, account } = setUp();

    const signingIn = account.signIn();

    expect(fake.asked).toHaveLength(1);
    await signingIn;
  });

  it("opens nothing when the browser doesn't allow the sites", async () => {
    const { fake, account, stored } = setUp();
    fake.allow = false;

    await expect(account.signIn()).rejects.toMatchObject({ reason: 'no-access' });
    expect(fake.opened).toEqual([]);
    expect(stored()).toEqual({});
  });

  it('signs in again with the same host, the issued client and the same account', async () => {
    const { fake, account, stored } = setUp();
    await account.signIn();
    const first = stored();

    await account.signIn();

    expect(params(fake.opened[1])).toMatchObject({
      client_id: first['clientId'],
      ext_agent_host_id: first['hostId'],
      login_hint: 'sam@example.com',
    });
    expect(stored()).toMatchObject({ hostId: first['hostId'], clientId: first['clientId'] });
  });

  it('keeps the host ID from before the first sign-in, even one that fails', async () => {
    const { server, fake, account, stored } = setUp();
    server.person.declines = true;
    await expect(account.signIn()).rejects.toMatchObject({ reason: 'denied' });
    const { hostId } = stored();
    expect(hostId).toMatch(/^urn:uuid:/);

    server.person.declines = false;
    await account.signIn();

    expect(params(fake.opened[1])).toMatchObject({ ext_agent_host_id: hostId });
  });

  it("tells closing the tab from saying no on OpenAI's page, and signs nobody in", async () => {
    const closes = setUp();
    closes.fake.person = 'closes-tab';
    await expect(closes.account.signIn()).rejects.toMatchObject({ reason: 'closed' });
    expect(await closes.account.account()).toEqual({ signedIn: false });

    const declines = setUp();
    declines.server.person.declines = true;
    await expect(declines.account.signIn()).rejects.toMatchObject({ reason: 'denied' });
    expect(declines.fake.closed).toEqual([1]);
    expect(await declines.account.account()).toEqual({ signedIn: false });
  });

  it('stops when cancelled, and closes the tab', async () => {
    const { fake, account } = setUp();
    fake.person = 'waits';
    const stop = new AbortController();

    const signingIn = account.signIn({ signal: stop.signal });
    // Stopped while the person is on OpenAI's page, once the tab is open.
    await vi.waitFor(() => {
      expect(fake.opened).toHaveLength(1);
    });
    stop.abort();

    await expect(signingIn).rejects.toMatchObject({ name: 'ProviderError', kind: 'cancelled' });
    expect(fake.closed).toEqual([1]);
  });

  it('registers again when OpenAI no longer knows the client it issued', async () => {
    const { server, fake, account, stored } = setUp();
    await account.signIn();
    fake.beforeAnswer = () => {
      server.forgetClients();
    };

    await expect(account.signIn()).rejects.toMatchObject({ reason: 'unregistered' });
    expect(stored()).not.toHaveProperty('clientId');
    fake.beforeAnswer = () => undefined;
    await account.signIn();
    expect(params(fake.opened[2])).toMatchObject({ client_id: 'dynamic_agent_client' });
  });
});

describe('using the ChatGPT session', () => {
  it("uses the access token while it's fresh, without asking OpenAI", async () => {
    const { server, account, stored } = setUp();
    await account.signIn();
    const { accessToken } = stored()['tokens'] as Record<string, string>;

    await expect(account.accessToken()).resolves.toBe(accessToken);
    expect(refreshes(server)).toBe(0);
  });

  it('refreshes it five minutes before it expires, and keeps the new one', async () => {
    const { server, account, stored, later } = setUp();
    await account.signIn();
    const before = stored()['tokens'] as Record<string, string>;
    later(56 * MINUTE);

    const token = await account.accessToken();

    expect(token).not.toBe(before['accessToken']);
    expect(stored()['tokens']).toMatchObject({ accessToken: token });
    expect(refreshes(server)).toBe(1);
  });

  it('refreshes once when two pages need a token at the same moment', async () => {
    const { server, account, page, later } = setUp();
    await account.signIn();
    later(56 * MINUTE);

    const [one, two] = await Promise.all([account.accessToken(), page().accessToken()]);

    expect(one).toBe(two);
    expect(refreshes(server)).toBe(1);
  });

  it('says when OpenAI has ended the session, and remembers who it was', async () => {
    const { server, account, stored, later } = setUp();
    await account.signIn();
    await revokeTokens(stored()['tokens'] as Tokens, { fetch: server.fetch });
    later(56 * MINUTE);

    await expect(account.accessToken()).rejects.toMatchObject({ reason: 'signed-out' });
    expect(await account.account()).toEqual({
      identity: expect.objectContaining({ email: 'sam@example.com' }) as unknown,
      signedIn: false,
    });
    expect(stored()).toHaveProperty('clientId');
  });

  it('forgets the client too when OpenAI no longer knows it', async () => {
    const { server, account, stored, later } = setUp();
    await account.signIn();
    server.forgetClients();
    later(56 * MINUTE);

    await expect(account.accessToken()).rejects.toMatchObject({ reason: 'unregistered' });
    expect(stored()).not.toHaveProperty('clientId');
    expect(stored()).toHaveProperty('identity');
  });

  it("keeps the session when OpenAI can't be reached", async () => {
    const { server, account, later } = setUp();
    await account.signIn();
    later(56 * MINUTE);
    server.failures = ['network'];

    await expect(account.accessToken()).rejects.toMatchObject({ kind: 'network' });
    expect(await account.account()).toMatchObject({ signedIn: true });
    await expect(account.accessToken()).resolves.toEqual(expect.any(String));
  });

  it('keeps a new sign-in that lands while another page is refreshing', async () => {
    const { server, account, page, stored, later, lock } = setUp();
    await account.signIn();
    later(56 * MINUTE);
    let release = () => undefined as unknown;
    server.refreshGate = new Promise((resolve) => {
      release = resolve;
    });
    const refreshing = account.accessToken();
    await vi.waitFor(() => {
      expect(refreshes(server)).toBe(1);
    });

    server.person.email = 'alex@example.com';
    let signedIn = false;
    const signingIn = page()
      .signIn()
      .then(() => {
        signedIn = true;
      });
    // The new sign-in has either saved already, or waits for the refresh to finish.
    await vi.waitFor(() => {
      expect(signedIn || lock.waiting > 0).toBe(true);
    });
    release();
    await Promise.all([refreshing, signingIn]);

    expect(stored()['identity']).toMatchObject({ email: 'alex@example.com' });
  });

  it('refreshes a token OpenAI refused, even before it expires', async () => {
    const { server, account } = setUp();
    await account.signIn();
    const refused = await account.accessToken();

    const fresh = await account.accessToken(refused);

    expect(fresh).not.toBe(refused);
    expect(refreshes(server)).toBe(1);
  });

  it('refreshes once when two pages have the same token refused at the same moment', async () => {
    const { server, account, page } = setUp();
    await account.signIn();
    const refused = await account.accessToken();

    const [one, two] = await Promise.all([
      account.accessToken(refused),
      page().accessToken(refused),
    ]);

    expect(one).toBe(two);
    expect(one).not.toBe(refused);
    expect(refreshes(server)).toBe(1);
  });

  it('says so when nobody has signed in', async () => {
    const { account } = setUp();

    await expect(account.accessToken()).rejects.toMatchObject({ reason: 'signed-out' });
  });
});

describe('signing out of ChatGPT', () => {
  it('ends the session at OpenAI, then forgets it and who it was', async () => {
    const { server, account, stored } = setUp();
    await account.signIn();
    const { refreshToken } = stored()['tokens'] as Record<string, string>;
    const { hostId, clientId } = stored();

    await expect(account.signOut()).resolves.toEqual({ confirmed: true });

    expect(server.forms.at(-1)).toMatchObject({
      endpoint: 'revoke',
      form: { token: refreshToken },
    });
    expect(stored()).toEqual({ hostId, clientId });
    expect(await account.account()).toEqual({ signedIn: false });
    await expect(account.accessToken()).rejects.toMatchObject({ reason: 'signed-out' });
  });

  it("forgets the session even when OpenAI can't confirm, and says so", async () => {
    const { server, account, stored } = setUp();
    await account.signIn();
    server.failures = ['network', 'network', 'network', 'network'];

    await expect(account.signOut()).resolves.toEqual({ confirmed: false });
    expect(stored()).not.toHaveProperty('tokens');
  });

  it('has nothing to end when nobody signed in', async () => {
    const { server, account } = setUp();

    await expect(account.signOut()).resolves.toEqual({ confirmed: true });
    expect(server.forms).toEqual([]);
  });
});
