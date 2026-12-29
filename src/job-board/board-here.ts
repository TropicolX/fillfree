import type { FitAgainst } from '../jobs/fit/against';
import { type JobFit, tableFitter } from '../jobs/fit/fit';
import { scorer } from '../jobs/fit/score';
import { earnedInAll } from '../jobs/fit/shares';
import { listedKey } from '../jobs/job';
import { companyKey, matchOf } from '../jobs/match';
import { logger } from '../lib/logger';
import type { AppDb } from '../storage/db';
import type { BoardJob, EmployerJobs, Region } from './job';
import { sharesOf } from './job-asks';
import { type JobList, type ListOf, listsOver } from './job-list';
import {
  fileIn,
  filesOf,
  type HereShelf,
  type KeptShelves,
  packsHere,
  shelvesAmong,
  shelvesHere,
  tableIn,
} from './kept-shelves';
import { sourceOf } from './listed';
import { EVERYWHERE, isLeftOut, leftOutOf, placesFor, placesOf } from './places';
import { GoneFile, type Part, tableFile } from './shelf-index';
import { type KeptStartupJob, STARTUP_JOBS, startupJobsChangedAt } from './startup-jobs';
import { type BoardTable, readTable, tableOf } from './table';
import { tableFits, type TitledTable, withTitles } from './table-fit';
import { type Joined, joined, type Written } from './table-join';
import { AWAY, placesOf as placesIn, THERE } from './table-kept';
import { sayingIn } from './table-words';
import { addEarned, sharesOfOne } from './word-index';

/*
 * The job board as it's kept in the browser, read back as one table to list (DESIGN 7, "Every job
 * there is"): the shelves the background has fetched so far, and Startup Jobs' jobs, which this
 * browser reads for itself, after them.
 */

/** The board's jobs here, as they were at a moment. */
export interface BoardHere {
  /** What they were read from: the same for as long as nothing here has changed. */
  of: string;
  /** When the files were written, and when Startup Jobs' jobs last changed: 0 where there's none. */
  at: { files: number; startupJobs: number };
  table: BoardTable;
  /** Makes lists over it: one maker, as it reads the table once for them all. */
  lists: (of: ListOf) => JobList;
  /** How many shelves are here (`shelvesAmong`), one that can't be read among them. */
  shelves: number;
  /** The shelves whose files haven't all come: none is known before the first index has. */
  coming: ReadonlySet<string> | undefined;
  /** Whether every shelf's jobs are here, to know that one that isn't is gone. */
  isWhole: boolean;
  /** The shelves here in part, the newest of their jobs. */
  inPart: ReadonlySet<string>;
  /** Which of `written` each job came from, by its place in the table, and its place in that. */
  from: Uint32Array;
  within: Uint32Array;
  /** What the table was joined from, Startup Jobs' last. */
  written: readonly Source[];
  together: Joined['together'];
  /** Startup Jobs' jobs that an employer's own board has too, each with where those are. */
  twins: ReadonlyMap<number, readonly number[]>;
}

/** A table that was joined with others: a part of a shelf, or Startup Jobs' jobs as they're kept. */
interface Source extends Written, TitledTable {
  part?: Part;
  held?: readonly EmployerJobs[];
}

/** A part of a shelf. */
type PartRead = Source & { part: Part };

const NO_WORDS: ReadonlySet<string> = new Set();

/** The board's jobs here, or what was read `before` where nothing has changed since. */
export async function boardHere(db: AppDb, before?: BoardHere): Promise<BoardHere> {
  // In one go, as a refresh lets go of a file only once what's here has no more need of it.
  const { of, at, shelves, coming, isOfOne, files, startups } = await db.transaction(
    'r',
    ...[db.shelves, db.startupJobs, db.board],
    async () => {
      const [here, startupJobs] = await Promise.all([shelvesHere(db), startupJobsChangedAt(db)]);
      const shelves = Object.entries(here?.shelves ?? {});
      const names = shelves.flatMap(([, shelf]) => filesOf(shelf, NO_WORDS));
      // One that's lost is fetched again without the shelves being any different for it.
      const there = new Set(await db.shelves.where('name').anyOf(names).primaryKeys());
      const lost = names.filter((name) => !there.has(name));
      const of = JSON.stringify([shelves, here?.coming, startupJobs, lost]);
      const isSame = of === before?.of;
      const rows = await db.shelves.bulkGet(isSame ? [] : names);
      return {
        ...{ of, shelves, coming: here && new Set(here.coming), isOfOne: here?.isOfOne },
        at: { files: here?.at ?? 0, startupJobs },
        files: new Map(rows.flatMap((row) => (row === undefined ? [] : [[row.name, row]]))),
        startups: isSame ? [] : await db.startupJobs.toArray(),
      };
    },
  );
  if (of === before?.of) return { ...before, at };

  const read = await Promise.all(
    shelves.map(async ([name, shelf]) => {
      try {
        return await sourcesOf(shelf, files);
      } catch (error) {
        logger.warn('Job board: a shelf couldn’t be read', name, error);
        return undefined;
      }
    }),
  );
  const held = employersOf(startups);
  const parts = read.flatMap((sources) => sources ?? []);
  const written: Source[] = [
    ...(isOfOne === true ? parts : onceEach(parts)),
    { ...withTitles(tableOf(held)), gone: [], held },
  ];
  const { table: opened, together } = joined(written);
  const table = readTable(opened);
  return {
    ...{
      of,
      at,
      table,
      lists: listsOver(table, (word) =>
        together(written.map((one) => sayingIn(one.table, one.words)(word))),
      ),
      shelves: shelvesAmong(Object.fromEntries(shelves)),
      inPart: new Set(
        shelves.flatMap(([name, { without }]) => (without === undefined ? [] : [name])),
      ),
      coming,
      written,
      together,
    },
    isWhole: coming?.size === 0 && !read.includes(undefined),
    from: together(written.map((each, which) => lengthOf(each).fill(which))),
    within: together(written.map((each) => lengthOf(each).map((_, at) => at))),
    twins: twinsIn(table),
  };
}

