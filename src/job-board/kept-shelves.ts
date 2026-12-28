import { z } from 'zod';
import { logger } from '../lib/logger';
import type { AppDb } from '../storage/db';
import { askHosted, unzipped } from './hosted';
import { FORM, keptAgain, KeptTable, keptTable, readKept } from './kept-table';
import {
  GoneFile,
  packFile,
  type Part,
  SHELF_FILES,
  SHELF_INDEX,
  type Shelf,
  ShelfIndex,
  tableFile,
} from './shelf-index';
import { inOrderFor } from './shelves';
import { TableFile } from './table';
import { type TitledTable, withTitles } from './table-fit';
import { addEarned, packOf } from './word-index';

/*
 * The job board's shelves, kept in the browser (DESIGN 7, "Every job there is"): every table of every
 * shelf, those with the jobs in someone's own countries first, and of the words that postings ask
 * for, the packs their profile's are in. A table is kept in the form that's quickest to read
 * (`kept-table.ts`) and the rest as they came. As a file's name says what's in it, one that's here is
 * never asked for again.
 */

/** How many files are asked for at once. */
const AT_ONCE = 6;

/** What's here, as the index says it of what's hosted. */
const ShelvesHere = z.object({
  name: z.literal(SHELF_INDEX),
  /** When the files here were written, as of the last time that all of them came: 0 until then. */
  at: z.number(),
  /** Each shelf whose files came, which are here but for its packs of words new since (`packsHere`), */
  shelves: ShelfIndex.shape.shelves,
  /** and the names of the others there are. */
  coming: z.array(z.string()),
  /**
   * Whether they're all as one index has them, so no job is on two: not while a refresh has brought
   * some of them, and not said by an older copy of this.
   */
  isOfOne: z.boolean().optional(),
  /** The form the tables are kept in (`FORM`): an older copy of this kept them as they came. */
  form: z.number().optional(),
});
export type ShelvesHere = z.infer<typeof ShelvesHere>;

/** A row of the `shelves` table: what's here, or a file by its name, a table in a form of its own. */
export const KeptShelves = z.union([
  ShelvesHere,
  z.object({ name: z.string(), bytes: z.instanceof(Uint8Array) }),
  z.object({ name: z.string(), table: KeptTable }),
]);
export type KeptShelves = z.infer<typeof KeptShelves>;

/** What a file that's kept as it came says. */
export async function fileIn(row: KeptShelves | undefined): Promise<unknown> {
  if (row === undefined || !('bytes' in row)) throw new Error('it isn’t here');
  return unzipped(new Uint8Array(row.bytes));
}

/** Reads a table that's here: in the form it's kept in now, or as it came. */
export const tableIn = async (row: KeptShelves | undefined): Promise<TitledTable> =>
  row !== undefined && 'table' in row
    ? readKept(row.table)
    : withTitles(TableFile.parse(await fileIn(row)));

/** What someone needs of the board's files. */
export interface Wanted {
  /** The countries whose jobs they look at, for those to come first. */
  countries: readonly string[];
  /** Their profile's words, for the packs that say which jobs ask for them. */
  words: ReadonlySet<string>;
  /** Whether they still want them: nothing more is asked for once they don't. */
  isOn: () => Promise<boolean>;
}

/** The names of a part's packs that some words are in. */
const packsOf = ({ name, packs }: Part, words: ReadonlySet<string>): string[] => {
  const theirs = new Set([...words].map((word) => packOf(word, packs)));
  return [...theirs].map((pack) => packFile(name, pack));
};

/** A shelf's files, less the packs of words that have none of theirs. */
export const filesOf = ({ parts, gone }: Shelf, words: ReadonlySet<string>): string[] => [
  ...parts.map(({ name }) => tableFile(name)),
  ...(gone === undefined ? [] : [gone]),
  ...parts.flatMap((part) => packsOf(part, words)),
];

