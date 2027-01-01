import { vi } from 'vitest';

/* A computer with no room, in each browser's way of saying so, for the tests of what writes. */

/** Every write from now on is stopped as it's made, for this, until what's given back is called. */
export function writesStopWith(name: string): () => void {
  // eslint-disable-next-line @typescript-eslint/unbound-method -- called on its own store below
  const real = IDBObjectStore.prototype.put;
  const put = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
    this: IDBObjectStore,
    ...row
  ) {
    const request = real.apply(this, row);
    // As the stand-in stops one itself, for a reason of its own.
    (this.transaction as unknown as { _abort: (why: string) => void })._abort(name);
    return request;
  });
  return () => {
    put.mockRestore();
  };
}

/**
 * As Firefox says it: the request fails, and the transaction, which Dexie keeps from being stopped
 * for it, goes through.
 */
export function requestsFailWith(name: string): () => void {
  const put = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
    this: IDBObjectStore,
  ) {
    return (
      this.transaction as unknown as {
        _execRequestAsync: (asked: { source: unknown; operation: () => never }) => IDBRequest;
      }
    )._execRequestAsync({
      source: this,
      operation: () => {
        throw new DOMException('No room', name);
      },
    }) as IDBRequest<IDBValidKey>;
  });
  return () => {
    put.mockRestore();
  };
}
