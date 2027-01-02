import { z } from 'zod';
import { invariant } from '../../lib/invariant';
import { errorFromResponse, ProviderError, toProviderError } from '../errors';
import { challengeFor, randomToken } from '../pkce';

/*
 * Connect with OpenRouter (SPEC 2.3, provider 2's free models): OpenRouter's OAuth PKCE sign-in,
 * so a person gets a key without copying one. They sign in on openrouter.ai and allow fillfree;
 * the page sends the browser to a loopback address with a code, which fillfree reads from the tab
 * (sign-in-tab.ts) and trades, with its PKCE verifier, for an API key. From OpenRouter's guide
 * (openrouter.ai/docs/guides/overview/auth/oauth), read 2026-11-28: S256 is required; a callback
 * on `localhost` may use any port (the guide names no other loopback address); `state` comes back
 * unchanged with the code, and not at all when the person declines; a code lasts 10 minutes.
 */

const AUTH_URL = 'https://openrouter.ai/auth';
export const KEYS_URL = 'https://openrouter.ai/api/v1/auth/keys';

export type ConnectFailure =
  | 'no-access' // the browser didn't allow fillfree on OpenRouter's sites
  | 'denied' // the person said no on OpenRouter's page
  | 'closed' // the person closed OpenRouter's page before it was done
  | 'expired' // OpenRouter refused the code: wrong, used, or older than 10 minutes
  | 'failed' // the answer isn't for the sign-in fillfree started, or is broken
  | 'no-free-models'; // signed in, but the account's privacy settings leave no free model

/** A Connect with OpenRouter that didn't work out; `reason` says which, for the connect screen. */
export class OpenRouterSignInError extends ProviderError {
  override name = 'OpenRouterSignInError';
  constructor(
    readonly reason: ConnectFailure,
    message: string,
  ) {
    // A refusal of the sign-in, but for an account left with no free model to use.
    super(reason === 'no-free-models' ? 'model-not-found' : 'auth', message, { code: reason });
  }
}

/**
 * One sign-in in progress: what went out, to check what comes back. It holds the PKCE verifier,
 * so it stays inside the extension and is never logged.
 */
export interface PendingOpenRouterSignIn {
  redirectUri: string;
  state: string;
  verifier: string;
}

/** The address of OpenRouter's page for one sign-in, and what to keep to check its answer. */
export async function startOpenRouterSignIn(
  port: number,
): Promise<{ url: string; pending: PendingOpenRouterSignIn }> {
  invariant(Number.isInteger(port) && port > 0 && port < 65_536, `Not a port: ${String(port)}`);
  const pending: PendingOpenRouterSignIn = {
    redirectUri: `http://localhost:${String(port)}/callback`,
    state: randomToken(),
    verifier: randomToken(),
  };
  const url = new URL(AUTH_URL);
  const params = url.searchParams;
  params.set('callback_url', pending.redirectUri);
  params.set('code_challenge', await challengeFor(pending.verifier));
  params.set('code_challenge_method', 'S256');
  params.set('state', pending.state);
  // The name the key gets in the person's OpenRouter account, where they can revoke it.
  params.set('key_label', 'fillfree');
  return { url: url.href, pending };
}

/**
 * The code in the loopback address OpenRouter sent the tab to, for the sign-in `pending`
 * describes. No code means the person declined. A state from another sign-in, or a code without
 * this sign-in's state, isn't fillfree's to use.
 */
export function readOpenRouterCallback(address: string, pending: PendingOpenRouterSignIn): string {
  const url = new URL(address);
  // Both parsed, so a port written out on one side and left implied on the other (80) still match.
  const expected = new URL(pending.redirectUri);
  if (url.origin !== expected.origin || url.pathname !== expected.pathname) {
    throw failed('The answer came back to another address.');
  }
  const params = url.searchParams;
  const state = params.get('state');
  // OpenRouter leaves the state off when the person declines, so a missing one is no mismatch yet.
  if (state !== null && state !== pending.state) throw failed('The answer is for another sign-in.');
  const code = params.get('code');
  if (!code) throw new OpenRouterSignInError('denied', 'The person declined on OpenRouter’s page.');
  if (state === null) throw failed('The answer has a code but not this sign-in’s state.');
  return code;
}

const KeyAnswer = z.object({ key: z.string().min(1) });

/**
 * Trades the code, with the PKCE verifier, for the person's OpenRouter key. OpenRouter answers a
 * wrong, used or old code with 403, and connecting again works: that's `expired`. Any other
 * failure is an ordinary ProviderError (a 400, for a wrong challenge method, is fillfree's own).
 */
export async function keyFor(
  code: string,
  verifier: string,
  fetchFn: typeof fetch = fetch,
): Promise<string> {
  let response: Response;
  try {
    response = await fetchFn(KEYS_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code, code_verifier: verifier, code_challenge_method: 'S256' }),
    });
  } catch (error) {
    throw toProviderError(error);
  }
  if (response.status === 403) {
    throw new OpenRouterSignInError('expired', 'OpenRouter refused the code: wrong, used or old.');
  }
  if (!response.ok) {
    throw errorFromResponse(
      response.status,
      await response.text().catch(() => ''),
      response.headers,
    );
  }
  const answer = KeyAnswer.safeParse(await response.json().catch(() => undefined));
  if (!answer.success) {
    throw failed('OpenRouter answered without a key.');
  }
  return answer.data.key;
}

const failed = (message: string) => new OpenRouterSignInError('failed', message);
