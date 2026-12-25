import type { Table } from 'dexie';
import type { z } from 'zod';

/** The record asked for isn't there, for example because another tab deleted it. */
export class RecordNotFoundError extends Error {
  override name = 'RecordNotFoundError';
  constructor(
    readonly table: string,
    readonly id: string,
  ) {
    super(`No ${table} record with id ${id}`);
  }
}

/** Every stored record has an ID and knows when it was created and last changed (epoch ms). */
export interface Entity {
  id: string;
  createdAt: number;
  updatedAt: number;
}

/** What a caller supplies to create a record: everything but the fields the repository assigns. */
export type NewEntity<T extends Entity> = Omit<T, keyof Entity>;

/** A change to a record: some fields, or a function from the current record to the next one. */
export type EntityChange<T extends Entity> = Partial<NewEntity<T>> | ((current: T) => NewEntity<T>);

export interface RepositoryOptions {
  now?: () => number;
  newId?: () => string;
}

/**
 * Typed create, read, update and delete over one table. Every write is validated by the record's Zod
 * schema (a bad record throws and nothing is written), and updates read and write in one transaction
 * so two quick edits can't overwrite each other. `C` is what `create` accepts, usually the schema's
 * input type, where fields with defaults are optional. The table needs an `updatedAt` index.
 */
export class EntityRepository<T extends Entity, C = NewEntity<T>> {
  protected readonly now: () => number;
  protected readonly newId: () => string;

  constructor(
    protected readonly table: Table<T, string>,
    private readonly schema: z.ZodType<T>,
    { now = Date.now, newId = () => crypto.randomUUID() }: RepositoryOptions = {},
  ) {
    this.now = now;
    this.newId = newId;
  }

  get(id: string): Promise<T | undefined> {
    return this.table.get(id);
  }

  /** Every record, most recently changed first. */
  list(): Promise<T[]> {
    return this.table.orderBy('updatedAt').reverse().toArray();
  }

  /** How many records there are. */
  count(): Promise<number> {
    return this.table.count();
  }

  create(input: C): Promise<T> {
    return this.createAt(input, this.now());
  }

  /**
   * Creates a record as made at a given moment, for a repository that orders what it adds, and by a
   * given ID, for one that knew it before it was kept.
   */
  protected async createAt(input: C, at: number, id = this.newId()): Promise<T> {
    const record = this.schema.parse({ ...input, id, createdAt: at, updatedAt: at });
    await this.table.add(record);
    return record;
  }

  /** Applies `change` to the record with `id` and returns the result. Throws if there is no such record. */
  update(id: string, change: EntityChange<T>): Promise<T> {
    return this.table.db.transaction('rw', this.table, async () => {
      const current = await this.table.get(id);
      if (!current) throw new RecordNotFoundError(this.table.name, id);
      const fields = typeof change === 'function' ? change(current) : { ...current, ...change };
      const next = this.schema.parse({
        ...fields,
        id: current.id,
        createdAt: current.createdAt,
        updatedAt: Math.max(this.now(), current.updatedAt),
      });
      await this.table.put(next);
      return next;
    });
  }

  delete(id: string): Promise<void> {
    return this.table.delete(id);
  }
}
