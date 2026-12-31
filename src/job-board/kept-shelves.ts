import { z } from 'zod';
import { logger } from '../lib/logger';
import type { AppDb } from '../storage/db';
import { bring } from './bring';
import type { BoardComing } from './coming';
import { askHosted, bytesOf, unzipped } from './hosted';
import { FORM, keptAgain, KeptTable, keptTable, readKept } from './kept-table';
import {
  GoneFile,
  packFile,
  type Part,
  SHELF_FILES,
  SHELF_INDEX,
  Shelf,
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

/**
 * How many files are asked for at once: few tables, as they're big, so each comes in time on a slow
 * line, and many packs, as they're small and nearly all the wait is for each to start coming.
 */
const AT_ONCE = { tables: 12, packs: 100 };
/**
 * How much of the wait for them the tables are, of 1, where the packs are the rest: they're nearly all
 * there is to fetch, and the packs' wait is for each to start coming.
 */
const TABLES_SHARE = 0.9;
/** How long whoever is showing the jobs goes, in milliseconds, before the ones here since are said. */
const SAID_EVERY = 3000;

/**
 * The newest of a shelf's tables are shown before its others have come, where there are so many jobs
 * in those that they're worth not waiting for, and so many in the newest that there's a page to show.
 */
const NEWEST_FIRST = { others: 50_000, newest: 10_000 };

const NO_WORDS: ReadonlySet<string> = new Set();

/** A shelf that's here, whole or in part. */
const HereShelf = Shelf.extend({
  /** How many of its parts, from the first, are still to come: the ones here are those after. */
  without: z.number().optional(),
});
export type HereShelf = z.infer<typeof HereShelf>;

/** What's here, as the index says it of what's hosted. */
const ShelvesHere = z.object({
  name: z.literal(SHELF_INDEX),
  /** When the files here were written, as of the last time that all of them came: 0 until then. */
  at: z.number(),
  /** Each shelf whose files came, which are here but for its packs of words new since (`packsHere`), */
  shelves: z.record(z.string(), HereShelf),
  /** and the names of the ones that haven't all come, any that are here in part with them. */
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
  /** Told as they come how much of what's needed is here. */
  onShare?: (come: Omit<BoardComing, 'jobs'>) => void;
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

/**
 * A shelf with only the newest of its parts, where it's worth showing before the others have come:
 * its last ones, as each day's go after what was there.
 */
function newestOf(its: Shelf): HereShelf | undefined {
  let without = its.parts.length;
  let newest = 0;
  while (without > 0 && newest < NEWEST_FIRST.newest) {
    without -= 1;
    newest += its.parts[without]?.jobs ?? 0;
  }
  const others = its.parts.slice(0, without).reduce((count, { jobs }) => count + jobs, 0);
  if (others < NEWEST_FIRST.others) return undefined;
  return { ...its, parts: its.parts.slice(without), without };
}

/** How many shelves there are, one that's here in part counted as half of one. */
export const shelvesAmong = (shelves: ShelvesHere['shelves']): number =>
  Object.values(shelves).reduce((n, { without }) => n + (without === undefined ? 1 : 0.5), 0);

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

const sumOf = <T>(all: readonly T[], of: (one: T) => number): number =>
  all.reduce((sum, one) => sum + of(one), 0);

/**
 * How much of what's needed is here, 0 to 1: of each table by its jobs, so a big one counts as it
 * comes, for each shelf and for them all, and then of the packs. Where there are no words yet,
 * theirs are still to be asked for.
 */
function sharesOf(hosted: ShelfIndex, isHere: (name: string) => boolean, words: Wanted['words']) {
  const parts = Object.values(hosted.shelves).flatMap((its) => its.parts);
  const packs = new Set(parts.flatMap((part) => packsOf(part, words)));
  let packsCame = [...packs].filter(isHere).length;
  /** How much has come of each file that's on its way. */
  const coming = new Map<string, number>();
  return {
    /** So much of a file has come: all of it once it's kept. */
    came: (name: string, share: number) => {
      coming.set(name, share);
      if (share === 1 && packs.has(name)) packsCame += 1;
    },
    now: () => {
      const shelves = Object.entries(hosted.shelves).map(([shelf, its]) => {
        const filed = sumOf(its.parts, (part) => part.jobs);
        const came = sumOf(its.parts, (part) => {
          const name = tableFile(part.name);
          return part.jobs * (isHere(name) ? 1 : (coming.get(name) ?? 0));
        });
        // Its parts have the ones that are gone since too, until it's next written whole.
        return { shelf, jobs: its.jobs, share: filed === 0 ? 1 : came / filed };
      });
      const all = sumOf(shelves, ({ jobs }) => jobs);
      const tables = all === 0 ? 1 : sumOf(shelves, ({ jobs, share }) => jobs * share) / all;
      const fit = packsCame / Math.max(1, packs.size);
      return { share: TABLES_SHARE * tables + (1 - TABLES_SHARE) * fit, shelves, fit };
    },
  };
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

const ask = (send: typeof fetch, name: string, cache: RequestCache, priority?: RequestPriority) =>
  askHosted(send, `${SHELF_FILES}/${name}`, cache, priority);

/** What's hosted, as its index says. It keeps its name, so the browser asks if its copy is right. */
export const hostedIndex = async (send: typeof fetch = fetch): Promise<ShelfIndex> =>
  ShelfIndex.parse(await (await ask(send, SHELF_INDEX, 'no-cache')).json());

/**
 * Brings the shelves kept up to what's `hosted`: asks for the files that aren't here, and lets go
 * of the ones that aren't needed any more. Those with the jobs in their countries come first, with
 * the packs that say how well each fits, the first of them beside its tables, then every other
 * shelf's tables, then their packs, which are most of the files. A shelf is there to read once its
 * tables are, so all the jobs can be looked among while the fits of some are still to come; one
 * that was here before stays as it was until all of its files have come. The newest of the first
 * shelf's, where it's big, are there to read before the rest of it. One that's cut off goes on
 * from the files that came, and one whose files can't be had is asked for again the next time.
 * Gives whether every file could be had. Where they're no longer wanted, it stops there, and says
 * and lets go of nothing.
 */
export async function refreshShelves(
  db: AppDb,
  hosted: ShelfIndex,
  { countries, words, isOn, onShare }: Wanted,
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
  const [nearest] = first;

  const shelves = Object.fromEntries(
    Object.entries(before?.shelves ?? {}).filter(([shelf]) => order.includes(shelf)),
  );
  let at = before?.at ?? 0;
  let isOfOne = before === undefined || before.isOfOne === true;
  let last = JSON.stringify(before);
  let saidAt = Date.now();
  /** Whether files have come since it was last said, for shelves that are said as they were. */
  let hasMore = false;
  /** Whether a shelf is here, and not in part. */
  const isWhole = (shelf: string) => {
    const its = shelves[shelf];
    return its !== undefined && its.without === undefined;
  };
  /** Says what's here now, where that's something new to whoever is showing it. */
  const say = async () => {
    const coming = order.filter((shelf) => !isWhole(shelf));
    // As they are now: more can come while this is being kept.
    const now: ShelvesHere = {
      ...{ name: SHELF_INDEX, at, shelves: { ...shelves }, coming, isOfOne, form },
    };
    if (!hasMore && JSON.stringify(now) === last) return;
    hasMore = false;
    last = JSON.stringify(now);
    saidAt = Date.now();
    await db.shelves.put(now);
  };
  await say();

  /** The newest of the nearest shelf, where they're to be shown before the rest of it. */
  const hostedNearest = nearest === undefined ? undefined : hosted.shelves[nearest];
  const newest =
    nearest === undefined || hostedNearest === undefined || isWhole(nearest)
      ? undefined
      : newestOf(hostedNearest);
  const newestFiles = new Set(newest && filesOf(newest, words));
  /** Those of them that aren't here yet, with the packs that say how well each fits. */
  const newestToCome = new Set([...newestFiles].filter((name) => !here.has(name)));
  /** What a shelf needs here to be read as it's hosted: every file, where another is read till then. */
  const neededFor = (shelf: string, its: Shelf) => filesOf(its, isWhole(shelf) ? words : NO_WORDS);
  /** Has those of these shelves that can be read now be as they're hosted: whether any is new so. */
  const settle = (names: readonly string[]) => {
    let isNew = false;
    for (const shelf of names) {
      const its = hosted.shelves[shelf];
      if (its === undefined || isSame(its, shelves[shelf])) continue;
      const isHere = neededFor(shelf, its).every((name) => here.has(name));
      const areNewest = shelf === nearest && newestToCome.size === 0;
      const now = isHere ? its : areNewest ? newest : undefined;
      if (now === undefined || isSame(now, shelves[shelf])) continue;
      shelves[shelf] = now;
      isNew = true;
    }
    if (isNew) {
      isOfOne = Object.entries(shelves).every(([name, one]) =>
        isSame(one, one.without === undefined ? hosted.shelves[name] : newest),
      );
    }
    return isNew;
  };

  const share = sharesOf(hosted, (name) => here.has(name), words);
  onShare?.(share.now());
  let hasStopped = false;
  /** Whether they've stopped wanting them. */
  const isOff = () => hasStopped;
  /** Why each file that couldn't be had couldn't. */
  const failed = new Map<string, unknown>();
  /**
   * The files of some shelves that aren't here, each with its shelf: the packs of the tables that
   * are, or of those `coming` too.
   */
  const missing = (group: readonly string[], what: 'tables' | 'packs', coming = false) =>
    new Map(
      group.flatMap((shelf) => {
        const its = hosted.shelves[shelf];
        if (its === undefined) return [];
        const parts = its.parts.filter(({ name }) => coming || here.has(tableFile(name)));
        const names =
          what === 'tables' ? filesOf(its, NO_WORDS) : parts.flatMap((one) => packsOf(one, words));
        return names.filter((name) => !here.has(name)).map((name) => [name, its] as const);
      }),
    );
  /** Brings those: whether some of the shelves can be read as they're hosted for it. */
  const bringThe = async (group: readonly string[], what: 'tables' | 'packs', coming = false) => {
    const wanted = missing(group, what, coming);
    const isOfNewest = (name: string) => Number(newestFiles.has(name));
    const names = [...wanted.keys()].sort((one, other) => isOfNewest(other) - isOfNewest(one));
    const lost = await bring(names, AT_ONCE[what], async (name) => {
      if (!isOff() && !(await isOn())) hasStopped = true;
      const its = wanted.get(name);
      if (isOff() || its === undefined) return;
      // Kept here, so the browser needn't keep another.
      const waits = newest !== undefined && its === hostedNearest && !newestFiles.has(name);
      const answer = await ask(send, name, 'no-store', waits ? 'low' : 'auto');
      const bytes = await bytesOf(answer, (some) => {
        // Not all of it till it's kept.
        share.came(name, some * 0.99);
        onShare?.(share.now());
      });
      await db.shelves.put(await rowOf(name, bytes, its));
      here.add(name);
      share.came(name, 1);
      onShare?.(share.now());
      hasMore = true;
      // The newest can be shown as soon as the last of theirs is here.
      const isOfTheirs = newestToCome.delete(name);
      if ((isOfTheirs || Date.now() - saidAt >= SAID_EVERY) && settle(group)) await say();
    });
    for (const [name, why] of lost) failed.set(name, why);
    return settle(group);
  };

  // Whoever is showing them reads them all again each time they're said, so it's not after each file.
  const groups = [first.slice(0, 1), first.slice(1), rest].filter(({ length }) => length > 0);
  for (const group of groups) {
    const tables = bringThe(group, 'tables');
    // The first can't be put in order without their packs, so those come beside them. Nearly all the
    // wait for a pack is for it to start coming, so the tables are hardly later for it.
    const isNearest = group[0] === nearest;
    const beside = isNearest ? bringThe(group, 'packs', true) : undefined;
    const isNew = await tables;
    if (!isOff() && isNew && missing(group, 'packs').size > 0) await say();
    await (beside ?? bringThe(group, 'packs'));
    if (isOff()) return false;
    if (group !== groups.at(-1)) await say();
  }

  let all = true;
  for (const shelf of order) {
    const its = hosted.shelves[shelf];
    const lost = its && filesOf(its, words).find((name) => !here.has(name));
    if (lost === undefined) continue;
    logger.warn('Job board: a shelf’s files couldn’t be had', shelf, failed.get(lost));
    all = false;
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
