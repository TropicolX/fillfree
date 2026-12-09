import { describe, expect, it } from 'vitest';
import { challengeFor } from '../pkce';
import { newHostId, readCallback, startSignIn, type PendingSignIn } from './authorize';

const HOST = 'urn:uuid:7f6a4c1e-3b2d-4e5f-9a8b-1c2d3e4f5a6b';
const ISSUED = 'oaiapp_test_client';
const SCOPE = 'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct';

const params = (url: string) => Object.fromEntries(new URL(url).searchParams);

/** The address OpenAI sends the browser back to, with these query parameters. */
const answer = (pending: PendingSignIn, query: Record<string, string>) =>
  `${pending.redirectUri}?${new URLSearchParams(query).toString()}`;

describe('the ChatGPT sign-in request', () => {
  it('registers fillfree on the first sign-in', async () => {
    const { url, pending } = await startSignIn({ hostId: HOST, port: 54_321 });

    expect(url.startsWith('https://auth.openai.com/api/accounts/authorize?')).toBe(true);
    expect(params(url)).toEqual({
      client_id: 'dynamic_agent_client',
      agent_name_hint: 'fillfree',
      ext_agent_host_id: HOST,
      response_type: 'code',
      redirect_uri: 'http://127.0.0.1:54321/auth/callback',
      scope: SCOPE,
      resource: 'https://api.openai.com/v1',
      state: pending.state,
      nonce: pending.nonce,
      code_challenge_method: 'S256',
      code_challenge: await challengeFor(pending.verifier),
    });
    expect(pending.clientId).toBeUndefined();
  });

  it('signs in again with the client ID OpenAI issued, offering the same account', async () => {
    const { url, pending } = await startSignIn({
      hostId: HOST,
      clientId: ISSUED,
      port: 1455,
      loginHint: 'sam@example.com',
    });

    expect(params(url)).toMatchObject({
      client_id: ISSUED,
      login_hint: 'sam@example.com',
      redirect_uri: 'http://127.0.0.1:1455/auth/callback',
    });
    expect(params(url)).not.toHaveProperty('agent_name_hint');
    expect(pending.clientId).toBe(ISSUED);
  });

  it('makes a fresh state, nonce and verifier for every sign-in', async () => {
    const tries = await Promise.all([1, 2].map(() => startSignIn({ hostId: HOST, port: 1455 })));
    const values = tries.flatMap(({ pending }) => [pending.state, pending.nonce, pending.verifier]);

    expect(new Set(values).size).toBe(6);
    for (const value of values) expect(value).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('makes a new random host ID each time it is asked', () => {
    const [first, second] = [newHostId(), newHostId()];
    expect(first).toMatch(
      /^urn:uuid:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    expect(first).not.toBe(second);
  });
});

describe('the answer to a ChatGPT sign-in', () => {
  const start = (clientId?: string) =>
    startSignIn({ hostId: HOST, port: 54_321, ...(clientId === undefined ? {} : { clientId }) });

  it('gives the code and the client ID OpenAI issued at registration', async () => {
    const { pending } = await start();
    // The answer as OpenAI's guide shows it.
    const address = `${pending.redirectUri}?code=the-code&scope=chatgpt.tokens.use.direct+email+offline_access+openid+profile+resource.invoke&state=${pending.state}&client_id=${ISSUED}`;

    expect(readCallback(address, pending)).toEqual({
      code: 'the-code',
      clientId: ISSUED,
      scopes: [
        'chatgpt.tokens.use.direct',
        'email',
        'offline_access',
        'openid',
        'profile',
        'resource.invoke',
      ],
    });
  });

  it('reads an answer on any port, the default HTTP port included', async () => {
    for (const port of [80, 1455, 65_535]) {
      const { pending } = await startSignIn({ hostId: HOST, clientId: ISSUED, port });

      expect(readCallback(answer(pending, { code: 'c', state: pending.state }), pending)).toEqual({
        code: 'c',
        clientId: ISSUED,
      });
    }
  });

  it('keeps the issued client when a later answer leaves it out', async () => {
    const { pending } = await start(ISSUED);

    expect(readCallback(answer(pending, { code: 'c', state: pending.state }), pending)).toEqual({
      code: 'c',
      clientId: ISSUED,
    });
  });

  it.each([
    ['a registration with no issued client', undefined, { code: 'c' }],
    [
      'a registration that echoes the registration client',
      undefined,
      { code: 'c', client_id: 'dynamic_agent_client' },
    ],
    ['a later answer naming another client', ISSUED, { code: 'c', client_id: 'oaiapp_other' }],
    ['an answer with no code', ISSUED, {}],
    ['an error other than a refusal', ISSUED, { error: 'server_error' }],
  ])('fails %s', async (_case, clientId, query) => {
    const { pending } = await start(clientId);

    expect(() =>
      readCallback(answer(pending, { ...query, state: pending.state }), pending),
    ).toThrow(expect.objectContaining({ name: 'SignInError', reason: 'failed' }));
  });

  it('says so when the person declined', async () => {
    const { pending } = await start();

    expect(() =>
      readCallback(answer(pending, { error: 'access_denied', state: pending.state }), pending),
    ).toThrow(expect.objectContaining({ reason: 'denied' }));
  });

  it('fails an answer for another sign-in, even a refusal', async () => {
    const { pending } = await start();
    const { pending: other } = await start();

    const answers: Record<string, string>[] = [
      { code: 'c', client_id: ISSUED },
      { error: 'access_denied' },
    ];
    for (const query of answers) {
      expect(() =>
        readCallback(answer(pending, { ...query, state: other.state }), pending),
      ).toThrow(expect.objectContaining({ reason: 'failed' }));
    }
  });

  it('fails an answer that comes back to another address', async () => {
    const { pending } = await start();
    const query = `?code=c&state=${pending.state}&client_id=${ISSUED}`;

    for (const address of [
      `http://127.0.0.1:1455/auth/callback${query}`,
      `http://127.0.0.1:54321/callback${query}`,
      `http://localhost:54321/auth/callback${query}`,
    ]) {
      expect(() => readCallback(address, pending)).toThrow(
        expect.objectContaining({ reason: 'failed' }),
      );
    }
  });
});
