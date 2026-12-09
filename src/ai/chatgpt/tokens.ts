import { z } from 'zod';
import { logger } from '../../lib/logger';
import { registerSecret } from '../../lib/redact';
import { errorFromResponse, toProviderError } from '../errors';
import { withRetry, type RetryOptions } from '../retry';
import {
  API_RESOURCE,
  AUTH_ORIGIN,
  PLAN_SCOPE,
  SCOPE,
  SignInError,
  type Callback,
  type PendingSignIn,
} from './authorize';

/*
 * Sign in with ChatGPT's token endpoint: trading the answer's code for tokens, refreshing them, and
 * revoking them when the person signs out. Every request is form-encoded, names the API as its
 * `resource`, and carries no client secret.
 */

const TOKEN_URL = `${AUTH_ORIGIN}/api/accounts/oauth/token`;
const REVOKE_URL = `${AUTH_ORIGIN}/api/accounts/oauth/revoke`;

/** Refresh this long before the access token expires. OpenAI's access tokens last an hour. */
export const REFRESH_EARLY_MS = 5 * 60_000;

/** A signed-in session. Secret, all of it: it lives in the secret store and is never logged. */
export interface Tokens {
  /** The client ID OpenAI issued to fillfree. */
  clientId: string;
  accessToken: string;
  /** Single use: each refresh replaces it. */
  refreshToken: string;
  idToken: string;
  /** When the access token stops working, in milliseconds since the epoch. */
  expiresAt: number;
  scopes: readonly string[];
}

export interface TokenOptions {
  /** Injected in tests. */
  fetch?: typeof fetch;
  now?: () => number;
  retry?: RetryOptions;
}

const Answer = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1).optional(),
  id_token: z.string().min(1).optional(),
  expires_in: z.number().positive(),
  scope: z.string().optional(),
});

/** Refresh-token errors after which only a new sign-in helps, from OpenAI's recovery table. */
const UNUSABLE = new Set([
  'invalid_grant',
  'invalid_refresh_token',
  'token_expired',
  'refresh_token_expired',
  'refresh_token_invalidated',
  'refresh_token_reused',
]);

/**
 * Trades the answer's code for tokens. Not retried: a code works once, so a repeat after a lost
 * reply would fail anyway. The person signs in again instead.
 */
export async function exchangeCode(
  pending: PendingSignIn,
  callback: Callback,
  options: TokenOptions = {},
): Promise<Tokens> {
  const form = {
    grant_type: 'authorization_code',
    client_id: callback.clientId,
    code: callback.code,
    code_verifier: pending.verifier,
    redirect_uri: pending.redirectUri,
    resource: API_RESOURCE,
  };
  const answer = await post(TOKEN_URL, form, 'sign-in', options);
  const { refresh_token: refreshToken, id_token: idToken } = answer;
  if (refreshToken === undefined || idToken === undefined) {
    throw new SignInError('failed', 'OpenAI sent no refresh token or ID token.');
  }
  return tokensFrom(answer, {
    clientId: callback.clientId,
    refreshToken,
    idToken,
    // A reply without `scope` granted what was asked (RFC 6749, section 5.1).
    scopes: callback.scopes ?? SCOPE.split(' '),
    now: options.now,
  });
}

/** Whether the access token is close enough to expiry to refresh it now. */
export function needsRefresh(tokens: Tokens, now = Date.now()): boolean {
  return now >= tokens.expiresAt - REFRESH_EARLY_MS;
}

/**
 * New tokens for old. The refresh token rotates, so callers save the result before anything else
 * and never run two refreshes of one session at once. A failure to reach OpenAI throws and leaves
 * the stored session alone, as OpenAI asks.
 */
export async function refreshTokens(tokens: Tokens, options: TokenOptions = {}): Promise<Tokens> {
  const form = {
    grant_type: 'refresh_token',
    client_id: tokens.clientId,
    refresh_token: tokens.refreshToken,
    resource: API_RESOURCE,
  };
  // Busy, rate-limited and timed-out replies are tried again. A timeout may come after OpenAI has
  // already rotated the token; the retry then fails as reused, but so would every later refresh,
  // since the new token never arrived. When the rotation hadn't happened, the retry saves the session.
  const answer = await withRetry(() => post(TOKEN_URL, form, 'refresh', options), options.retry);
  return tokensFrom(answer, {
    clientId: tokens.clientId,
    refreshToken: answer.refresh_token ?? tokens.refreshToken,
    idToken: answer.id_token ?? tokens.idToken,
    scopes: tokens.scopes,
    now: options.now,
  });
}

