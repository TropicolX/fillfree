/*
 * PKCE (RFC 7636), shared by the sign-ins that run in a tab fillfree watches: the ChatGPT sign-in
 * and Connect with OpenRouter. The verifier stays in fillfree; only its S256 challenge goes out, so
 * a code caught on the way back is useless without it.
 */

/** 32 random bytes in base64url: a PKCE verifier, a state or a nonce. */
export function randomToken(): string {
  return base64url(crypto.getRandomValues(new Uint8Array(32)));
}

/** The PKCE S256 challenge: the verifier's SHA-256 digest in base64url, without padding. */
export async function challengeFor(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return base64url(new Uint8Array(digest));
}

function base64url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
