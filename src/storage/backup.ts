import { Dexie } from 'dexie';
import { z } from 'zod';
import { LIST_AS_LEFT } from '../job-board/list-as-left';
import { SAVED_FROM_PAGE } from '../jobs/job';
import { AppDb } from './db';
import { MIGRATIONS, type Migration } from './migrations';
import { room } from './room';
import { DROP_INVALID_ROWS, ROW_SCHEMAS } from './row-schemas';

export const CURRENT_SCHEMA_VERSION = MIGRATIONS.at(-1)?.version ?? 0;

/**
 * Everything in fillfree's database as one JSON file (SPEC 4.13), but what fillfree fetches again
 * (`NOT_BACKED_UP`). Keys and sign-in tokens are never in it: they live in a separate database.
 */
export const ExportFile = z.object({
  format: z.literal('fillfree-export'),
  version: z.literal(1),
  /** The database version the rows were written in; older files are migrated on import. */
  schemaVersion: z.number().int().positive(),
  exportedAt: z.iso.datetime(),
  tables: z.record(z.string(), z.array(z.unknown())),
});
export type ExportFile = z.infer<typeof ExportFile>;

export type ImportProblem = 'not-fillfree' | 'newer' | 'invalid';

/** Why an import was refused. `message` is written for the person importing. */
export class ImportError extends Error {
  override name = 'ImportError';
  constructor(
    readonly problem: ImportProblem,
    message: string,
  ) {
    super(message);
  }
}

/**
 * Reads a file as a fillfree backup without touching what's stored: what it holds, in the shape
 * of an export, or an ImportError saying it isn't one. Restoring it still runs every check
 * `importData` has; this is for saying what a file is before anything is replaced.
 */
export async function readBackup(file: Blob): Promise<ExportFile> {
  const notOne = () => new ImportError('not-fillfree', 'This file isn’t a fillfree export.');
  let contents: unknown;
  try {
    contents = JSON.parse(await file.text());
  } catch {
    throw notOne();
  }
  const parsed = ExportFile.safeParse(contents);
  if (!parsed.success) throw notOne();
  return parsed.data;
}

/**
 * Tables a backup leaves out, as fillfree fetches them again: each job's posting comes back with
 * the feed's next refresh, and the job board's files and Startup Jobs' jobs with theirs, and their
 * AI's closer reads and the resumes tailored to a job go with the postings they're of. A restore
 * empties them with the rest, but the jobs' files (`KEPT_ON_RESTORE`). The postings of jobs saved
 * from a page are kept, as nothing fetches them again. The day's totals, what they've counted once and the reports this browser sent are its
 * own, not the person's, so they never go with a backup to another.
 */
const NOT_BACKED_UP: ReadonlySet<string> = new Set([
  'postings',
  'board',
  'shelves',
  'startupJobs',
  'reads',
  'tailorings',
  'totals',
  'countedOnce',
  'sentReports',
]);

/**
 * Tables a restore leaves as they are, as it replaces the person's data. The reports this browser
 * sent, which settings shows for 30 days (SPEC 2.9), were sent all the same. The job board's files
 * and Startup Jobs' jobs are the same for everyone, and over 100 MB to fetch again: with them here,
 * the Jobs page has every job as it opens. How far they were read is in `board`, beside the list as
 * the last person left it, which goes.
 */
const KEPT_ON_RESTORE: ReadonlySet<string> = new Set([
  'sentReports',
  'shelves',
  'startupJobs',
  'board',
]);

export async function exportData(db: AppDb, now = new Date()): Promise<ExportFile> {
  const tables: Record<string, unknown[]> = {};
  const backedUp = db.tables.filter((table) => !NOT_BACKED_UP.has(table.name));
  await db.transaction('r', [...backedUp, db.postings], async () => {
    for (const table of backedUp) tables[table.name] = await table.toArray();
    // Each read from its listing (`listedKey`): a saved job's is the page's.
    const saved = await db.postings
      .filter(({ from }) => from.startsWith(`${SAVED_FROM_PAGE}|`))
      .toArray();
    if (saved.length > 0) tables[db.postings.name] = saved;
  });
  return {
    format: 'fillfree-export',
    version: 1,
    schemaVersion: db.verno,
    exportedAt: now.toISOString(),
    tables,
  };
}

