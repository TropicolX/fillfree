import { ProviderError } from '../errors';
import type { FreeModel } from '../models';
import type { Provider, SearchRequest, StructuredRequest } from '../provider';

/** How many free models stand in, one after another, for a request: as many as connecting tries. */
const MOST_TRIED = 3;

export interface GivingWay {
  /** The free model the connection uses now. */
  model: string;
  /** The account's free models as they are now, those that answer in a fixed shape first. */
  list: () => Promise<readonly FreeModel[]>;
  /** The connection's provider on another of them. */
  rebuild: (model: FreeModel) => Promise<Provider>;
  /** Keeps the one it gave way to on the connection, so the next page starts on it. */
  keep: (model: FreeModel) => Promise<unknown>;
}

/** OpenRouter's answer for a model it no longer serves: 404, "No endpoints found for …". */
const isGone = (error: unknown) =>
  error instanceof ProviderError && error.kind === 'model-not-found';

/**
 * The free OpenRouter connection's provider as free models come and go (SPEC 2.3: "a free model
 * that's gone gives way to the next on the list"). Where its model is gone, the account's free
 * models are read again, the first not tried yet stands in, the request is asked again of it, and
 * the connection keeps it. One that answers in a fixed shape gives way only to another that does.
 * Up to three stand in; where none answers, or none is left, the last failure comes back. No
 * model's ID is written here: they're the account's, as OpenRouter lists them.
 */
export function givingWay(first: Provider, { model, list, rebuild, keep }: GivingWay): Provider {
  let current = first;
  const tried = new Set([model]);

  async function asking<T>(ask: (provider: Provider) => Promise<T>): Promise<T> {
    for (let stoodIn = 0; ; stoodIn++) {
      const asked = current;
      try {
        return await ask(asked);
      } catch (error) {
        if (!isGone(error) || stoodIn >= MOST_TRIED) throw error;
        // Another request gave way meanwhile: this one is asked again of the one it gave way to.
        if (current !== asked) continue;
        const structured = asked.capabilities.structured;
        const models = await list().catch(() => []);
        const next = models.find((each) => !tried.has(each.id) && (each.structured || !structured));
        if (next === undefined) throw error;
        tried.add(next.id);
        current = await rebuild(next);
        await keep(next).catch(() => undefined);
      }
    }
  }

  return {
    get id() {
      return current.id;
    },
    get ref() {
      return current.ref;
    },
    get capabilities() {
      return current.capabilities;
    },
    text: (request) => asking((each) => each.text(request)),
    structured: <T>(request: StructuredRequest<T>) => asking((each) => each.structured(request)),
    // A stream isn't asked again: part of it may have been read already.
    stream: (request) => current.stream(request),
    ...(first.search === undefined
      ? {}
      : {
          search: (request: SearchRequest) =>
            asking((each) =>
              each.search === undefined
                ? Promise.reject(new ProviderError('unavailable', 'This model can’t search.'))
                : each.search(request),
            ),
        }),
  };
}
