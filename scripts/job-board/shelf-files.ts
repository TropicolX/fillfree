// Writes the board's jobs on their shelves (`src/job-board/shelves.ts`), for `files.ts`: each shelf a
// big table and a small one for each day since, with the words their postings ask for in packs. The
// newest jobs of a shelf with many are in a small table of their own from the start, and the others
// in as many big ones as it takes for each to be a file that can be put up.
//
// A table that's hosted is never changed, as whoever has it won't ask for it again. So each run says
// which of its jobs are gone, and writes the ones that are new or that changed in that day's table.
// Once a third of a shelf has turned over that way it's written whole again, or before that where
// there would be more files than can be put up.
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import type { EmployerJobs } from '../../src/job-board/job';
import { placesOf } from '../../src/job-board/places';
import {
  packFile,
  packsFolder,
  type Part,
  type Shelf,
  SHELF_FILES,
  SHELF_INDEX,
  ShelfIndex,
  tableFile,
} from '../../src/job-board/shelf-index';
import { shelfOf } from '../../src/job-board/shelves';
import { openTable, TableFile, tableOf } from '../../src/job-board/table';
import { wordPacksOf } from '../../src/job-board/word-index';
import { MOST_BYTES, MOST_FILES } from './check';
import { writeWhole } from './kept-files';

/** The share of the last files' jobs there have to be for a fall to be the market's, and no fault. */
const STILL_THERE = 0.8;

/** The share of a shelf's jobs that can be gone or in its small tables before it's written whole. */
const TURNED_OVER = 1 / 3;
/** The most tables a shelf is in, as each is another file or two to fetch. */
const MOST_PARTS = 15;

/**
 * How many of a shelf's jobs are the newest of them, in a table of their own, where it has so many
 * times that: 0.7 MB in place of 13, so someone new needn't wait for those to see any. A table more
 * is more packs of words to ask for as well, so smaller shelves are in one.
 */
const NEWEST = 25_000;
const TIMES = 4;

/**
 * The most jobs a table can have, for its file to be one that can be put up (`MOST_BYTES`). A big
 * table takes 25 to 33 bytes a job, so there's room for each to say a third more.
 */
const IN_A_TABLE = 600_000;

/**
 * How many packs a table's words are in. More would mean less to fetch, but more files than can be
 * put up (`check.ts`). For so many files in all, the least is fetched where they go by the square
 * root of a table's jobs: four times the jobs are twice the files. A small table's are in one, as
 * someone's words would be in most of its packs, and they'd ask for nearly all of them.
 *
 * There's always a power of two of them, so every shelf splits the words the same way, only finer or
 * coarser: whoever saw which packs of all of them were asked for would know no more of the words
 * than from the shelf with the most. By other numbers each would rule out words the others hadn't.
 */
const PACKS_A_ROOT = 0.8;
const IN_ONE = 5_000;
export const packsFor = (jobs: number): number =>
  jobs < IN_ONE ? 1 : 2 ** Math.round(Math.log2(PACKS_A_ROOT * Math.sqrt(jobs)));
const isPowerOfTwo = (packs: number) => Number.isInteger(Math.log2(packs));

/**
 * The most files the shelves' tables and packs can be: the last run's stay beside them, and both
 * have to fit, with the few that are neither.
 */
const MOST_IN_ALL = MOST_FILES / 2 - 100;

/** What a file is named by: a bit of the hash of what's in it. */
const hashOf = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex').slice(0, 12);

const countOf = (held: readonly EmployerJobs[]) =>
  held.reduce((count, { jobs }) => count + jobs.length, 0);

/** Some employers' jobs that are right, by each one's place among them, and no employer without any. */
function only(held: readonly EmployerJobs[], isRight: (at: number) => boolean): EmployerJobs[] {
  let at = -1;
  return held
    .map(({ employer, jobs }) => ({
      employer,
      jobs: jobs.filter(() => {
        at += 1;
        return isRight(at);
      }),
    }))
    .filter(({ jobs }) => jobs.length > 0);
}

/** A job's name among all the board's. */
const nameOf = ({ board, name }: EmployerJobs['employer'], job: string) =>
  `${board}:${name}/${job}`;