/** How far an import is, as one table is about to be put in. */
export interface Importing {
  table: string;
  /** What's going into it, checked and brought up to date. */
  rows: readonly unknown[];
  /** How much of the whole was in before it, 0 to 1, by rows. */
  done: number;
  /** Everything that's coming, by table. */
  every: Readonly<Record<string, readonly unknown[]>>;
}

/**
 * Replaces everything of the person's in `db` with the file's contents (all but
 * `KEPT_ON_RESTORE`), or changes nothing and throws ImportError.
 * Rows from an older fillfree pass through the same migrations a real upgrade would run, and every row
 * is checked against today's schemas before anything is written.
 */
export async function importData(
  db: AppDb,
  input: unknown,
  {
    migrations = MIGRATIONS,
    tell,
  }: {
    migrations?: readonly Migration[];
    /** Told as each table is about to be put in, in turn: which, of the ones with anything in them. */
    tell?: (now: Importing) => void;
  } = {},
): Promise<Record<string, number>> {
  const parsed = ExportFile.safeParse(input);
  if (!parsed.success) throw new ImportError('not-fillfree', 'This file isn’t a fillfree export.');
  const file = parsed.data;
  if (file.schemaVersion > (migrations.at(-1)?.version ?? 0)) {
    throw new ImportError(
      'newer',
      'This file comes from a newer version of fillfree. Update fillfree, then import it again.',
    );
  }
  const rows = await migrateRows(file, migrations);
  const restored = db.tables.filter((table) => !KEPT_ON_RESTORE.has(table.name));
  const all = restored.reduce((sum, { name }) => sum + (rows[name]?.length ?? 0), 0);
  await db.transaction('rw', [...restored, db.board], async () => {
    let done = 0;
    for (const table of restored) {
      const coming = rows[table.name] ?? [];
      if (coming.length > 0)
        tell?.({ table: table.name, rows: coming, done: done / all, every: rows });
      await table.clear();
      await table.bulkPut(coming);
      done += coming.length;
    }
    await db.board.delete(LIST_AS_LEFT);
  });
  return Object.fromEntries(restored.map((table) => [table.name, rows[table.name]?.length ?? 0]));
}

/** Loads the file at its own schema version in a scratch database, upgrades it, then validates it. */
async function migrateRows(
  file: ExportFile,
  migrations: readonly Migration[],
): Promise<Record<string, unknown[]>> {
  const name = `fillfree-import-${crypto.randomUUID()}`;
  const older = migrations.filter((m) => m.version <= file.schemaVersion);
  try {
    const scratch = new AppDb(name, older);
    // A copy of everything is written here first, so this is where a full disk stops a restore.
    room.watch(scratch);
    try {
      const known = new Set(scratch.tables.map((table) => table.name));
      const unknown = Object.keys(file.tables).filter((table) => !known.has(table));
      if (unknown.length > 0)
        throw invalid(`it has data fillfree doesn’t know (${unknown.join(', ')})`);
      await scratch.transaction('rw', scratch.tables, async () => {
        for (const table of scratch.tables) await table.bulkPut(file.tables[table.name] ?? []);
      });
    } catch (error) {
      throw error instanceof ImportError ? error : invalid('some records are damaged');
    } finally {
      scratch.close();
    }
    const upgraded = new AppDb(name, migrations);
    try {
      const rows: Record<string, unknown[]> = {};
      for (const table of upgraded.tables) {
        const schema = ROW_SCHEMAS[table.name];
        if (!schema) throw invalid(`fillfree can’t check the ${table.name} data`);
        // Opening the scratch database here runs the real upgrades on the imported rows.
        const all: unknown[] = await table.toArray();
        const results = all.map((row) => schema.safeParse(row));
        const bad = results.filter((result) => !result.success);
        if (bad[0] && !DROP_INVALID_ROWS.has(table.name)) {
          const first = bad[0].error.issues[0]?.message ?? 'unreadable';
          throw invalid(`${bad.length} ${table.name} records aren’t valid. The first: ${first}`);
        }
        rows[table.name] = results.flatMap((result) => (result.success ? [result.data] : []));
      }
      return rows;
    } catch (error) {
      throw error instanceof ImportError
        ? error
        : invalid('its data couldn’t be brought up to date');
    } finally {
      upgraded.close();
    }
  } finally {
    await Dexie.delete(name);
  }
}

function invalid(detail: string): ImportError {
  return new ImportError(
    'invalid',
    `fillfree can’t import this file: ${detail}. Nothing was changed.`,
  );
}
