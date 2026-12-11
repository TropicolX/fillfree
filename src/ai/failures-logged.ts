import { logger } from '../lib/logger';
import { toProviderError } from './errors';
import type { Provider, Request, SearchRequest, StreamEvent, StructuredRequest } from './provider';

/*
 * A provider whose failed requests are written to the console of the page that sent them, with
 * what the provider answered: a failure a person reports by its code says nothing of why, and
 * this is where that's read. A request the person stopped isn't a failure. The logger takes keys
 * and tokens out of all it writes; nothing here leaves the device.
 */

/** `provider`, with each request that fails written to the console before it's thrown on. */
export function failuresLogged(provider: Provider): Provider {
  const failed = (error: unknown, signal: AbortSignal | undefined, request: string) => {
    const { kind, message, details } = toProviderError(error, signal);
    if (kind === 'cancelled') return;
    logger.warn(`AI request failed: ${provider.ref.kind}, ${request}, ${kind}`, {
      message,
      ...details,
    });
  };

  async function asking<T>(
    ask: () => Promise<T>,
    signal: AbortSignal | undefined,
    request: string,
  ): Promise<T> {
    try {
      return await ask();
    } catch (error) {
      failed(error, signal, request);
      throw error;
    }
  }

  async function* stream(request: Request): AsyncIterable<StreamEvent> {
    try {
      yield* provider.stream(request);
    } catch (error) {
      failed(error, request.signal, 'stream');
      throw error;
    }
  }

  const search = provider.search?.bind(provider);
  return {
    get id() {
      return provider.id;
    },
    get ref() {
      return provider.ref;
    },
    get capabilities() {
      return provider.capabilities;
    },
    text: (request) => asking(() => provider.text(request), request.signal, 'text'),
    structured: <T>(request: StructuredRequest<T>) =>
      asking(() => provider.structured(request), request.signal, `structured ${request.name}`),
    stream,
    ...(search === undefined
      ? {}
      : {
          search: (request: SearchRequest) =>
            asking(() => search(request), request.signal, 'search'),
        }),
  };
}
