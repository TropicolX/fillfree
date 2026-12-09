import { describe, expect, it } from 'vitest';
import { REDACTED, redactText } from '../../lib/redact';
import { readCallback, SCOPE, startSignIn } from './authorize';
import { MockAuthServer } from './mock-auth-server';
import { exchangeCode, needsRefresh, refreshTokens, revokeTokens, type Tokens } from './tokens';

const HOST = 'urn:uuid:7f6a4c1e-3b2d-4e5f-9a8b-1c2d3e4f5a6b';
const NOW = 1_790_032_532_000;
const HOUR = 3_600_000;
const API = 'https://api.openai.com/v1';

/** Signs in on the mock, from the authorize address to the code, as the browser would. */
async function signIn(server: MockAuthServer) {
  const { url, pending } = await startSignIn({ hostId: HOST, port: 54_321 });
  const callback = readCallback(server.signIn(url), pending);
  return { pending, callback };
}

/** The mock's fetch, a fixed clock, and retries without waiting. */
const using = (server: MockAuthServer, now = NOW) => ({
  fetch: server.fetch,
  now: () => now,
  retry: { sleep: () => Promise.resolve() },
});

/** A signed-in session on the mock. */
async function session(server = new MockAuthServer()): Promise<Tokens> {
  const { pending, callback } = await signIn(server);
  return exchangeCode(pending, callback, using(server));
}

describe('trading the code for tokens', () => {
  it("sends what OpenAI's guide lists, and gets a session for the issued client", async () => {
    const server = new MockAuthServer();
    const { pending, callback } = await signIn(server);

    const tokens = await exchangeCode(pending, callback, using(server));

    expect(tokens).toMatchObject({
      clientId: callback.clientId,
      expiresAt: NOW + HOUR,
      scopes: SCOPE.split(' '),
    });
    expect(tokens.accessToken).toMatch(/^access-/);
    expect(tokens.refreshToken).toMatch(/^refresh-/);
    expect(tokens.idToken.split('.')).toHaveLength(3);
    expect(server.forms).toEqual([
      {
        endpoint: 'token',
        form: {
          grant_type: 'authorization_code',
          client_id: callback.clientId,
          code: callback.code,
          code_verifier: pending.verifier,
          redirect_uri: 'http://127.0.0.1:54321/auth/callback',
          resource: API,
        },
      },
    ]);
  });

  it('uses a code once', async () => {
    const server = new MockAuthServer();
    const { pending, callback } = await signIn(server);
    await exchangeCode(pending, callback, using(server));

    await expect(exchangeCode(pending, callback, using(server))).rejects.toMatchObject({
      name: 'SignInError',
      reason: 'failed',
    });
  });

  it("can't be used without the verifier its sign-in made", async () => {
    const server = new MockAuthServer();
    const { pending, callback } = await signIn(server);
    const { pending: other } = await startSignIn({ hostId: HOST, port: 54_321 });

    await expect(
      exchangeCode({ ...pending, verifier: other.verifier }, callback, using(server)),
    ).rejects.toMatchObject({ reason: 'failed' });
  });

  it("fails a sign-in that doesn't allow using the ChatGPT plan, and keeps its tokens out of logs", async () => {
    const server = new MockAuthServer();
    server.person.withoutPlan = true;
    const { pending, callback } = await signIn(server);

    await expect(exchangeCode(pending, callback, using(server))).rejects.toMatchObject({
      reason: 'no-plan',
    });
    expect(server.issued).toHaveLength(3);
    for (const token of server.issued) expect(redactText(token)).toBe(REDACTED);
  });

  it('says so when OpenAI no longer knows the client it issued', async () => {
    const server = new MockAuthServer();
    const { pending, callback } = await signIn(server);
    server.forgetClients();

    await expect(exchangeCode(pending, callback, using(server))).rejects.toMatchObject({
      name: 'SignInError',
      kind: 'auth',
      reason: 'unregistered',
    });
  });

  it("fails as a network error, without trying again, when OpenAI can't be reached", async () => {
    const server = new MockAuthServer();
    const { pending, callback } = await signIn(server);
    server.failures = ['network'];

    await expect(exchangeCode(pending, callback, using(server))).rejects.toMatchObject({
      name: 'ProviderError',
      kind: 'network',
    });
    expect(server.forms).toEqual([]);
  });
});

