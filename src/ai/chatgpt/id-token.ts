import { z } from 'zod';
import { errorFromResponse, toProviderError } from '../errors';
import { AUTH_ORIGIN, SignInError } from './authorize';

/*
 * The ID token a ChatGPT sign-in comes back with says who signed in. fillfree trusts it only after
 * checking it as OpenAI's guide asks: its signature against OpenAI's published keys, its issuer,
 * that it was issued to fillfree's client, that it hasn't expired, and that it carries the nonce
 * this sign-in sent.
 */

const KEYS_URL = `${AUTH_ORIGIN}/.well-known/jwks.json`;
/** How far apart fillfree's clock and OpenAI's may be before a fresh token looks expired. */
const CLOCK_SKEW_MS = 60_000;

/** Who signed in: the account's identity, and its email for offering it at the next sign-in. */
export interface Identity {
  subject: string;
  email?: string;
}

const Header = z.object({ alg: z.string(), kid: z.string().optional() });
const Claims = z.object({
  iss: z.string(),
  aud: z.union([z.string(), z.array(z.string())]),
  sub: z.string().min(1),
  exp: z.number(),
  nonce: z.string().optional(),
  email: z.string().optional(),
});
const KeySet = z.object({
  keys: z.array(
    z.looseObject({ kty: z.string(), kid: z.string().optional(), n: z.string(), e: z.string() }),
  ),
});
type PublicKey = z.infer<typeof KeySet>['keys'][number];

/**
 * OpenAI's signing keys, fetched when first needed and kept. A token signed with a key it doesn't
 * know makes it fetch them once more, since OpenAI rotates its keys.
 */
export class SigningKeys {
  private keys: Promise<PublicKey[]> | undefined;

  /** `fetch` is injected in tests. */
  constructor(private readonly send: typeof fetch = (...args) => fetch(...args)) {}

  async find(kid: string | undefined): Promise<PublicKey | undefined> {
    const match = (keys: PublicKey[]) => keys.find((key) => kid === undefined || key.kid === kid);
    const known = match(await this.load());
    if (known) return known;
    this.keys = undefined;
    return match(await this.load());
  }

  private load(): Promise<PublicKey[]> {
    this.keys ??= this.fetchKeys().catch((error: unknown) => {
      this.keys = undefined;
      throw error;
    });
    return this.keys;
  }

  private async fetchKeys(): Promise<PublicKey[]> {
    let response: Response;
    try {
      response = await this.send(KEYS_URL);
    } catch (error) {
      throw toProviderError(error);
    }
    if (!response.ok) {
      const body = await response.text().catch(() => '');
      throw errorFromResponse(response.status, body, response.headers);
    }
    const parsed = KeySet.safeParse(await response.json().catch(() => null));
    if (!parsed.success) throw failed("OpenAI's signing keys couldn't be read.");
    return parsed.data.keys.filter((key) => key.kty === 'RSA');
  }
}

/** Checks a sign-in's ID token and says who signed in. Throws a SignInError if it doesn't check out. */
export async function verifyIdToken(
  idToken: string,
  expected: { clientId: string; nonce: string },
  keys: SigningKeys,
  now: () => number = Date.now,
): Promise<Identity> {
  const [headerPart = '', claimsPart = '', signaturePart = '', ...extra] = idToken.split('.');
  if (extra.length > 0) throw failed('The ID token is not a signed token.');
  const header = Header.safeParse(decodeJson(headerPart));
  // RS256 only, as OpenAI publishes; a token that names another algorithm is refused outright.
  if (!header.success || header.data.alg !== 'RS256') {
    throw failed('The ID token is not signed with RS256.');
  }
  const key = await keys.find(header.data.kid);
  if (!key) throw failed('The ID token is signed with a key OpenAI does not publish.');
  if (!(await signatureMatches(key, `${headerPart}.${claimsPart}`, signaturePart))) {
    throw failed("The ID token's signature does not match.");
  }

  const claims = Claims.safeParse(decodeJson(claimsPart));
  if (!claims.success) throw failed('The ID token is missing who signed in.');
  const { iss, aud, sub, exp, nonce, email } = claims.data;
  if (iss !== AUTH_ORIGIN) throw failed('The ID token is from another issuer.');
  if (!(Array.isArray(aud) ? aud : [aud]).includes(expected.clientId)) {
    throw failed('The ID token was issued to another client.');
  }
  if (exp * 1_000 + CLOCK_SKEW_MS <= now()) throw failed('The ID token has expired.');
  if (nonce !== expected.nonce) throw failed('The ID token is for another sign-in.');
  return { subject: sub, ...(email === undefined ? {} : { email }) };
}

const failed = (message: string) => new SignInError('failed', message);

/** Whether `signature` is `key`'s RS256 signature of `signed`; false for anything malformed. */
async function signatureMatches(key: PublicKey, signed: string, signature: string) {
  try {
    const publicKey = await crypto.subtle.importKey(
      'jwk',
      { kty: key.kty, n: key.n, e: key.e },
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify'],
    );
    return await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      publicKey,
      decodeBase64url(signature),
      new TextEncoder().encode(signed),
    );
  } catch {
    return false;
  }
}

function decodeJson(part: string): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(decodeBase64url(part)));
  } catch {
    return undefined;
  }
}

function decodeBase64url(part: string): Uint8Array<ArrayBuffer> {
  const base64 = part.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}
