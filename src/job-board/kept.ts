import { z } from 'zod';
import { logger } from '../lib/logger';
import type { AppDb } from '../storage/db';
import { Changes, withChanges } from './changes';
import { BoardFile, LAYOUT, packed } from './file';
import { BoardIndex } from './places';
import {
  STARTUP_JOBS,
  STARTUP_JOBS_CHANGED,
  StartupJobsChanged,
  StartupJobsRead,
} from './startup-jobs';

/*
 * The job board's files, kept in the browser: the index, and the files of the places the person
 * chose, gzipped as they came. A big country's jobs would take a while to write as rows, for jobs
 * most of which nobody opens, so they stay in their file until they're shown.
 */

/** Where they're hosted: files alone, which anyone may ask for. */
const HOSTED = `https://jobs.fillfree.app/${String(LAYOUT)}/`;
const INDEX = 'index.json';
/** How long a file has to come whole. */
const LONGEST = 2 * 60 * 1000;

/**
 * A row of the `board` table: the index as it's true of the files kept, a file by its name, or how
 * far the reading of Startup Jobs has got and when it last changed, which are no file of the board's.
 */
export const KeptBoard = z.union([
  z.object({ name: z.literal(INDEX), index: BoardIndex }),
  z.object({ name: z.string(), bytes: z.instanceof(Uint8Array) }),
  StartupJobsRead,
  StartupJobsChanged,
]);
export type KeptBoard = z.infer<typeof KeptBoard>;

/** Asks for a file. No cookies: nothing says who's asking. */
async function ask(send: typeof fetch, name: string, cache: RequestCache): Promise<Response> {
  const answer = await send(`${HOSTED}${name}`, {
    cache,
    credentials: 'omit',
    signal: AbortSignal.timeout(LONGEST),
  });
  if (!answer.ok) throw new Error(`${name} answered ${String(answer.status)}`);
  return answer;
}

/** What a gzipped file holds. */
async function opened(bytes: Uint8Array<ArrayBuffer>): Promise<unknown> {
  const whole = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return (await new Response(whole).json()) as unknown;
}

/** The names of the files a place has. */
const filesOf = (index: BoardIndex | undefined, place: string): string[] => {
  const its = index?.places[place];
  return its === undefined ? [] : [its.file, ...(its.changes === undefined ? [] : [its.changes])];
};

/** The index, as it's true of the files kept: nothing before the first refresh. */
export async function boardIndex(db: AppDb): Promise<BoardIndex | undefined> {
  const kept = await db.board.get(INDEX);
  return kept !== undefined && 'index' in kept ? kept.index : undefined;
}

/**
 * Brings the files kept up to what's hosted, for the places the person chose: asks for the ones that
 * aren't here, and lets go of the ones no longer named. A place whose files can't be had keeps those
 * it had, and is asked for again the next time. Gives whether every place's could be had.
 */
export async function refreshBoard(
  db: AppDb,
  places: readonly string[],
  send: typeof fetch = fetch,
): Promise<boolean> {
  // The index keeps its name, so the browser asks whether its copy is still right.
  const index = BoardIndex.parse(await (await ask(send, INDEX, 'no-cache')).json());
  const before = await boardIndex(db);
  const here = new Set(await db.board.toCollection().primaryKeys());
  const came: KeptBoard[] = [];
  let all = true;
  for (const place of places) {
    try {
      const [whole, changes] = await Promise.all(
        filesOf(index, place).map(async (name) => {
          if (here.has(name)) return undefined;
          // Kept here, so the browser needn't keep another.
          const bytes = new Uint8Array(await (await ask(send, name, 'no-store')).arrayBuffer());
          return { name, bytes, holds: await opened(bytes) };
        }),
      );
      // Read before they're kept, so none takes the place of one that can be.
      if (whole !== undefined) BoardFile.parse(whole.holds);
      if (changes !== undefined) Changes.parse(changes.holds);
      for (const file of [whole, changes]) {
        if (file !== undefined) came.push({ name: file.name, bytes: file.bytes });
      }
    } catch (error) {
      logger.warn('Job board: a place’s files couldn’t be had', place, error);
      all = false;
      const had = before?.places[place];
      if (had !== undefined) index.places[place] = had;
    }
  }

  const named = new Set([
    ...[INDEX, STARTUP_JOBS, STARTUP_JOBS_CHANGED],
    ...places.flatMap((place) => filesOf(index, place)),
  ]);
  const gone = [...here].filter((name) => !named.has(name));
  // Whoever is showing them would read them all again.
  if (index.at === before?.at && came.length === 0 && gone.length === 0) return all;
  await db.transaction('rw', db.board, async () => {
    await db.board.bulkDelete(gone);
    await db.board.bulkPut([...came, { name: INDEX, index }]);
  });
  return all;
}

/** A place's jobs as they were at a refresh, and the names of the files they were in. */
export interface PlaceFile {
  of: string;
  file: BoardFile;
}

/**
 * A place's jobs as they were at the last refresh. Nothing where its files aren't here yet. Where
 * they were `read` before and are still the same, that's given back: a file's name says what's in
 * it, and a big one takes a while to open.
 */
export async function boardFile(
  db: AppDb,
  place: string,
  read?: PlaceFile,
): Promise<PlaceFile | undefined> {
  const kept = await db.transaction('r', db.board, async () => {
    const index = await boardIndex(db);
    if (index === undefined) return undefined;
    const names = filesOf(index, place);
    const of = names.join(' ');
    return { of, rows: read?.of === of ? undefined : await db.board.bulkGet(names) };
  });
  if (kept === undefined) return undefined;
  const { of, rows } = kept;
  if (rows === undefined) return read;
  // The board has none there now.
  if (rows.length === 0) return { of, file: packed([]) };
  const [whole, changes] = await Promise.all(
    rows.map((row) =>
      row !== undefined && 'bytes' in row ? opened(row.bytes) : Promise.resolve(undefined),
    ),
  );
  // A place's two files are kept together or not at all.
  if (whole === undefined) return undefined;
  const file = BoardFile.parse(whole);
  return { of, file: changes === undefined ? file : withChanges(file, Changes.parse(changes)) };
}
