import { describe, expect, it } from 'vitest';
import { challengeFor, randomToken } from './pkce';

describe('PKCE', () => {
  it('computes the challenge as RFC 7636 does', async () => {
    // RFC 7636, appendix B.
    expect(await challengeFor('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe(
      'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
    );
  });

  it('makes a new 43-character base64url token each time', () => {
    const tokens = Array.from({ length: 5 }, randomToken);
    expect(new Set(tokens).size).toBe(5);
    for (const token of tokens) expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });
});