/** What's here of the shelves: nothing before the first refresh. */
export async function shelvesHere(db: AppDb): Promise<ShelvesHere | undefined> {
  const kept = await db.shelves.get(SHELF_INDEX);
  return kept !== undefined && 'shelves' in kept ? kept : undefined;
}

/**
 * The packs that some words are in, of each of these parts that has all of them here. A profile's
 * words can change before the packs for them have come, or while they can't be had, and which jobs
 * ask for one whose pack isn't here isn't known: that's not the same as none of them asking for it.
 */
export async function packsHere(
  db: AppDb,
  parts: readonly Part[],
  words: ReadonlySet<string>,
): Promise<Map<string, Uint8Array[]>> {
  const wanted = parts.map((part) => ({ name: part.name, packs: packsOf(part, words) }));
  const rows = await db.shelves.bulkGet(wanted.flatMap(({ packs }) => packs));
  const here = new Map(
    rows.flatMap((row) => (row !== undefined && 'bytes' in row ? [[row.name, row.bytes]] : [])),
  );
  return new Map(
    wanted.flatMap(({ name, packs }) => {
      const its = packs.flatMap((pack) => here.get(pack) ?? []);
      return its.length === packs.length ? [[name, its]] : [];
    }),
  );
}

const isSame = (one: Shelf, other: Shelf | undefined) =>
  JSON.stringify(one) === JSON.stringify(other);

/** One of a shelf's files as it's kept. One that can't be read is an error, so it never is. */
async function rowOf(
  name: string,
  bytes: Uint8Array<ArrayBuffer>,
  { gone }: Shelf,
): Promise<KeptShelves> {
  if (name !== gone && name.endsWith('.gz')) {
    return { name, table: keptTable(await unzipped(bytes)) };
  }
  if (name === gone) GoneFile.parse(await unzipped(bytes));
  else if (!addEarned(bytes, new Set(), new Uint32Array())) throw new Error(`${name} isn’t whole`);
  return { name, bytes };
}

/**
 * Keeps those of these shelves' tables that are here in the form of now, and says whether every one
 * is. One that couldn't be is still read as it was.
 */
async function keepAgain(db: AppDb, shelves: readonly Shelf[]): Promise<boolean> {
  let all = true;
  // One at a time, as each can be big.
  for (const part of new Set(shelves.flatMap(({ parts }) => parts.map((one) => one.name)))) {
    const name = tableFile(part);
    const row = await db.shelves.get(name);
    if (row === undefined) continue;
    let table: KeptTable;
    try {
      table = 'table' in row ? keptAgain(row.table) : keptTable(await fileIn(row));
    } catch (error) {
      // It's fetched again, as one that's lost is.
      logger.warn('Job board: a table here couldn’t be read', name, error);
      await db.shelves.delete(name);
      continue;
    }
    try {
      await db.shelves.put({ name, table });
    } catch (error) {
      // Such as with no room left, as it takes more.
      logger.warn('Job board: a table here couldn’t be kept again', name, error);
      all = false;
    }
  }
  return all;
}

/**
 * Does something for each of some names, a few at a time. Where one of them fails the rest are still
 * done, but by fewer each time, so a host that's down is asked for no more than those few.
 */
async function forEachOf(names: readonly string[], job: (name: string) => Promise<void>) {
  const left = [...names];
  const work = async () => {
    for (let name = left.shift(); name !== undefined; name = left.shift()) await job(name);
  };
  const ended = await Promise.allSettled(Array.from({ length: AT_ONCE }, work));
  const failed = ended.find((one) => one.status === 'rejected');
  if (failed !== undefined) throw failed.reason;
}

const ask = (send: typeof fetch, name: string, cache: RequestCache) =>
  askHosted(send, `${SHELF_FILES}/${name}`, cache);

/** What's hosted, as its index says. It keeps its name, so the browser asks if its copy is right. */
export const hostedIndex = async (send: typeof fetch = fetch): Promise<ShelfIndex> =>
  ShelfIndex.parse(await (await ask(send, SHELF_INDEX, 'no-cache')).json());

