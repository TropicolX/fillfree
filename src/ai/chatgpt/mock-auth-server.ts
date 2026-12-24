import { challengeFor } from '../pkce';
import { API_RESOURCE, AUTH_ORIGIN, PLAN_SCOPE } from './authorize';

/*
 * A stand-in for auth.openai.com, for tests only. It plays OpenAI's sign-in page and answers the
 * token and revoke endpoints as OpenAI's guide describes, strictly: PKCE, codes that work once,
 * refresh tokens that rotate and are refused if reused, revocation, and ID tokens signed with RS256
 * under keys it publishes and can rotate. A request fillfree should never send throws, so the test
 * that caused it fails loudly.
 */

interface Grant {
  clientId: string;
  redirectUri: string;
  challenge: string;
  nonce: string;
  scope: string;
  used: boolean;
}

const RS256 = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' } as const;

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
const encodeJson = (value: object) => base64url(new TextEncoder().encode(JSON.stringify(value)));

interface Session {
  clientId: string;
  scope: string;
  /** The one refresh token that works; the ones it replaced are remembered as reused. */
  current: string;
  ended: boolean;
}

/** An OAuth error reply, as OpenAI's token endpoint would send it. */
const oauthError = (error: string, status = 400) =>
  Response.json({ error, error_description: error }, { status });

export class MockAuthServer {
  /** What the person does on the next sign-in page (`waits`: they stay on it), and their email. */
  person: { declines?: boolean; waits?: boolean; withoutPlan?: boolean; email?: string } = {};
  /** The server's clock, for the times in its ID tokens. */
  now: () => number = Date.now;
  /** How many times its signing keys were fetched. */
  keyFetches = 0;
  /** Holds refresh replies back until it settles, so a test can act while one is in flight. */
  refreshGate: Promise<void> = Promise.resolve();
  /** Failures to answer the next requests with, in order: a status code, or a lost connection. */
  failures: (number | 'network')[] = [];
  /** Every form sent to the token and revoke endpoints, in order. */
  readonly forms: { endpoint: 'token' | 'revoke'; form: Record<string, string> }[] = [];
  /** Every token it handed out. */
  readonly issued: string[] = [];

  private count = 0;
  /** Makes this server's tokens unlike any other's, since the redactor remembers tokens it saw. */
  private readonly tag = crypto.randomUUID().slice(0, 8);
  private readonly clients = new Set<string>();
  private readonly grants = new Map<string, Grant>();
  private readonly sessions = new Map<string, Session>();
  /** Each access token it issued, with its session, and those an hour has passed for. */
  private readonly access = new Map<string, Session>();
  private readonly expired = new Set<string>();
  private signing: { kid: string; keys: Promise<CryptoKeyPair> } = this.newKey();

  /** Plays the person on OpenAI's page: the address OpenAI would send the browser back to. */
  signIn(authorizeAddress: string): string {
    const url = new URL(authorizeAddress);
    const query = Object.fromEntries(url.searchParams);
    const registering = query['client_id'] === 'dynamic_agent_client';
    check(url.href.startsWith(`${AUTH_ORIGIN}/api/accounts/authorize?`), 'the authorize address');
    check(registering ? query['agent_name_hint'] : !query['agent_name_hint'], 'the name hint');
    check(registering || this.clients.has(query['client_id'] ?? ''), 'a known client');
    check((query['ext_agent_host_id'] ?? '').startsWith('urn:uuid:'), 'a host ID');
    check(
      /^http:\/\/127\.0\.0\.1:\d+\/auth\/callback$/.test(query['redirect_uri'] ?? ''),
      'a loopback',
    );
    check(query['response_type'] === 'code' && query['code_challenge_method'] === 'S256', 'PKCE');
    check(query['resource'] === API_RESOURCE, 'the API as resource');
    for (const name of ['state', 'nonce', 'code_challenge', 'scope'] as const) {
      check(query[name], name);
    }

    const answer = new URL(query['redirect_uri'] ?? '');
    answer.searchParams.set('state', query['state'] ?? '');
    if (this.person.declines) {
      answer.searchParams.set('error', 'access_denied');
      return answer.href;
    }
    const clientId = registering ? `oaiapp_${this.next()}` : (query['client_id'] ?? '');
    this.clients.add(clientId);
    const scope = this.person.withoutPlan
      ? (query['scope'] ?? '').replace(PLAN_SCOPE, '').trim()
      : (query['scope'] ?? '');
    const code = `code-${this.next()}`;
    this.grants.set(code, {
      clientId,
      redirectUri: query['redirect_uri'] ?? '',
      challenge: query['code_challenge'] ?? '',
      nonce: query['nonce'] ?? '',
      scope,
      used: false,
    });
    answer.searchParams.set('code', code);
    answer.searchParams.set('scope', scope);
    if (registering) answer.searchParams.set('client_id', clientId);
    return answer.href;
  }