/** Each job of a table by its name, and all that's said of it but when it was found. */
function saidIn(table: TableFile): { name: string; said: string }[] {
  const { length, jobAt, asksAt } = openTable(table);
  return Array.from({ length }, (_, place) => {
    const filed = jobAt(place);
    if (filed === undefined) return { name: '', said: '' };
    const { at: _at, foundAt: _foundAt, employer, ...job } = filed;
    // The words it asks for change too often to follow: they're read again when a shelf's written
    // whole, and as the job is opened. What the filters and the row say of it is all here.
    const degree = asksAt(place)?.degree;
    return { name: nameOf(employer, job.job), said: JSON.stringify([employer, job, degree]) };
  });
}

/** How a shelf goes on from the tables it's in. */
interface Next {
  /** How many of the tables stay, from the first, and the jobs of each that are gone. */
  stay: number;
  gone: number[][];
  /** The jobs to write in a table after those. */
  fresh: EmployerJobs[];
}

/**
 * What to write so that a shelf's tables, written on their days, have the jobs held now. The first
 * `whole` of them were written at once, and none can have more jobs than `inATable`.
 */
export function nextOf(
  last: readonly { day: string; table: TableFile }[],
  held: readonly EmployerJobs[],
  day: string,
  whole = 1,
  inATable = IN_A_TABLE,
): Next {
  // Read as one that's hosted is, so what's the same is said the same: an employer's facts are in the
  // order the layout has them, with nothing it hasn't.
  const now = saidIn(TableFile.parse(tableOf(held)));
  // Today's is written again with what's come since, but not the ones written whole.
  const isToday = last.length > whole && last.at(-1)?.day === day;
  const staying = isToday ? last.slice(0, -1) : last;
  const left = new Map(now.map(({ name, said }, at) => [name, { said, at }]));
  const gone = staying.map(({ table }) =>
    saidIn(table).flatMap(({ name, said }, at) => {
      if (left.get(name)?.said !== said) return [at];
      left.delete(name);
      return [];
    }),
  );
  const isFresh = new Set([...left.values()].map(({ at }) => at));
  const goneCount = gone.reduce((count, its) => count + its.length, 0);
  const inWhole = staying
    .slice(0, whole)
    .reduce((count, { table }, at) => count + table.jobs.job.length - (gone[at]?.length ?? 0), 0);
  const isTurnedOver = goneCount + (now.length - inWhole) > now.length * TURNED_OVER;
  const isTooMuch =
    isFresh.size > inATable || staying.length + Math.min(1, isFresh.size) > MOST_PARTS;
  if (isTurnedOver || isTooMuch) {
    return { stay: 0, gone: [], fresh: [...held] };
  }
  return { stay: staying.length, gone, fresh: only(held, (at) => isFresh.has(at)) };
}

/** How the tables of a shelf that's written whole are filled. */
interface Filled {
  /** How many of the newest jobs are apart, where there are many more. */
  newest: number;
  /** The most jobs in a table. */
  inATable: number;
}

/** How many jobs are in each of the tables that so many are written whole in, the newest's last. */
function inWhole(jobs: number, { newest, inATable }: Filled): number[] {
  const isApart = jobs >= newest * TIMES;
  const others = isApart ? jobs - newest : jobs;
  const tables = Math.max(1, Math.ceil(others / inATable));
  const upTo = (table: number) => Math.floor((others * table) / tables);
  const each = Array.from({ length: tables }, (_, table) => upTo(table + 1) - upTo(table));
  return isApart ? [...each, newest] : each;
}

/**
 * Jobs by the tables they're written whole in. Where the newest are apart the others are in their
 * employers' order, so few employers are in two of the tables.
 */
function wholeOf(held: readonly EmployerJobs[], filled: Filled): EmployerJobs[][] {
  const posted = held.flatMap(({ jobs }) => jobs.map(({ postedAt }) => postedAt ?? 0));
  const each = inWhole(posted.length, filled);
  if (each.length === 1) return [[...held]];
  const places = posted.map((_, at) => at);
  places.sort((one, other) => (posted[other] ?? 0) - (posted[one] ?? 0));
  const newest = posted.length >= filled.newest * TIMES ? filled.newest : 0;
  const inOrder = places.slice(newest).sort((one, other) => one - other);
  inOrder.push(...places.slice(0, newest));
  let from = 0;
  return each.map((count) => {
    const its = new Set(inOrder.slice(from, (from += count)));
    return only(held, (at) => its.has(at));
  });
}

