import { describe, expect, it } from 'vitest';
import { forgetSecret, redact, redactText, REDACTED, registerSecret } from './redact';

// Visibly fake values: they match fillfree's patterns but not real key formats.
const FAKE = {
  anthropic: 'sk-ant-test-not-a-real-key-0001',
  openai: 'sk-test-not-a-real-key-000000002',
  google: 'AIzaFAKE_NOT_A_REAL_KEY_0003',
  jwt: 'eyJhbGciOiJub25lIn0.eyJzdWIiOiJmYWtlIn0.ZmFrZXNpZ25hdHVyZQ',
};

describe('redactText', () => {
  it.each(Object.entries(FAKE))('removes a %s key wherever it appears', (_, secret) => {
    const out = redactText(`request failed with ${secret} in it`);
    expect(out).not.toContain(secret);
    expect(out).toContain(REDACTED);
  });

  it('keeps the scheme of an Authorization header and hides the credential', () => {
    expect(redactText('Authorization: Bearer abc.def-ghi_jkl')).toBe(
      `Authorization: Bearer ${REDACTED}`,
    );
  });

  it('hides secrets passed as URL parameters but keeps the rest of the URL', () => {
    const url = 'https://example.com/v1/models?key=not-a-real-value&alt=sse&code=xyz789&state=keep';
    expect(redactText(url)).toBe(
      `https://example.com/v1/models?key=${REDACTED}&alt=sse&code=${REDACTED}&state=keep`,
    );
  });

  it('leaves ordinary text alone', () => {
    const text = 'Filled "Email" on step 2 of 4 for the Senior Product Designer role';
    expect(redactText(text)).toBe(text);
  });

  it('hides a registered value even when it matches no pattern, until it is forgotten', () => {
    registerSecret('local-model-token-xyz');
    expect(redactText('token is local-model-token-xyz')).toBe(`token is ${REDACTED}`);
    forgetSecret('local-model-token-xyz');
    expect(redactText('token is local-model-token-xyz')).toBe('token is local-model-token-xyz');
  });

  it('hides the whole of a secret that contains another registered secret', () => {
    registerSecret('abcdefgh');
    registerSecret('abcdefgh-local-token-123');
    expect(redactText('x abcdefgh-local-token-123 y')).toBe(`x ${REDACTED} y`);
    forgetSecret('abcdefgh');
    forgetSecret('abcdefgh-local-token-123');
  });

  it('ignores values too short to be secrets', () => {
    registerSecret('ab');
    expect(redactText('a table')).toBe('a table');
  });
});

describe('redact', () => {
  it('walks nested objects and arrays', () => {
    const value = {
      provider: 'openai',
      headers: { authorization: `Bearer ${FAKE.openai}` },
      tries: [1, FAKE.google],
    };
    expect(redact(value)).toEqual({
      provider: 'openai',
      headers: { authorization: `Bearer ${REDACTED}` },
      tries: [1, REDACTED],
    });
  });

  it('turns errors into a plain record with the secret removed from message and stack', () => {
    const error = new Error(`401 for key ${FAKE.anthropic}`);
    const out = redact(error) as { name: string; message: string; stack?: string };
    expect(out.name).toBe('Error');
    expect(out.message).toBe(`401 for key ${REDACTED}`);
    expect(out.stack).not.toContain(FAKE.anthropic);
  });

  it('survives circular references', () => {
    const value: Record<string, unknown> = { name: 'loop' };
    value['self'] = value;
    expect(redact(value)).toEqual({ name: 'loop', self: '[circular]' });
  });
});