  /** Answers what fetch would send to auth.openai.com. */
  readonly fetch: typeof fetch = async (input, init) => {
    const request = new Request(input, init);
    const failure = this.failures.shift();
    if (failure === 'network') throw new TypeError('Failed to fetch');
    if (failure !== undefined) return oauthError('temporarily_unavailable', failure);
    if (request.url === `${AUTH_ORIGIN}/.well-known/jwks.json`) {
      this.keyFetches += 1;
      const key = await crypto.subtle.exportKey('jwk', (await this.signing.keys).publicKey);
      return Response.json({ keys: [{ kty: key.kty, n: key.n, e: key.e, kid: this.signing.kid }] });
    }
    const form = Object.fromEntries(new URLSearchParams(await request.text()));
    if (request.url === `${AUTH_ORIGIN}/api/accounts/oauth/revoke`) {
      this.forms.push({ endpoint: 'revoke', form });
      check(form['token_type_hint'] === 'refresh_token', 'a refresh token to revoke');
      const session = this.sessions.get(form['token'] ?? '');
      if (session && session.clientId === form['client_id']) session.ended = true;
      // An empty 200, even for a token that no longer works.
      return new Response(null, { status: 200 });
    }
    check(request.url === `${AUTH_ORIGIN}/api/accounts/oauth/token`, 'a known endpoint');
    check(request.method === 'POST', 'a POST');
    this.forms.push({ endpoint: 'token', form });
    check(form['resource'] === API_RESOURCE, 'the API as resource');
    if (!this.clients.has(form['client_id'] ?? '')) return oauthError('invalid_client', 401);
    if (form['grant_type'] === 'authorization_code') return this.exchange(form);
    check(form['grant_type'] === 'refresh_token' && !('scope' in form), 'a refresh without scope');
    await this.refreshGate;
    return this.refresh(form);
  };

  /** Forgets every client it issued, as if OpenAI had removed fillfree's registration. */
  forgetClients(): void {
    this.clients.clear();
  }

  /** Whether OpenAI's API would take this access token: issued, unexpired, its session not ended. */
  acceptsAccessToken(token: string): boolean {
    const session = this.access.get(token);
    return session !== undefined && !session.ended && !this.expired.has(token);
  }

  /** Expires every access token issued so far, as an hour passing would. */
  expireAccessTokens(): void {
    for (const token of this.access.keys()) this.expired.add(token);
  }

  /** Signs with a new key from now on, and publishes only that one, as OpenAI may. */
  rotateKeys(): void {
    this.signing = this.newKey();
  }

  /** The ID of the key it signs with now. */
  get keyId(): string {
    return this.signing.kid;
  }

  /** An ID token with these claims, signed as OpenAI would; tests vary the header to forge one. */
  async signIdToken(claims: object, header: object = {}): Promise<string> {
    const signingInput = `${encodeJson({ alg: 'RS256', typ: 'JWT', kid: this.signing.kid, ...header })}.${encodeJson(claims)}`;
    const signature = await crypto.subtle.sign(
      RS256,
      (await this.signing.keys).privateKey,
      new TextEncoder().encode(signingInput),
    );
    return `${signingInput}.${base64url(new Uint8Array(signature))}`;
  }

  private async exchange(form: Record<string, string>): Promise<Response> {
    const grant = this.grants.get(form['code'] ?? '');
    if (!grant || grant.used) return oauthError('invalid_grant');
    grant.used = true;
    const verified = (await challengeFor(form['code_verifier'] ?? '')) === grant.challenge;
    const same = form['client_id'] === grant.clientId && form['redirect_uri'] === grant.redirectUri;
    if (!verified || !same) return oauthError('invalid_grant');
    const session: Session = {
      clientId: grant.clientId,
      scope: grant.scope,
      current: '',
      ended: false,
    };
    const issuedAt = Math.floor(this.now() / 1_000);
    const idToken = await this.signIdToken({
      iss: AUTH_ORIGIN,
      aud: grant.clientId,
      sub: `user-${this.tag}`,
      email: this.person.email ?? 'sam@example.com',
      nonce: grant.nonce,
      iat: issuedAt,
      exp: issuedAt + 3600,
    });
    return this.issue(session, { id_token: idToken });
  }

  private refresh(form: Record<string, string>): Response {
    const token = form['refresh_token'] ?? '';
    const session = this.sessions.get(token);
    if (!session || session.clientId !== form['client_id']) return oauthError('invalid_grant');
    if (session.ended) return oauthError('refresh_token_invalidated');
    if (session.current !== token) {
      session.ended = true;
      return oauthError('refresh_token_reused');
    }
    return this.issue(session, {});
  }

  /** New tokens for a session; the refresh token it had stops working. */
  private issue(session: Session, extra: Record<string, string>): Response {
    session.current = `refresh-${this.next()}`;
    this.sessions.set(session.current, session);
    const tokens = {
      access_token: `access-${this.next()}`,
      refresh_token: session.current,
      ...extra,
    };
    this.issued.push(...Object.values(tokens));
    this.access.set(tokens.access_token, session);
    return Response.json({
      ...tokens,
      token_type: 'Bearer',
      expires_in: 3600,
      scope: session.scope,
    });
  }

  private newKey() {
    return {
      kid: `key-${this.next()}`,
      keys: crypto.subtle.generateKey(
        { ...RS256, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) },
        false,
        ['sign', 'verify'],
      ),
    };
  }

  private next(): string {
    this.count += 1;
    return `${this.tag}-${String(this.count)}`;
  }
}

function check(condition: unknown, what: string): void {
  if (!condition) throw new Error(`The mock auth server expected ${what}.`);
}