/** What a shelf has now, what it was in, and how it goes on from that. */
interface Plan extends Next {
  shelf: string;
  held: readonly EmployerJobs[];
  was: Shelf | undefined;
}

/**
 * Some shelves' plans, with as many of them written whole as it takes to be `most` files or fewer:
 * the ones that save the most, as they're in the most tables.
 */
function fitting(plans: readonly Plan[], most: number, filled: Filled): Plan[] {
  const filesIn = (packs: readonly number[]) => packs.reduce((count, its) => count + 1 + its, 0);
  const each = plans.map((plan) => {
    const { held, was, stay, fresh } = plan;
    const whole = filesIn(inWhole(countOf(held), filled).map(packsFor));
    const left = filesIn((was?.parts ?? []).slice(0, stay).map(({ packs }) => packs));
    const more = fresh.length === 0 ? 0 : filesIn([packsFor(countOf(fresh))]);
    return { plan, files: stay === 0 ? whole : left + more, whole };
  });
  let over = each.reduce((sum, { files }) => sum + files, 0) - most;
  const saves = ({ files, whole }: (typeof each)[number]) => files - whole;
  for (const one of each.toSorted((a, b) => saves(b) - saves(a))) {
    if (over <= 0 || saves(one) <= 0) break;
    one.plan = { ...one.plan, stay: 0, gone: [], fresh: [...one.plan.held] };
    over -= saves(one);
  }
  return each.map(({ plan }) => plan);
}

/** Employers' jobs by shelf, in the employers' order, one that's there twice only once. */
function byShelf(employers: readonly EmployerJobs[]): Map<string, EmployerJobs[]> {
  const shelves = new Map<string, EmployerJobs[]>();
  const names = new Set<string>();
  for (const { employer, jobs } of employers) {
    const once = jobs.filter(({ job }) => {
      const name = nameOf(employer, job);
      return !names.has(name) && names.add(name);
    });
    for (const [shelf, its] of Map.groupBy(once, shelfOf)) {
      shelves.set(shelf, [...(shelves.get(shelf) ?? []), { employer, jobs: its }]);
    }
  }
  return shelves;
}

/** How many of some employers' jobs are in each place, by the places' names. */
function countByPlace(held: readonly EmployerJobs[]): Record<string, number> {
  const counts = new Map<string, number>();
  for (const place of held.flatMap(({ jobs }) => jobs.flatMap(placesOf))) {
    counts.set(place, (counts.get(place) ?? 0) + 1);
  }
  return Object.fromEntries([...counts].sort(([a], [b]) => a.localeCompare(b)));
}

/**
 * Writes the shelves' files in a folder's `files`, and says how it went. Where too many of the last
 * ones' jobs are gone it's an error, unless having `fewer` is said to be right. Beside them go the
 * names of the companies that have `none` open. A shelf with many has so many of the `newest` apart,
 * no table has more than so many jobs `inATable`, and there are at `most` so many files, as far as
 * writing shelves whole can do that.
 */