/**
 * Brings the shelves kept up to what's `hosted`: asks for the files that aren't here, a shelf at a
 * time, and lets go of the ones that aren't needed any more. A shelf is there to read once all of its
 * files are, so one that's cut off goes on from the files that came. One whose files can't be had
 * stays as it was, and is asked for again the next time. Gives whether every shelf's could be had.
 * Where they're no longer wanted, it stops there, and says and lets go of nothing.
 */
export async function refreshShelves(
  db: AppDb,
  hosted: ShelfIndex,
  { countries, words, isOn }: Wanted,
  send: typeof fetch = fetch,
): Promise<boolean> {
  const before = await shelvesHere(db);
  // The ones hosted too, as a refresh that was cut off can have left some that no shelf has yet.
  let form = before === undefined ? FORM : before.form;
  if (before !== undefined && form !== FORM) {
    const both = [...Object.values(before.shelves), ...Object.values(hosted.shelves)];
    if (await keepAgain(db, both)) form = FORM;
  }
  const here = new Set(await db.shelves.toCollection().primaryKeys());
  const { first, rest } = inOrderFor(countries, hosted.shelves);
  const order = [...first, ...rest];

  const shelves = Object.fromEntries(
    Object.entries(before?.shelves ?? {}).filter(([shelf]) => order.includes(shelf)),
  );
  let at = before?.at ?? 0;
  let isOfOne = before === undefined || before.isOfOne === true;
  let last = JSON.stringify(before);
  /** Whether files have come since it was last said. */
  let hasMore = false;
  /** Says what's here now, where that's something new to whoever is showing it: whether it was. */
  const say = async () => {
    const coming = order.filter((shelf) => shelves[shelf] === undefined);
    const now: ShelvesHere = { name: SHELF_INDEX, at, shelves, coming, isOfOne, form };
    if (!hasMore && JSON.stringify(now) === last) return false;
    hasMore = false;
    last = JSON.stringify(now);
    await db.shelves.put(now);
    return true;
  };
  await say();

  // Whoever is showing them reads them all again each time, so not after every shelf: after the
  // first that comes, after the last with jobs in their countries, and once they've all been asked for.
  let hasSaid = false;

  const off = new AbortController();
  let all = true;
  for (const [shelf, its] of order.map((name) => [name, hosted.shelves[name]] as const)) {
    if (its === undefined) continue;
    const missing = filesOf(its, words).filter((name) => !here.has(name));
    try {
      await forEachOf(missing, async (name) => {
        if (!(await isOn())) off.abort();
        if (off.signal.aborted) return;
        // Kept here, so the browser needn't keep another.
        const bytes = new Uint8Array(await (await ask(send, name, 'no-store')).arrayBuffer());
        await db.shelves.put(await rowOf(name, bytes, its));
      });
      if (off.signal.aborted) return false;
      if (!isSame(its, shelves[shelf])) {
        shelves[shelf] = its;
        isOfOne = Object.entries(shelves).every(([name, one]) => isSame(one, hosted.shelves[name]));
      }
      if (missing.length > 0) hasMore = true;
    } catch (error) {
      logger.warn('Job board: a shelf’s files couldn’t be had', shelf, error);
      all = false;
    }
    const isDue = !hasSaid || shelf === first.at(-1);
    if (isDue && shelf !== order.at(-1)) hasSaid = (await say()) || hasSaid;
  }

  if (all) {
    at = hosted.at;
    isOfOne = true;
  }
  await say();
  const named = new Set([SHELF_INDEX]);
  for (const its of [...Object.values(shelves), ...Object.values(hosted.shelves)]) {
    for (const name of filesOf(its, words)) named.add(name);
  }
  await db.shelves.bulkDelete([...here].filter((name) => !named.has(name)));
  return all;
}