/**
 * Ends the session at OpenAI. True when OpenAI confirmed it, which it also does for a token that
 * no longer works; false when it couldn't be confirmed, after retrying network failures and busy
 * replies. The caller clears the tokens either way.
 */
export async function revokeTokens(tokens: Tokens, options: TokenOptions = {}): Promise<boolean> {
  const form = {
    token: tokens.refreshToken,
    token_type_hint: 'refresh_token',
    client_id: tokens.clientId,
  };
  try {
    await withRetry(() => send(REVOKE_URL, form, 'sign-out', options), {
      retryOn: ['network', 'rate-limit', 'overloaded', 'timeout'],
      ...options.retry,
    });
    return true;
  } catch (error) {
    logger.warn('ChatGPT sign-out: OpenAI did not confirm the revocation', error);
    return false;
  }
}

function tokensFrom(
  answer: z.infer<typeof Answer>,
  rest: Omit<Tokens, 'accessToken' | 'expiresAt'> & { now?: (() => number) | undefined },
): Tokens {
  const { now = Date.now, ...kept } = rest;
  const tokens: Tokens = {
    ...kept,
    accessToken: answer.access_token,
    expiresAt: now() + answer.expires_in * 1_000,
    scopes: answer.scope === undefined ? kept.scopes : answer.scope.split(' '),
  };
  // Hidden from logs from the moment they arrive, even tokens about to be turned down.
  for (const secret of [tokens.accessToken, tokens.refreshToken, tokens.idToken]) {
    registerSecret(secret);
  }
  if (!tokens.scopes.includes(PLAN_SCOPE)) {
    throw new SignInError('no-plan', 'The sign-in does not allow using a ChatGPT plan.');
  }
  return tokens;
}

/** Which request this is, which decides what a refused token means. */
type Stage = 'sign-in' | 'refresh' | 'sign-out';

async function post(
  url: string,
  form: Record<string, string>,
  stage: Stage,
  options: TokenOptions,
): Promise<z.infer<typeof Answer>> {
  const response = await send(url, form, stage, options);
  let json: unknown;
  try {
    json = await response.json();
  } catch {
    throw new SignInError('failed', 'OpenAI answered in a shape fillfree does not know.');
  }
  const parsed = Answer.safeParse(json);
  if (!parsed.success) {
    throw new SignInError('failed', 'OpenAI answered in a shape fillfree does not know.');
  }
  return parsed.data;
}

async function send(
  url: string,
  form: Record<string, string>,
  stage: Stage,
  options: TokenOptions,
): Promise<Response> {
  let response: Response;
  try {
    response = await (options.fetch ?? fetch)(url, {
      method: 'POST',
      body: new URLSearchParams(form),
    });
  } catch (error) {
    throw toProviderError(error);
  }
  if (response.ok) return response;
  const body = await response.text().catch(() => '');
  const code = errorCode(body);
  if (code === 'invalid_client') {
    throw new SignInError('unregistered', "OpenAI no longer knows fillfree's client ID.");
  }
  if (code !== undefined && UNUSABLE.has(code)) {
    throw stage === 'sign-in'
      ? new SignInError('failed', `OpenAI refused the code (${code}).`)
      : new SignInError('signed-out', `The ChatGPT sign-in has ended (${code}).`);
  }
  throw errorFromResponse(response.status, body, response.headers);
}

/** OAuth's `{"error": "invalid_grant"}`, or the API's `{"error": {"code": …}}`. */
function errorCode(body: string): string | undefined {
  try {
    const { error } = z
      .object({ error: z.union([z.string(), z.object({ code: z.string() })]) })
      .parse(JSON.parse(body));
    return typeof error === 'string' ? error : error.code;
  } catch {
    return undefined;
  }
}
