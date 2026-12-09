import type { Provider, SearchRequest, StructuredRequest } from './provider';
import { route, type Needs, type Route } from './router';
import { usedUpUntil } from './spent';
import type { YourAis } from './your-ai';

/** Told as the work moves: the AI it moved to, the one whose allowance is used up, and until when. */
export type Moved = (to: Provider, from: Provider, until: number) => void;

/**
 * The person's AI for a run of many requests, such as the agent's (SPEC 4.9's "Running out"): the
 * router's choice, which moves to the next free one that can do the task as its daily allowance
 * is used up, and asks the request that met the refusal again there. Each AI is moved to once, and
 * never a paid key, as the router has it; where none is left, the refusal comes back as it was.
 * `moved` is told of each move, and at once where it starts on a stand-in. Its `id`, `ref` and
 * `capabilities` are those of the one in use. A stream isn't asked again, as part of it may have
 * been read already.
 */
export function movingOn(needs: Needs, ais: YourAis, moved?: Moved, now = Date.now): Route {
  const first = route(needs, ais.connected, ais.defaultId, ais.spent, now());
  if (!first.ok) return first;
  let current = first.provider;
  let spent = ais.spent;
  const tried = new Set([current.id]);
  if (first.instead !== undefined) {
    moved?.(current, first.instead, ais.spent[first.instead.id] ?? now());
  }

  async function asking<T>(ask: (provider: Provider) => Promise<T>): Promise<T> {
    for (;;) {
      const asked = current;
      try {
        return await ask(asked);
      } catch (error) {
        const until = usedUpUntil(error);
        if (until === undefined) throw error;
        spent = { ...spent, [asked.id]: until };
        const next = route(needs, ais.connected, ais.defaultId, spent, now());
        if (!next.ok || tried.has(next.provider.id)) throw error;
        tried.add(next.provider.id);
        current = next.provider;
        moved?.(current, asked, until);
      }
    }
  }

  const provider: Provider = {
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
    stream: (request) => current.stream(request),
    // Every AI the router picks for a search can search, so the one in use always can.
    ...(needs.search === true
      ? {
          search: (request: SearchRequest) =>
            asking((each) =>
              each.search === undefined
                ? Promise.reject(new Error('This AI can’t search the web.'))
                : each.search(request),
            ),
        }
      : {}),
  };
  return first.instead === undefined
    ? { ok: true, provider }
    : { ok: true, provider, instead: first.instead };
}
