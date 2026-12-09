import { describe, expect, it } from 'vitest';
import { readCallback, startSignIn } from './authorize';
import { SigningKeys, verifyIdToken } from './id-token';
import { MockAuthServer } from './mock-auth-server';
import { exchangeCode } from './tokens';

const HOST = 'urn:uuid:7f6a4c1e-3b2d-4e5f-9a8b-1c2d3e4f5a6b';
const NOW = 1_790_032_532_000;
const clock = () => NOW;

/** A whole sign-in on the mock: the tokens, and what the ID token must match. */
async function signIn(server: MockAuthServer) {
  server.now = clock;
  const { url, pending } = await startSignIn({ hostId: HOST, port: 54_321 });
  const callback = readCallback(server.signIn(url), pending);
  const tokens = await exchangeCode(pending, callback, { fetch: server.fetch, now: clock });
  return { tokens, expected: { clientId: tokens.clientId, nonce: pending.nonce } };
}

/** The claims of a good ID token for `expected`, with some replaced. */
const claims = (expected: { clientId: string; nonce: string }, changes: object = {}) => ({
  iss: 'https://auth.openai.com',
  aud: expected.clientId,
  sub: 'user-1',
  nonce: expected.nonce,
  iat: NOW / 1_000,
  exp: NOW / 1_000 + 3600,
  ...changes,
});

describe("checking a ChatGPT sign-in's ID token", () => {
  it('says who signed in, from a token OpenAI signed for this sign-in', async () => {
    const server = new MockAuthServer();
    server.person.email = 'sam@example.com';
    const { tokens, expected } = await signIn(server);

    const identity = await verifyIdToken(
      tokens.idToken,
      expected,
      new SigningKeys(server.fetch),
      clock,
    );

    expect(Object.keys(identity)).toEqual(['subject', 'email']);
    expect(identity.subject).toMatch(/^user-/);
    expect(identity.email).toBe('sam@example.com');
  });

  it("fetches OpenAI's keys once, and again only for a key it doesn't know", async () => {
    const server = new MockAuthServer();
    const keys = new SigningKeys(server.fetch);
    const first = await signIn(server);
    await verifyIdToken(first.tokens.idToken, first.expected, keys, clock);
    await verifyIdToken(first.tokens.idToken, first.expected, keys, clock);
    expect(server.keyFetches).toBe(1);

    server.rotateKeys();
    const second = await signIn(server);

    await expect(
      verifyIdToken(second.tokens.idToken, second.expected, keys, clock),
    ).resolves.toHaveProperty('subject');
    expect(server.keyFetches).toBe(2);
  });

  it.each([
    ['from another issuer', { iss: 'https://auth.example.com' }],
    ['issued to another client', { aud: 'oaiapp_other' }],
    ['expired', { exp: NOW / 1_000 - 120 }],
    ['for another sign-in', { nonce: 'another-nonce' }],
    ['without a subject', { sub: '' }],
  ])('refuses a token %s', async (_case, changes) => {
    const server = new MockAuthServer();
    const { expected } = await signIn(server);
    const token = await server.signIdToken(claims(expected, changes));

    await expect(
      verifyIdToken(token, expected, new SigningKeys(server.fetch), clock),
    ).rejects.toMatchObject({ name: 'SignInError', reason: 'failed' });
  });

  it('accepts a token as audience list, and a minute of clock difference', async () => {
    const server = new MockAuthServer();
    const { expected } = await signIn(server);
    const token = await server.signIdToken(
      claims(expected, { aud: [expected.clientId], exp: NOW / 1_000 - 30 }),
    );

    await expect(
      verifyIdToken(token, expected, new SigningKeys(server.fetch), clock),
    ).resolves.toMatchObject({ subject: 'user-1' });
  });

  it('refuses a forged token', async () => {
    const server = new MockAuthServer();
    const forger = new MockAuthServer();
    const { tokens, expected } = await signIn(server);
    const [header, , signature] = tokens.idToken.split('.');
    const otherClaims = btoa(JSON.stringify(claims(expected, { sub: 'someone-else' })));
    const keys = new SigningKeys(server.fetch);

    const forgeries = [
      // Signed with another key under OpenAI's key ID.
      await forger.signIdToken(claims(expected), { kid: server.keyId }),
      // Claims changed after signing.
      `${String(header)}.${otherClaims.replace(/=+$/, '')}.${String(signature)}`,
      // No signature at all.
      `${btoa('{"alg":"none"}')}.${otherClaims}.`,
      // A real signature under a header that names another algorithm.
      await server.signIdToken(claims(expected), { alg: 'HS256' }),
      // A signature that isn't base64url.
      `${String(header)}.${otherClaims.replace(/=+$/, '')}.not*base64`,
      // Signed with a key OpenAI doesn't publish.
      await forger.signIdToken(claims(expected)),
    ];
    for (const forgery of forgeries) {
      await expect(verifyIdToken(forgery, expected, keys, clock)).rejects.toMatchObject({
        reason: 'failed',
      });
    }
  });

  it("fails as a network error when the keys can't be fetched, and fetches them next time", async () => {
    const server = new MockAuthServer();
    const { tokens, expected } = await signIn(server);
    const keys = new SigningKeys(server.fetch);
    server.failures = ['network'];

    await expect(verifyIdToken(tokens.idToken, expected, keys, clock)).rejects.toMatchObject({
      name: 'ProviderError',
      kind: 'network',
    });
    server.failures = [503];
    await expect(verifyIdToken(tokens.idToken, expected, keys, clock)).rejects.toMatchObject({
      kind: 'overloaded',
    });
    await expect(verifyIdToken(tokens.idToken, expected, keys, clock)).resolves.toBeDefined();
  });
});
