import type { AppDb } from '../storage/db';
import type { EmployerJobs } from './job';
import { packFile, SHELF_INDEX, type Shelf, tableFile } from './shelf-index';
import { tableOf } from './table';
import { wordPacksOf } from './word-index';

/*
 * The job board as a refresh leaves it in the browser, for tests: each shelf's jobs in a table, with
 * the packs of the words they ask for.
 */

const PACKS = 3;

async function zipped(file: unknown): Promise<Uint8Array<ArrayBuffer>> {
  const whole = new Blob([JSON.stringify(file)]).stream();
  const answer = new Response(whole.pipeThrough(new CompressionStream('gzip')));
  return new Uint8Array(await answer.arrayBuffer());
}

/** Keeps a board of these jobs, by the names of their shelves, in place of the one that was here. */
export async function keepBoard(
  db: AppDb,
  held: Readonly<Record<string, readonly EmployerJobs[]>>,
  {
    at,
    name: of = String(at),
    coming = [],
    withWords = true,
  }: {
    /** When it was written. */
    at: number;
    /** What its files are named by. */
    name?: string;
    /** The names of the shelves that haven't come. */
    coming?: string[];
    /** Whether the packs of words have. */
    withWords?: boolean;
  },
): Promise<void> {
  const shelves: Record<string, Shelf> = {};
  for (const [shelf, its] of Object.entries(held)) {
    const name = `${shelf}-${of}`;
    const jobs = its.reduce((count, employer) => count + employer.jobs.length, 0);
    shelves[shelf] = { jobs, parts: [{ name, day: '2027-03-01', jobs, packs: PACKS }] };
    await db.shelves.put({ name: tableFile(name), bytes: await zipped(tableOf(its)) });
    for (const [pack, bytes] of withWords ? wordPacksOf(its, PACKS).entries() : []) {
      await db.shelves.put({ name: packFile(name, pack), bytes: new Uint8Array(bytes) });
    }
  }
  await db.shelves.put({ name: SHELF_INDEX, at, shelves, coming });
}
