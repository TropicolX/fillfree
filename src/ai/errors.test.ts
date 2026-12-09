import { describe, expect, it } from 'vitest';
import {
  errorFromResponse,
  lastMidnight,
  nextMidnight,
  ProviderError,
  retryAfterMs,
  toProviderError,
} from './errors';

const headers = (init: Record<string, string> = {}) => new Headers(init);

describe('errorFromResponse', () => {
  it.each([
    [401, '{"error":{"message":"Incorrect API key"}}', 'auth'],
    [403, 'API key not valid', 'auth'],
    [404, 'model not found', 'model-not-found'],
    [408, '', 'timeout'],
    [504, 'gateway timeout', 'timeout'],
    [413, 'payload too large', 'too-large'],
    [400, "This model's maximum context length is 128000 tokens", 'too-large'],
    [400, 'prompt is too long: 210000 tokens', 'too-large'],
    [400, 'invalid value for temperature', 'bad-request'],
    [429, 'Rate limit reached for requests', 'rate-limit'],
    [429, '{"error":{"code":"insufficient_quota"}}', 'quota'],
    [400, 'Your credit balance is too low to access the Anthropic API', 'quota'],
    [402, 'Insufficient credits. Add more using https://openrouter.ai/credits', 'quota'],
    [500, 'internal error', 'overloaded'],
    [529, 'Overloaded', 'overloaded'],
  ] as const)('classifies HTTP %i "%s" as %s', (status, body, kind) => {
    expect(errorFromResponse(status, body, headers()).kind).toBe(kind);
  });

  it('treats a 429 with a retry time as a rate limit even when it mentions quota', () => {
    const error = errorFromResponse(
      429,
      'You exceeded your current quota',
      headers({ 'retry-after': '26' }),
    );
    expect(error.kind).toBe('rate-limit');
    expect(error.details.retryAfterMs).toBe(26_000);
  });

  it('keeps the status for the usage log', () => {
    expect(errorFromResponse(503, 'busy', headers()).details.status).toBe(503);
  });
});

describe('retryAfterMs', () => {
  const now = Date.parse('2026-11-27T12:00:00Z');
  it('reads milliseconds, seconds and HTTP dates', () => {
    expect(retryAfterMs(headers({ 'retry-after-ms': '750' }), now)).toBe(750);
    expect(retryAfterMs(headers({ 'retry-after': '3' }), now)).toBe(3_000);
    expect(retryAfterMs(headers({ 'retry-after': 'Fri, 27 Nov 2026 12:00:20 GMT' }), now)).toBe(
      20_000,
    );
  });

  it('ignores missing or unreadable values', () => {
    expect(retryAfterMs(headers(), now)).toBeUndefined();
    expect(retryAfterMs(headers({ 'retry-after': 'soon' }), now)).toBeUndefined();
  });
});

describe('toProviderError', () => {
  it('reports a stop by the user as cancelled', () => {
    const controller = new AbortController();
    controller.abort();
    expect(toProviderError(new Error('aborted'), controller.signal).kind).toBe('cancelled');
    expect(toProviderError(new DOMException('aborted', 'AbortError')).kind).toBe('cancelled');
  });

  it("reports fetch's network failure as network", () => {
    expect(toProviderError(new TypeError('Failed to fetch')).kind).toBe('network');
  });

  it('passes a ProviderError through unchanged', () => {
    const error = new ProviderError('quota', 'out');
    expect(toProviderError(error)).toBe(error);
  });
});

describe('the last midnight in a time zone', () => {
  const at = (iso: string) => new Date(iso).getTime();

  it('is when the day there began, where a provider counts its day from, through daylight saving', () => {
    expect(lastMidnight('UTC', at('2026-12-02T15:00:00Z'))).toBe(at('2026-12-02T00:00:00Z'));
    expect(lastMidnight('America/Los_Angeles', at('2026-12-02T15:00:00Z'))).toBe(
      at('2026-12-02T08:00:00Z'),
    );
    // Early in the UTC day, it's still the day before in Pacific time.
    expect(lastMidnight('America/Los_Angeles', at('2026-12-02T03:00:00Z'))).toBe(
      at('2026-12-01T08:00:00Z'),
    );
    // On the day the clocks go forward, the day began on PST's midnight.
    expect(lastMidnight('America/Los_Angeles', at('2027-03-14T20:00:00Z'))).toBe(
      at('2027-03-14T08:00:00Z'),
    );
  });
});

describe('the next midnight in a time zone', () => {
  const at = (iso: string) => new Date(iso).getTime();

  it('is the start of the next day there, where a daily allowance comes back', () => {
    // OpenRouter's free models count by the UTC day; Gemini's by the Pacific day.
    expect(nextMidnight('UTC', at('2026-12-02T15:00:00Z'))).toBe(at('2026-12-03T00:00:00Z'));
    expect(nextMidnight('America/Los_Angeles', at('2026-12-02T15:00:00Z'))).toBe(
      at('2026-12-03T08:00:00Z'),
    );
    // Just before midnight there, it's the one minutes away.
    expect(nextMidnight('America/Los_Angeles', at('2026-12-03T07:59:00Z'))).toBe(
      at('2026-12-03T08:00:00Z'),
    );
  });

  it('follows daylight saving, as the clocks go forward overnight or since', () => {
    // The clocks go forward at 2am on 14 March 2027 there: that day's midnight is still PST's,
    // and the next day's is PDT's, an hour earlier in UTC.
    expect(nextMidnight('America/Los_Angeles', at('2027-03-13T20:00:00Z'))).toBe(
      at('2027-03-14T08:00:00Z'),
    );
    expect(nextMidnight('America/Los_Angeles', at('2027-03-14T20:00:00Z'))).toBe(
      at('2027-03-15T07:00:00Z'),
    );
  });
});
