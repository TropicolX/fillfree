import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppDb } from './db';
import { Room } from './room';

/* A write the computer has no room for, as the browser says it: the transaction stopped with why. */

let db: AppDb;
let room: Room;
beforeEach(() => {
  db = new AppDb(`room-${crypto.randomUUID()}`);
  room = new Room();
});
afterEach(() => {
  vi.restoreAllMocks();
  db.close();
});

/** Every write from now on is stopped as it's made, for this, until what's given back is called. */
function writesStopWith(name: string): () => void {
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
function requestsFailWith(name: string): () => void {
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

describe('room on the computer', () => {
  it('is there until a write has none, and again once that store is written to', async () => {
    room.watch(db);
    const said: boolean[] = [];
    room.subscribe(() => said.push(room.isFull()));
    await db.settings.put({ key: 'a', value: 1 });
    expect(room.isFull()).toBe(false);

    const back = writesStopWith('QuotaExceededError');
    await expect(db.settings.put({ key: 'a', value: 2 })).rejects.toThrow();
    await vi.waitFor(() => {
      expect(room.isFull()).toBe(true);
    });
    back();

    // Something else fitting says nothing of this, nor does reading it.
    await db.changes.clear();
    expect(await db.settings.count()).toBe(1);
    await new Promise((done) => setTimeout(done, 20));
    expect(room.isFull()).toBe(true);
    await db.settings.put({ key: 'a', value: 3 });
    await vi.waitFor(() => {
      expect(room.isFull()).toBe(false);
    });
    expect(said).toEqual([true, false]);
  });

  it('is there again once any store that had none is written to', async () => {
    room.watch(db);
    const back = writesStopWith('QuotaExceededError');
    await expect(db.settings.put({ key: 'a', value: 1 })).rejects.toThrow();
    await expect(db.changes.put({ id: 'c' } as never)).rejects.toThrow();
    back();

    await db.settings.put({ key: 'a', value: 1 });
    await vi.waitFor(() => {
      expect(room.isFull()).toBe(false);
    });
  });

  it('is known to have run out where the browser fails the write and not its transaction', async () => {
    room.watch(db);
    const said: boolean[] = [];
    room.subscribe(() => said.push(room.isFull()));
    const back = requestsFailWith('QuotaExceededError');
    await expect(db.settings.put({ key: 'a', value: 1 })).rejects.toThrow(/QuotaExceeded/);
    await expect(db.settings.put({ key: 'a', value: 2 })).rejects.toThrow(/QuotaExceeded/);
    await new Promise((done) => setTimeout(done, 20));
    // The transactions went through, and that's no room made.
    expect(room.isFull()).toBe(true);
    expect(said).not.toContain(false);
    back();

    await db.settings.put({ key: 'a', value: 3 });
    await vi.waitFor(() => {
      expect(room.isFull()).toBe(false);
    });
  });

  it('isn’t in question where the browser fails a write for anything else', async () => {
    room.watch(db);
    const back = requestsFailWith('ConstraintError');
    await expect(db.settings.put({ key: 'a', value: 2 })).rejects.toThrow(/Constraint/);
    back();
    await db.settings.count();

    expect(room.isFull()).toBe(false);
  });

  it('isn’t in question where a write fails for anything else', async () => {
    room.watch(db);
    const back = writesStopWith('ConstraintError');
    await expect(db.settings.put({ key: 'a', value: 2 })).rejects.toThrow();
    back();
    await db.settings.count();

    expect(room.isFull()).toBe(false);
  });

  it('is told to fillfree’s other pages', async () => {
    const name = `room-${crypto.randomUUID()}`;
    const [here, there] = [new BroadcastChannel(name), new BroadcastChannel(name)];
    const [writes, shows] = [new Room(here), new Room(there)];
    writes.watch(db);

    const back = writesStopWith('QuotaExceededError');
    await expect(db.settings.put({ key: 'a', value: 2 })).rejects.toThrow();
    await vi.waitFor(() => {
      expect(shows.isFull()).toBe(true);
    });
    back();
    await db.settings.put({ key: 'a', value: 3 });
    await vi.waitFor(() => {
      expect(shows.isFull()).toBe(false);
    });
    here.close();
    there.close();
  });
});
