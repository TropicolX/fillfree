import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Pair } from './door.ts';

/** What this program keeps on disk: who may ask, and with which keys. Nothing anybody wrote. */
interface Kept {
  /** The key Claude's sessions show. */
  sessionKey: string;
  pairs: Pair[];
  /** The ones turned off in fillfree, whose file may still be installed in Claude. */
  off: string[];
}

const isPair = (value: unknown): value is Pair => {
  const { id, origin, key } = (value ?? {}) as Partial<Pair>;
  return [id, origin, key].every((each) => typeof each === 'string' && each !== '');
};

/** The pair in the file fillfree made, or nothing where it isn't one. */
export function pairIn(text: string): Pair | undefined {
  const value: unknown = JSON.parse(text);
  return isPair(value) ? { id: value.id, origin: value.origin, key: value.key } : undefined;
}

/**
 * Who may ask, over every browser it was ever connected in: each has a file of its own, and
 * installing one in Claude takes the place of the last. Read from the disk each time, as another
 * copy of this program may have let one in since, or turned one off.
 */
export class Keeper {
  private readonly path: string;
  private last: Kept;

  constructor(home: string) {
    this.path = join(home, 'connected.json');
    mkdirSync(home, { recursive: true });
    this.last = { sessionKey: randomBytes(32).toString('base64url'), pairs: [], off: [] };
    // None yet, or one that can't be read: started anew, and the folder is laid to match.
    if (this.read() === this.last) this.write(this.last);
  }

  get sessionKey(): string {
    return this.read().sessionKey;
  }

  get pairs(): readonly Pair[] {
    return this.read().pairs;
  }

  /** Lets one ask, unless it was turned off since its file was made. */
  add(pair: Pair): void {
    const kept = this.read();
    if (kept.off.includes(pair.id)) return;
    // One browser's newest file takes the place of its last.
    const others = kept.pairs.filter(({ id, origin }) => id !== pair.id && origin !== pair.origin);
    this.write({ ...kept, pairs: [...others, pair] });
  }

  turnOff({ id }: Pair): void {
    const kept = this.read();
    this.write({
      ...kept,
      pairs: kept.pairs.filter((each) => each.id !== id),
      off: [...kept.off.filter((each) => each !== id), id],
    });
  }

  private read(): Kept {
    try {
      const { sessionKey, pairs, off } = JSON.parse(
        readFileSync(this.path, 'utf8'),
      ) as Partial<Kept>;
      if (typeof sessionKey === 'string' && Array.isArray(pairs) && Array.isArray(off)) {
        this.last = { sessionKey, pairs: pairs.filter(isPair), off };
      }
    } catch {
      // As it was when last read.
    }
    return this.last;
  }

  /** Whole or not at all, as another copy of this program may be reading it. */
  private write(kept: Kept): void {
    this.last = kept;
    const beside = `${this.path}.${String(process.pid)}`;
    writeFileSync(beside, JSON.stringify(kept, null, 2), { mode: 0o600 });
    renameSync(beside, this.path);
  }
}
