/** What went wrong with an AI request, in terms the user can act on. */
export const PROVIDER_ERROR_KINDS = [
  'auth', // the key or sign-in was refused
  'rate-limit', // too many requests for now
  'quota', // no credit, or the plan's or free tier's allowance is used up
  'overloaded', // the provider is busy or failing on its side
  'network', // couldn't reach the provider
  'timeout',
  'cancelled', // the user stopped it
  'bad-request', // the provider rejected what was sent
  'model-not-found',
  'refused', // a safety system declined
  'invalid-output', // the answer wasn't in the shape asked for
  'too-large', // more text than the model can take
  'unavailable', // the provider can't run here (for example Chrome's AI on this device)
] as const;

export type ProviderErrorKind = (typeof PROVIDER_ERROR_KINDS)[number];

export interface ProviderErrorDetails {
  status?: number;
  /** How long the provider asked fillfree to wait before trying again. */
  retryAfterMs?: number;
  /** The provider's own error code, such as `insufficient_quota`. */
  code?: string;
  /**
   * When a used-up daily allowance comes back: the time the provider gives, or else the one it
   * documents (midnight UTC for OpenRouter's free models, midnight Pacific for Gemini's).
   */
  resetsAt?: number;
  /**
   * How many requests the day's allowance holds, where the provider named it as it refused:
   * OpenRouter's `X-RateLimit-Limit`, Gemini's quota value. Gemini shows its free limits only in AI
   * Studio, so this is how fillfree learns them (SPEC 4.9's "Show what's left").
   */
  limit?: number;
}

/** The parts of a moment's date and time in a time zone, to the minute. */
function zoned(timeZone: string, at: number) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
      .formatToParts(at)
      .map(({ type, value }) => [type, Number(value)]),
  ) as Record<'year' | 'month' | 'day' | 'hour' | 'minute', number>;
  // How far the zone's clock is from UTC at that moment, as daylight saving moves it.
  const offset =
    Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute) -
    Math.floor(at / 60_000) * 60_000;
  return { ...parts, offset };
}

/** The next midnight in a time zone after `now`, as an epoch time, through daylight saving. */
export function nextMidnight(timeZone: string, now: number): number {
  const today = zoned(timeZone, now);
  const midnight = Date.UTC(today.year, today.month - 1, today.day + 1);
  // The offset may change overnight, as the clocks go forward or back.
  return midnight - zoned(timeZone, midnight - today.offset).offset;
}

/** The last midnight in a time zone at or before `now`: when its day began, through daylight saving. */
export function lastMidnight(timeZone: string, now: number): number {
  const today = zoned(timeZone, now);
  const midnight = Date.UTC(today.year, today.month - 1, today.day);
  return midnight - zoned(timeZone, midnight - today.offset).offset;
}

export class ProviderError extends Error {
  override name = 'ProviderError';
  constructor(
    readonly kind: ProviderErrorKind,
    message: string,
    readonly details: ProviderErrorDetails = {},
  ) {
    super(message);
  }
}

/** Reads `retry-after-ms` (OpenAI) or `retry-after` (seconds or an HTTP date). */
export function retryAfterMs(headers: Headers, now = Date.now()): number | undefined {
  const ms = Number(headers.get('retry-after-ms'));
  if (headers.has('retry-after-ms') && Number.isFinite(ms) && ms >= 0) return ms;
  const value = headers.get('retry-after');
  if (value === null || value.trim() === '') return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const at = Date.parse(value);
  return Number.isNaN(at) ? undefined : Math.max(0, at - now);
}

const TOO_LARGE =
  /context length|context window|maximum context|too many tokens|prompt is too long|maximum number of tokens/i;
const OUT_OF_QUOTA =
  /insufficient_quota|billing|credit balance|insufficient credits|exceeded your current quota|per ?day/i;

/**
 * Classifies a failed HTTP response from any provider. Adapters refine it where a provider is
 * known to say something specific (for example ChatGPT's plan-usage codes).
 */
export function errorFromResponse(status: number, body: string, headers: Headers): ProviderError {
  const details = { status, retryAfterMs: retryAfterMs(headers) };
  const message = `HTTP ${status}: ${body.slice(0, 300)}`;
  // Out of credit isn't always a 429: OpenRouter sends 402, Anthropic a 400 about the credit balance.
  if (status === 402 || (status === 400 && OUT_OF_QUOTA.test(body))) {
    return new ProviderError('quota', message, details);
  }
  if (status === 401 || status === 403) return new ProviderError('auth', message, details);
  if (status === 404) return new ProviderError('model-not-found', message, details);
  if (status === 408 || status === 504) return new ProviderError('timeout', message, details);
  if (status === 413 || (status === 400 && TOO_LARGE.test(body))) {
    return new ProviderError('too-large', message, details);
  }
  if (status === 429) {
    // A 429 that names billing or a daily allowance won't clear by waiting a few seconds.
    const quota = OUT_OF_QUOTA.test(body) && details.retryAfterMs === undefined;
    return new ProviderError(quota ? 'quota' : 'rate-limit', message, details);
  }
  if (status >= 500) return new ProviderError('overloaded', message, details);
  return new ProviderError('bad-request', message, details);
}

/** Turns anything thrown during a request into a ProviderError. */
export function toProviderError(error: unknown, signal?: AbortSignal): ProviderError {
  if (error instanceof ProviderError) return error;
  if (signal?.aborted || (error instanceof DOMException && error.name === 'AbortError')) {
    return new ProviderError('cancelled', 'Stopped by the user');
  }
  if (error instanceof DOMException && error.name === 'TimeoutError') {
    return new ProviderError('timeout', 'The request took too long');
  }
  // fetch rejects with a TypeError when the server can't be reached (offline, refused, CORS).
  if (error instanceof TypeError) return new ProviderError('network', error.message);
  return new ProviderError('bad-request', error instanceof Error ? error.message : String(error));
}
