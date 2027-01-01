import type { DBCoreTransaction } from 'dexie';
import type { AppDb } from './db';

/*
 * Whether the computer has room for what fillfree keeps (DESIGN.md section 6, "No room"). The
 * browser says so only as a write fails, in words of its own, so each write is watched here, and
 * whatever then says that something didn't save can offer to make some. Every page is told, and the
 * background, as the one a write fails in may not be the one that's read.
 */

/** As the browser names a write there's no room for. */
const NO_ROOM = 'QuotaExceededError';

/** How pages and the background tell each other. */
const LINE = 'fillfree-room';

/** What's watched of a write: the browser's own transaction, where the database gives it. */
type Watched = DBCoreTransaction & Pick<IDBTransaction, 'addEventListener' | 'error'>;
const isWatched = (transaction: DBCoreTransaction): transaction is Watched =>
  'addEventListener' in transaction;

export class Room {
  /** The stores there was no room to write to, until one of them is written to again. */
  #full = new Set<string>();
  readonly #listeners = new Set<() => void>();
  readonly #line: BroadcastChannel | undefined;

  constructor(line?: BroadcastChannel) {
    this.#line = line;
    line?.addEventListener('message', ({ data }: MessageEvent<readonly string[]>) => {
      this.#set(new Set(data));
    });
  }

  /** Whether the last write to something had no room. */
  readonly isFull = (): boolean => this.#full.size > 0;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  /** Watches every write to a database, from before it's first opened. */
  watch(db: AppDb): void {
    db.use({
      stack: 'dbcore',
      name: 'room',
      create: (core) => ({
        ...core,
        transaction: (stores, mode, options) => {
          const transaction = core.transaction(stores, mode, options);
          if (mode === 'readwrite' && isWatched(transaction)) {
            let hadNone = false;
            const none = () => {
              hadNone = true;
              this.#say([...this.#full, ...stores]);
            };
            // Chrome stops the transaction. Firefox fails the request and, as Dexie takes that in
            // hand, lets the rest go through: it's heard here on its way down, before Dexie has it.
            transaction.addEventListener(
              'error',
              ({ target }) => {
                if (target instanceof IDBRequest && target.error?.name === NO_ROOM) none();
              },
              { capture: true },
            );
            transaction.addEventListener('abort', () => {
              if (!hadNone && transaction.error?.name === NO_ROOM) none();
            });
            transaction.addEventListener('complete', () => {
              if (!hadNone && stores.some((store) => this.#full.has(store))) this.#say([]);
            });
          }
          return transaction;
        },
      }),
    });
  }

  #say(full: readonly string[]): void {
    this.#set(new Set(full));
    this.#line?.postMessage([...this.#full]);
  }

  #set(full: Set<string>): void {
    this.#full = full;
    for (const listener of this.#listeners) listener();
  }
}

/** This page's, or the background's. */
export const room = new Room(new BroadcastChannel(LINE));
