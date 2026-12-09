import { describe, expect, it } from 'vitest';
import { ProviderError } from '../errors';
import { challengeFor } from '../pkce';
import {
  keyFor,
  KEYS_URL,
  OpenRouterSignInError,
  readOpenRouterCallback,
  startOpenRouterSignIn,
  type PendingOpenRouterSignIn,
} from './sign-in';

/** What reading `address` gives: the code, or the reason it was refused. */
function read(address: string, pending: PendingOpenRouterSignIn): string {
  try {
    return `code ${readOpenRouterCallback(address, pending)}`;
  } catch (error) {
    return error instanceof OpenRouterSignInError ? error.reason : 'another error';
  }
}

/** A fetch that answers every request with `response`. */
const answering =
  (response: Response): typeof fetch =>
  () =>
    Promise.resolve(response);

describe("OpenRouter's sign-in", () => {
  it("opens OpenRouter's page with an S256 challenge, a state and fillfree's key label", async () => {
    const { url, pending } = await startOpenRouterSignIn(51_234);
    const params = new URL(url).searchParams;

    expect(url.startsWith('https://openrouter.ai/auth?')).toBe(true);
    expect(pending.redirectUri).toBe('http://localhost:51234/callback');
    expect(params.get('callback_url')).toBe(pending.redirectUri);
    expect(params.get('code_challenge_method')).toBe('S256');
    expect(params.get('code_challenge')).toBe(await challengeFor(pending.verifier));
    expect(params.get('state')).toBe(pending.state);
    expect(params.get('key_label')).toBe('fillfree');
    // The verifier never leaves fillfree.
    expect(url).not.toContain(pending.verifier);
    await expect(startOpenRouterSignIn(70_000)).rejects.toThrow('Not a port');
  });

  it('reads the code only from an answer to this sign-in', async () => {
    const { pending } = await startOpenRouterSignIn(51_234);
    const answer = (query: string) => `http://localhost:51234/callback?${query}`;

    expect(read(answer(`code=abc123&state=${pending.state}`), pending)).toBe('code abc123');
    expect(read(answer('code=abc123&state=another-sign-in'), pending)).toBe('failed');
    expect(read(answer('code=abc123'), pending)).toBe('failed');
    expect(read(`http://localhost:4100/callback?code=abc123&state=${pending.state}`, pending)).toBe(
      'failed',
    );
  });

  it('says the person declined when OpenRouter sends the tab back without a code', async () => {
    const { pending } = await startOpenRouterSignIn(51_234);

    expect(read('http://localhost:51234/callback', pending)).toBe('denied');
    expect(read('http://localhost:51234/callback?error=access_denied', pending)).toBe('denied');
    // A refusal for another sign-in changes nothing about this one.
    expect(read('http://localhost:51234/callback?state=another-sign-in', pending)).toBe('failed');
  });

  it('trades the code and the verifier for the key', async () => {
    let sent: { url: string; body: unknown } | undefined;
    const fetch: typeof globalThis.fetch = (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      sent = { url, body: JSON.parse(typeof init?.body === 'string' ? init.body : '{}') };
      return Promise.resolve(Response.json({ key: 'sk-or-test-not-a-real-key', user_id: 'u1' }));
    };

    await expect(keyFor('abc123', 'the-verifier', fetch)).resolves.toBe(
      'sk-or-test-not-a-real-key',
    );
    expect(sent).toEqual({
      url: KEYS_URL,
      body: { code: 'abc123', code_verifier: 'the-verifier', code_challenge_method: 'S256' },
    });
  });

  it('says a refused code means connecting again, and leaves other failures to the AI layer', async () => {
    const refused = Response.json({ error: 'Invalid code or code_verifier' }, { status: 403 });
    await expect(keyFor('old', 'v', answering(refused))).rejects.toMatchObject({
      reason: 'expired',
      kind: 'auth',
    });
    await expect(keyFor('abc', 'v', answering(Response.json({})))).rejects.toMatchObject({
      reason: 'failed',
    });

    // A 400 is a wrong challenge method: fillfree's mistake, which connecting again won't fix.
    const wrongMethod = Response.json({ error: 'Invalid code_challenge_method' }, { status: 400 });
    const mistake = await keyFor('abc', 'v', answering(wrongMethod)).catch(
      (error: unknown) => error,
    );
    expect(mistake).toBeInstanceOf(ProviderError);
    expect(mistake).not.toBeInstanceOf(OpenRouterSignInError);
    expect(mistake).toMatchObject({ kind: 'bad-request' });
    await expect(
      keyFor('abc', 'v', answering(new Response('busy', { status: 503 }))),
    ).rejects.toMatchObject({ kind: 'overloaded' });
  });
});