/** Startup Jobs' jobs as they're kept, by their employers. */
function employersOf(kept: readonly KeptStartupJob[]): EmployerJobs[] {
  const held = new Map<string, EmployerJobs & { jobs: EmployerJobs['jobs'][number][] }>();
  for (const { employer, job } of kept) {
    const its = held.get(employer.name) ?? {
      employer: { board: STARTUP_JOBS, ...employer },
      jobs: [],
    };
    its.jobs.push(job);
    held.set(employer.name, its);
  }
  return [...held.values()];
}

/** A column for something of each of a written table's jobs. */
const lengthOf = ({ table }: Written) => new Uint32Array(table.jobs.job.length);

/** A shelf's parts, from their files. */
async function sourcesOf(
  { parts, gone, without = 0 }: HereShelf,
  files: ReadonlyMap<string, KeptShelves>,
): Promise<PartRead[]> {
  const places = gone === undefined ? [] : GoneFile.parse(await fileIn(files.get(gone)));
  return Promise.all(
    parts.map(async (part, at) => ({
      ...{ part, gone: places[without + at] ?? [] },
      ...(await tableIn(files.get(tableFile(part.name)))),
    })),
  );
}

/**
 * A job moves to another shelf when its countries change, and a refresh brings a shelf at a time:
 * until it has brought both, or while one can't be had, the job is on the two. It's as the later says.
 */
function onceEach(parts: readonly PartRead[]): PartRead[] {
  const seen = new Set<string>();
  const again = new Map<PartRead, number[]>();
  for (const its of parts.toSorted((a, b) => b.part.day.localeCompare(a.part.day))) {
    const { employers, jobs } = its.table;
    const gone = new Set(its.gone);
    const twice = jobs.job.flatMap((job, at) => {
      const employer = employers[jobs.employer[at] ?? 0];
      if (employer === undefined || gone.has(at)) return [];
      const name = listedKey(sourceOf(employer, job));
      if (seen.has(name)) return [at];
      seen.add(name);
      return [];
    });
    again.set(its, twice);
  }
  return parts.map((its) => ({ ...its, gone: [...its.gone, ...(again.get(its) ?? [])] }));
}

/**
 * The same title at the same company is the same job where a country is the same too, or where either
 * says none. The one on its employer's own board has the way to apply, as a rule.
 */
function twinsIn({ employers, wheres, jobs, length }: BoardTable): Map<number, number[]> {
  const isTheirs = employers.map((employer) => employer?.board === STARTUP_JOBS);
  const keys = employers.map((employer) => companyKey(employer?.company ?? ''));
  const named = new Set(keys.filter((_, its) => isTheirs[its] === true));
  const byMatch = new Map<string, number[]>();
  const each = (theirs: boolean, tell: (at: number, match: string) => void) => {
    for (let at = 0; at < length; at += 1) {
      const its = jobs.employer[at] ?? 0;
      const company = employers[its]?.company;
      if (isTheirs[its] !== theirs || company === undefined) continue;
      if (named.has(keys[its] ?? '')) tell(at, matchOf({ company, title: jobs.title[at] ?? '' }));
    }
  };
  each(false, (at, match) => {
    byMatch.set(match, [...(byMatch.get(match) ?? []), at]);
  });
  const countriesOf = (at: number) => wheres[jobs.where[at] ?? 0]?.[0].split(' ') ?? [''];
  const twins = new Map<number, number[]>();
  each(true, (at, match) => {
    const codes = countriesOf(at);
    const same = (byMatch.get(match) ?? []).filter((one) => {
      const its = countriesOf(one);
      return its[0] === '' || codes[0] === '' || its.some((code) => codes.includes(code));
    });
    if (same.length > 0) twins.set(at, same);
  });
  return twins;
}

const nameOf = ({ employers, jobs }: BoardTable, at: number): string | undefined => {
  const employer = employers[jobs.employer[at] ?? 0];
  return employer && listedKey(sourceOf(employer, jobs.job[at] ?? ''));
};