describe('refreshing a ChatGPT session', () => {
  it('refreshes five minutes before the access token expires', async () => {
    const tokens = await session();

    expect(needsRefresh(tokens, NOW + 54 * 60_000)).toBe(false);
    expect(needsRefresh(tokens, NOW + 55 * 60_000)).toBe(true);
  });

  it('gets a new access token and a new refresh token, and keeps the ID token', async () => {
    const server = new MockAuthServer();
    const tokens = await session(server);
    const later = NOW + 56 * 60_000;

    const refreshed = await refreshTokens(tokens, using(server, later));

    expect(refreshed.accessToken).not.toBe(tokens.accessToken);
    expect(refreshed.refreshToken).not.toBe(tokens.refreshToken);
    expect(refreshed).toMatchObject({
      clientId: tokens.clientId,
      idToken: tokens.idToken,
      scopes: tokens.scopes,
      expiresAt: later + HOUR,
    });
    expect(server.forms.at(-1)).toEqual({
      endpoint: 'token',
      form: {
        grant_type: 'refresh_token',
        client_id: tokens.clientId,
        refresh_token: tokens.refreshToken,
        resource: API,
      },
    });
  });

  it('ends the session when a refresh token is used twice', async () => {
    const server = new MockAuthServer();
    const tokens = await session(server);
    const refreshed = await refreshTokens(tokens, using(server));

    // An auth failure to the rest of the AI layer, so the ChatGPT adapter needs no translation.
    await expect(refreshTokens(tokens, using(server))).rejects.toMatchObject({
      name: 'SignInError',
      kind: 'auth',
      reason: 'signed-out',
    });
    // OpenAI ends the whole session, the newer token included.
    await expect(refreshTokens(refreshed, using(server))).rejects.toMatchObject({
      reason: 'signed-out',
    });
  });

  it("says so when OpenAI no longer knows fillfree's client", async () => {
    const server = new MockAuthServer();
    const tokens = await session(server);
    server.forgetClients();

    await expect(refreshTokens(tokens, using(server))).rejects.toMatchObject({
      reason: 'unregistered',
    });
  });

  it('retries a busy token endpoint', async () => {
    const server = new MockAuthServer();
    const tokens = await session(server);
    server.failures = [503, 429];

    await expect(refreshTokens(tokens, using(server))).resolves.toMatchObject({
      clientId: tokens.clientId,
    });
  });

  it("keeps the session when OpenAI can't be reached", async () => {
    const server = new MockAuthServer();
    const tokens = await session(server);
    server.failures = ['network'];

    await expect(refreshTokens(tokens, using(server))).rejects.toMatchObject({
      name: 'ProviderError',
      kind: 'network',
    });
    await expect(refreshTokens(tokens, using(server))).resolves.toMatchObject({
      clientId: tokens.clientId,
    });
  });
});

describe('signing out of ChatGPT', () => {
  it('revokes the refresh token, so the session ends at OpenAI', async () => {
    const server = new MockAuthServer();
    const tokens = await session(server);

    expect(await revokeTokens(tokens, using(server))).toBe(true);
    expect(server.forms.at(-1)).toEqual({
      endpoint: 'revoke',
      form: {
        token: tokens.refreshToken,
        token_type_hint: 'refresh_token',
        client_id: tokens.clientId,
      },
    });
    await expect(refreshTokens(tokens, using(server))).rejects.toMatchObject({
      reason: 'signed-out',
    });
  });

  it('retries a lost connection or a busy reply', async () => {
    const server = new MockAuthServer();
    const tokens = await session(server);
    server.failures = ['network', 503];

    expect(await revokeTokens(tokens, using(server))).toBe(true);
  });

  it("says when it couldn't confirm the revocation", async () => {
    const server = new MockAuthServer();
    const tokens = await session(server);

    server.failures = ['network', 'network', 'network', 'network'];
    expect(await revokeTokens(tokens, using(server))).toBe(false);
    server.failures = [400];
    expect(await revokeTokens(tokens, using(server))).toBe(false);
  });
});
