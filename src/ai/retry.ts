import { ProviderError, toProviderError, type ProviderErrorKind } from './errors';

/** Failures that may clear by themselves. Everything else needs the user, so it isn't retried. */
export const RETRYABLE: readonly ProviderErrorKind[] = ['rate-limit', 'overloaded', 'timeout'];

export interface RetryOptions {
  /** Tries in total, the first one included. */
  attempts?: number;
  /** The failures worth another try. A request that's safe to repeat may add `network`. */
  retryOn?: readonly ProviderErrorKind[];
  baseDelayMs?: number;
  /** The longest fillfree waits between tries; a provider asking for longer gets an error instead. */
  maxDelayMs?: number;
  signal?: AbortSignal;
  /** Injected in tests. */
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  random?: () => number;
  /** Told before each wait, so the UI can say "Trying again in 8 seconds". */
  onRetry?: (info: { attempt: number; delayMs: number; error: ProviderError }) => void;
}

/**
 * Runs `request`, retrying rate limits, overloads and timeouts with exponential backoff and jitter
 * (SPEC 3). A provider's own Retry-After wins over the backoff. Cancelling stops the waiting too.
 */
export async function withRetry<T>(
  request: (attempt: number) => Promise<T>,
  {
    attempts = 4,
    retryOn = RETRYABLE,
    baseDelayMs = 1_000,
    maxDelayMs = 60_000,
    signal,
    sleep = abortableSleep,
    random = Math.random,
    onRetry,
  }: RetryOptions = {},
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      if (signal?.aborted) throw new ProviderError('cancelled', 'Stopped by the user');
      return await request(attempt);
    } catch (thrown) {
      const error = toProviderError(thrown, signal);
      if (!retryOn.includes(error.kind) || attempt >= attempts) throw error;
      const asked = error.details.retryAfterMs;
      if (asked !== undefined && asked > maxDelayMs) throw error;
      const backoff = Math.min(maxDelayMs, baseDelayMs * 2 ** (attempt - 1));
      const delayMs = Math.round(asked ?? backoff * (0.5 + random() / 2));
      onRetry?.({ attempt, delayMs, error });
      await sleep(delayMs, signal);
    }
  }
}

function abortableSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const cancel = () => {
      clearTimeout(timer);
      reject(new ProviderError('cancelled', 'Stopped by the user'));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', cancel);
      resolve();
    }, ms);
    if (signal?.aborted) cancel();
    else signal?.addEventListener('abort', cancel, { once: true });
  });
}