/**
 * Where each of the jobs is, by its place in the table: in the places chosen (`THERE`), in others
 * (`AWAY`), or 0, which every one is with none chosen. One of Startup Jobs' is that where its twin is
 * listed as it would be, unless it's one of those `kept`, by their listings' names: it would leave
 * the list with all they've made for it.
 */
export function jobsThere(
  { table, twins }: Pick<BoardHere, 'table' | 'twins'>,
  chosen: readonly string[],
  kept: ReadonlySet<string>,
): Uint8Array {
  const theirs = new Set(placesFor(chosen));
  const out = new Set(leftOutOf(chosen));
  const isThere = table.wheres.map(([countries, regions]) => {
    if (chosen.length === 0) return 0;
    const where = { countries: spaced(countries), regions: spaced(regions) as Region[] };
    const isTheirs = theirs.has(EVERYWHERE)
      ? !isLeftOut(where, out)
      : placesOf(where).some((place) => theirs.has(place));
    return isTheirs ? THERE : AWAY;
  });
  const there = Uint8Array.from(table.jobs.where, (where) => isThere[where] ?? 0);
  for (const [at, same] of twins) {
    const isListedToo = same.some((one) => there[one] === THERE || there[one] === there[at]);
    if (isListedToo && !kept.has(nameOf(table, at) ?? '')) there[at] = 0;
  }
  return there;
}

const spaced = (list: string): string[] => (list === '' ? [] : list.split(' '));

/** The fits of the board's jobs against a profile, by their places in its table. */
export interface FitsHere {
  /** As `tableFits` gives them, with none where it isn't known. */
  fits: Uint8Array;
  /** 1 for each that's known: one whose shelf's words haven't all come isn't yet. */
  known: Uint8Array;
  /** One of them, with what fits and what doesn't, where it's known. */
  fitAt: (at: number) => JobFit | undefined;
}

/**
 * The fits of the jobs against a profile: nothing for one that has nothing to measure. The words they
 * come from are kept with them, as a refresh lets go of the ones here while these are still shown.
 */
export async function fitsHere(
  db: AppDb,
  {
    table,
    written,
    together,
    from,
    within,
  }: Pick<BoardHere, 'table' | 'written' | 'together' | 'from' | 'within'>,
  against: FitAgainst,
): Promise<FitsHere | undefined> {
  const scoring = scorer(against);
  const fitting = tableFitter(against);
  if (scoring === undefined || fitting === undefined) return undefined;
  const { words } = scoring;
  const packs = await packsHere(
    db,
    written.flatMap(({ part }) => part ?? []),
    words,
  );
  const read = written.map((source) => {
    const { part, held } = source;
    const earned =
      held === undefined
        ? lengthOf(source)
        : Uint32Array.from(jobsOf(held), (job) => earnedInAll(sharesIn(job, words)));
    const its = part === undefined ? [] : packs.get(part.name);
    const isKnown = its?.every((pack) => addEarned(pack, words, earned)) ?? false;
    return {
      fits: isKnown ? tableFits(source, scoring, earned) : lengthOf(source),
      known: lengthOf(source).fill(Number(isKnown)),
    };
  });
  const known = Uint8Array.from(together(read.map((one) => one.known)));
  const fits = Uint8Array.from(together(read.map((one) => one.fits)));
  /** What each of their words that a job asks for earns of it, where that's known. */
  const sharesAt = (at: number) => {
    const { part, held = [] } = written[from[at] ?? 0] ?? {};
    const place = within[at] ?? 0;
    if (part === undefined) return sharesIn(jobsOf(held)[place] ?? {}, words);
    const its = packs.get(part.name);
    return its && sharesOfOne(its, words, place);
  };
  return {
    fits,
    known,
    fitAt(at) {
      const asks = table.asksAt(at);
      const shares = asks && sharesAt(at);
      return shares && fitting.fit(asks, shares);
    },
  };
}

const jobsOf = (held: readonly EmployerJobs[]) => held.flatMap(({ jobs }) => jobs);

/** What each of some words that a job asks for earns of it. */
const sharesIn = ({ asks }: Pick<BoardJob, 'asks'>, words: ReadonlySet<string>) =>
  new Map([...sharesOf(asks)].filter(([word]) => words.has(word)));

/**
 * How many of the jobs there now weren't on the board before, nor are among the ones `kept`, by
 * their listings' names.
 */
export function newSince(
  before: Pick<BoardHere, 'table' | 'written'>,
  now: Pick<BoardHere, 'table' | 'written' | 'from'>,
  there: Uint8Array,
  kept: ReadonlySet<string>,
): number {
  // A part that was here has none that's new, unless one that was gone from it has come back.
  const wasGone = new Map(before.written.map(({ part, gone }) => [part?.name, gone]));
  const isRead = now.written.map(({ part, gone }) => {
    const still = new Set(gone);
    return part !== undefined && wasGone.get(part.name)?.every((place) => still.has(place));
  });
  const names = new Set<string>();
  for (const [at, is] of there.entries()) {
    if (is !== 1 || isRead[now.from[at] ?? 0] === true) continue;
    const name = nameOf(now.table, at);
    if (name !== undefined && !kept.has(name)) names.add(name);
  }
  return names.size - placesIn(before.table, names).size;
}
