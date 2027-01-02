import { invariant } from '../../lib/invariant';
import { challengeFor, randomToken } from '../pkce';
import { ProviderError } from '../errors';

/*
 * Sign in with ChatGPT, OpenAI's flow for open-source apps to run on a person's ChatGPT plan
 * (developers.openai.com/siwc, SPEC 2.3, provider 1): OAuth with PKCE, a client that registers
 * itself on the first sign-in, and an answer that comes back to a loopback address. This file is
 * the request the browser opens and the answer it comes back with. The endpoints are from
 * auth.openai.com/.well-known/openid-configuration.
 */

export const AUTH_ORIGIN = 'https://auth.openai.com';
/** The API the tokens are for. Every request for a token names it as `resource`. */
export const API_RESOURCE = 'https://api.openai.com/v1';
/** The scope that lets fillfree use the plan. A token without it can't run a request. */
export const PLAN_SCOPE = 'chatgpt.tokens.use.direct';

const AUTHORIZE_URL = `${AUTH_ORIGIN}/api/accounts/authorize`;
/** Who the person is (`openid profile email`), then the plan, kept usable with a refresh token. */
export const SCOPE = `openid profile email offline_access resource.invoke ${PLAN_SCOPE}`;
/** A first sign-in registers through this client ID; the answer carries the one OpenAI issued. */
const REGISTRATION_CLIENT = 'dynamic_agent_client';

export type SignInFailure =
  | 'no-access' // the browser didn't allow fillfree on OpenAI's sites
  | 'denied' // the person said no on OpenAI's page
  | 'closed' // the person closed OpenAI's page before it was done
  | 'no-plan' // signed in, but the token can't use a ChatGPT plan
  | 'failed' // the answer doesn't belong to the sign-in fillfree started, or is broken
  | 'signed-out' // the session ended: it expired, or was revoked or disconnected in ChatGPT
  | 'unregistered'; // OpenAI no longer knows the client ID it issued to fillfree

/**
 * A sign-in that didn't work out, or a session that ended. To the rest of the AI layer it's an
 * `auth` failure; `reason` says which, for the sign-in screens.
 */
export class SignInError extends ProviderError {
  override name = 'SignInError';
  constructor(
    readonly reason: SignInFailure,
    message: string,
  ) {
    super('auth', message, { code: reason });
  }
}

/**
 * fillfree's host ID (`ext_agent_host_id`): made once per install and kept, before the first
 * sign-in. A random UUID says nothing about the person, as OpenAI asks.
 */
export function newHostId(): string {
  return `urn:uuid:${crypto.randomUUID()}`;
}

export interface SignInRequest {
  hostId: string;
  /** The client ID OpenAI issued at the first sign-in. Without one, this sign-in registers. */
  clientId?: string;
  /** The loopback port the answer comes back to. Only the port may change between sign-ins. */
  port: number;
  /** On a later sign-in, the account to offer: the email from its verified ID token. */
  loginHint?: string;
}

/**
 * One sign-in in progress: what went out, to check what comes back. It holds the PKCE verifier,
 * so it stays inside the extension and is never logged.
 */
export interface PendingSignIn {
  clientId?: string;
  redirectUri: string;
  state: string;
  nonce: string;
  verifier: string;
}

/** The address to open for one sign-in, and what to keep to check the answer. */
export async function startSignIn(
  request: SignInRequest,
): Promise<{ url: string; pending: PendingSignIn }> {
  const { hostId, clientId, port, loginHint } = request;
  invariant(Number.isInteger(port) && port > 0 && port < 65_536, `Not a port: ${String(port)}`);
  const pending: PendingSignIn = {
    ...(clientId === undefined ? {} : { clientId }),
    redirectUri: `http://127.0.0.1:${String(port)}/auth/callback`,
    state: randomToken(),
    nonce: randomToken(),
    verifier: randomToken(),
  };
  const url = new URL(AUTHORIZE_URL);
  const params = url.searchParams;
  if (clientId === undefined) {
    params.set('client_id', REGISTRATION_CLIENT);
    params.set('agent_name_hint', 'fillfree');
  } else {
    params.set('client_id', clientId);
    if (loginHint !== undefined) params.set('login_hint', loginHint);
  }
  params.set('ext_agent_host_id', hostId);
  params.set('response_type', 'code');
  params.set('redirect_uri', pending.redirectUri);
  params.set('scope', SCOPE);
  params.set('resource', API_RESOURCE);
  params.set('state', pending.state);
  params.set('nonce', pending.nonce);
  params.set('code_challenge_method', 'S256');
  params.set('code_challenge', await challengeFor(pending.verifier));
  return { url: url.href, pending };
}

/** What a successful answer gives: the code to trade for tokens, and the client it's for. */
export interface Callback {
  code: string;
  clientId: string;
  /** The scopes granted, when the answer says. */
  scopes?: readonly string[];
}

/**
 * Reads the loopback address OpenAI sent the browser to, for the sign-in `pending` describes.
 * Throws a SignInError when the person declined, or when the answer isn't one for that sign-in.
 */
export function readCallback(address: string, pending: PendingSignIn): Callback {
  const url = new URL(address);
  const params = url.searchParams;
  // Both parsed, so a port written out on one side and left implied on the other (80) still match.
  const expected = new URL(pending.redirectUri);
  if (url.origin !== expected.origin || url.pathname !== expected.pathname) {
    throw failed('The answer came back to another address.');
  }
  // Checked before anything else, a refusal included: an answer to another sign-in changes nothing.
  if (params.get('state') !== pending.state) throw failed('The answer is for another sign-in.');
  const error = params.get('error');
  if (error === 'access_denied') {
    throw new SignInError('denied', 'The person declined on OpenAI’s page.');
  }
  if (error !== null) throw failed(`OpenAI answered with ${error}.`);
  const code = params.get('code');
  if (!code) throw failed('The answer has no code.');

  const issued = params.get('client_id');
  let clientId: string;
  if (pending.clientId === undefined) {
    if (!issued || issued === REGISTRATION_CLIENT) throw failed('The registration didn’t finish.');
    clientId = issued;
  } else {
    if (issued !== null && issued !== pending.clientId) {
      throw failed('The answer names another client.');
    }
    clientId = pending.clientId;
  }
  const scope = params.get('scope');
  return { code, clientId, ...(scope === null ? {} : { scopes: scope.split(' ') }) };
}

const failed = (message: string) => new SignInError('failed', message);
