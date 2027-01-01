import { Dexie, type Table } from 'dexie';
import { forgetSecret, registerSecret } from '../lib/redact';
import { room } from '../storage/room';

/** Separate from the main database, so exporting data can never include a key or token. */
export const SECRETS_DB_NAME = 'fillfree-secrets';

interface SecretRow {
  name: string;
  value: string;
}

class SecretsDb extends Dexie {
  declare secrets: Table<SecretRow, string>;
  constructor(name: string) {
    super(name);
    this.version(1).stores({ secrets: 'name' });
  }
}

/**
 * API keys and sign-in tokens (SPEC 2.5). They live in the extension's own IndexedDB, which pages and
 * content scripts can't reach, are never logged (each value is registered with the redactor as soon
 * as it is read or written) and are only ever sent to their provider.
 */
export class SecretStore {
  private readonly db: SecretsDb;

  constructor(name: string = SECRETS_DB_NAME) {
    this.db = new SecretsDb(name);
    room.watch(this.db);
  }

  async get(name: string): Promise<string | undefined> {
    const row = await this.db.secrets.get(name);
    if (row) registerSecret(row.value);
    return row?.value;
  }

  async set(name: string, value: string): Promise<void> {
    registerSecret(value);
    await this.db.secrets.put({ name, value });
  }

  async delete(name: string): Promise<void> {
    const { secrets } = this.db;
    await this.db.transaction('rw', secrets, async () => {
      const row = await secrets.get(name);
      await secrets.delete(name);
      // The same key may be saved under another name (one key pasted for two providers).
      if (row && (await secrets.filter((other) => other.value === row.value).count()) === 0) {
        forgetSecret(row.value);
      }
    });
  }

  /** Names only, never values: for the settings screen and for checking "delete all" worked. */
  names(): Promise<string[]> {
    return this.db.secrets.toCollection().primaryKeys();
  }

  /** Removes every secret and the database that held them. The store keeps working, empty. */
  async deleteAll(): Promise<void> {
    const rows = await this.db.secrets.toArray();
    await this.db.delete({ disableAutoOpen: false });
    for (const row of rows) forgetSecret(row.value);
  }
}