export function writeShelves(
  folder: string,
  employers: readonly EmployerJobs[],
  now: number,
  {
    fewer = false,
    none = [],
    newest = NEWEST,
    inATable = IN_A_TABLE,
    most = MOST_IN_ALL,
  }: { fewer?: boolean; none?: readonly string[]; most?: number } & Partial<Filled> = {},
): string {
  const filled = { newest, inATable };
  const to = join(folder, 'files', SHELF_FILES);
  const index = join(to, SHELF_INDEX);
  const last = existsSync(index)
    ? ShelfIndex.parse(JSON.parse(readFileSync(index, 'utf8')))
    : undefined;
  const onShelves = byShelf(employers);
  const jobs = countOf([...onShelves.values()].flat());
  if (!fewer && last !== undefined && jobs < last.jobs * STILL_THERE) {
    const fell = `${String(jobs)} jobs, where there were ${String(last.jobs)}`;
    throw new Error(`${fell}: the last files are left as they are`);
  }
  mkdirSync(join(to, 'words'), { recursive: true });
  const day = new Date(now).toISOString().slice(0, 10);

  /**
   * What a shelf is in now: nothing where a table of it is lost, has its words in packs counted
   * another way or more jobs than one can have now, or has many with the newest among them, so it's
   * written whole.
   */
  const tablesOf = ({ parts, whole = 1 }: Shelf) => {
    const isRight = ({ name, packs, jobs }: Part) =>
      isPowerOfTwo(packs) && jobs <= inATable && existsSync(join(to, tableFile(name)));
    const isInOne = whole === 1 && (parts[0]?.jobs ?? 0) >= newest * TIMES;
    if (isInOne || !parts.every(isRight)) return [];
    return parts.map((part) => {
      const bytes = readFileSync(join(to, tableFile(part.name)));
      return { day: part.day, table: TableFile.parse(JSON.parse(gunzipSync(bytes).toString())) };
    });
  };
  const writePart = (shelf: string, held: readonly EmployerJobs[]): Part => {
    const jobs = countOf(held);
    const table = gzipSync(JSON.stringify(tableOf(held)), { level: 9 });
    const packs = wordPacksOf(held, packsFor(jobs));
    // By its words too: two tables can say the same of jobs that ask for other ones.
    const hash = createHash('sha256').update(table);
    for (const pack of packs) hash.update(pack);
    const name = `${shelf}-${hash.digest('hex').slice(0, 12)}`;
    writeFileSync(join(to, tableFile(name)), table);
    mkdirSync(join(to, packsFolder(name)), { recursive: true });
    for (const [pack, bytes] of packs.entries())
      writeFileSync(join(to, packFile(name, pack)), bytes);
    return { name, day, jobs, packs: packs.length };
  };

  /** Writes a file named by what's in it, and says its name. */
  const writeNamed = (name: string, holds: unknown): string => {
    const bytes = gzipSync(JSON.stringify(holds), { level: 9 });
    const file = `${name}-${hashOf(bytes)}.json.gz`;
    writeFileSync(join(to, file), bytes);
    return file;
  };

  const shelves: ShelfIndex['shelves'] = {};
  let whole = 0;
  const plans = [...onShelves]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([shelf, held]): Plan => {
      const was = last?.shelves[shelf];
      return {
        shelf,
        held,
        was,
        ...nextOf(was ? tablesOf(was) : [], held, day, was?.whole, inATable),
      };
    });
  for (const { shelf, held, was, stay, gone, fresh } of fitting(plans, most, filled)) {
    const parts = was?.parts.slice(0, stay) ?? [];
    const each = stay === 0 ? wholeOf(fresh, filled) : fresh.length > 0 ? [fresh] : [];
    for (const one of each) parts.push(writePart(shelf, one));
    if (stay === 0) whole += 1;
    const its: Shelf = { jobs: countOf(held), parts };
    const writtenAtOnce = stay === 0 ? each.length : (was?.whole ?? 1);
    if (writtenAtOnce > 1) its.whole = writtenAtOnce;
    if (gone.some(({ length }) => length > 0)) its.gone = writeNamed(`${shelf}-gone`, gone);
    shelves[shelf] = its;
  }
  const places = countByPlace([...onShelves.values()].flat());
  const wrote: ShelfIndex = { at: now, jobs, shelves, places };
  if (none.length > 0) wrote.none = writeNamed('none', none);
  writeWhole(index, wrote);

  // The last index's stay: someone may have fetched it a moment ago, and be about to ask for them.
  // But where one of them is too big to be put up, none of them was, and these couldn't be with it.
  const isTooBig = ({ name }: Part) => {
    const table = join(to, tableFile(name));
    return existsSync(table) && statSync(table).size > MOST_BYTES;
  };
  const wasUp = Object.values(last?.shelves ?? {}).some(({ parts }) => parts.some(isTooBig))
    ? undefined
    : last;
  const named = new Set([SHELF_INDEX, 'words', wrote.none, wasUp?.none]);
  for (const { parts, gone } of [shelves, wasUp?.shelves ?? {}].flatMap(Object.values<Shelf>)) {
    for (const { name } of parts) named.add(tableFile(name)).add(packsFolder(name));
    named.add(gone);
  }
  for (const file of [
    ...readdirSync(to),
    ...readdirSync(join(to, 'words')).map((name) => packsFolder(name)),
  ]) {
    if (!named.has(file)) rmSync(join(to, file), { recursive: true });
  }
  const count = Object.keys(shelves).length;
  const quiet = none.length > 0 ? `, and ${String(none.length)} companies with none` : '';
  return `${String(jobs)} jobs on ${String(count)} shelves, ${String(whole)} written whole${quiet}`;
}
