import { ProviderError } from './errors';
import { FREE_CONNECTION_ID } from './openrouter/free-connection';
import type { Provider, Request, StreamEvent, StructuredRequest } from './provider';
import type { ProviderKind } from './providers';

/*
 * Free daily allowances used up (SPEC 4.9's "Running out"): each connection whose
 * free allowance is gone, by its ID, with when it comes back. A used-up allowance is never asked
 * again before then, as a failed request counts against it too; the router moves the work to the
 * next free connection that can do it, and never to a paid key.
 */

/** Each connection whose daily free allowance is used up, by its ID, and when it comes back. */
export type Spent = Readonly<Record<string, number>>;

/**
 * The kinds of connection that cost the person nothing more a request: the ChatGPT or Claude plan
 * they already pay for, Gemini's key from Google AI Studio, Chrome's own model, and models on their own
 * computer. OpenRouter is free only through its free models' connection; a key of their own there
 * is paid, as the other keys and an endpoint of their own are.
 */
const FREE_KINDS = new Set<ProviderKind>([
  'chatgpt',
  'desktop',
  'gemini',
  'chrome-ai',
  'ollama',
  'lm-studio',
  'local',
]);

/** Whether a connection costs the person nothing more a request, so work may move to it. */
export const isFree = ({ id, ref }: Pick<Provider, 'id' | 'ref'>): boolean =>
  FREE_KINDS.has(ref.kind) || id === FREE_CONNECTION_ID;

/** Whether a connection's free allowance is used up at this moment. */
export const isSpent = (spent: Spent, id: string, now: number): boolean => (spent[id] ?? 0) > now;

/** When a used-up daily allowance comes back, where that's what the error is and it's known. */
export function usedUpUntil(error: unknown): number | undefined {
  return error instanceof ProviderError && error.kind === 'quota'
    ? error.details.resetsAt
    : undefined;
}

/**
 * A provider that marks itself spent (`spend`) as any request it makes meets a used-up daily
 * allowance, one with a time it comes back (`resetsAt`), and passes the error on as it was.
 */
export function watchAllowance(
  provider: Provider,
  spend: (id: string, until: number, limit?: number) => Promise<unknown>,
): Provider {
  const noted = async (error: unknown): Promise<never> => {
    const until = usedUpUntil(error);
    // The day's limit, where the provider named it, goes with it (SPEC 4.9's "Show what's left").
    const limit = error instanceof ProviderError ? error.details.limit : undefined;
    if (until !== undefined) await spend(provider.id, until, limit).catch(() => undefined);
    throw error;
  };
  async function* stream(request: Request): AsyncIterable<StreamEvent> {
    try {
      yield* provider.stream(request);
    } catch (error) {
      await noted(error);
    }
  }
  const search = provider.search?.bind(provider);
  return {
    id: provider.id,
    ref: provider.ref,
    capabilities: provider.capabilities,
    text: (request) => provider.text(request).catch(noted),
    structured: <T>(request: StructuredRequest<T>) => provider.structured(request).catch(noted),
    stream,
    ...(search === undefined ? {} : { search: (request) => search(request).catch(noted) }),
  };
}
