import { STRONG_FIT } from '../jobs/fit/fit';
import { companyAsked } from '../jobs/company-asked';
import { foundOnBoard, type Job, listingIn } from '../jobs/job';
import {
  type AskedSearch,
  type AskFor,
  currenciesAmong,
  finder,
  isSet,
  type JobSearch,
  type LanguagesOf,
  type Moving,
  movingAmong,
  namedAfterAt,
  saysWhere,
  sourcesAmong,
} from '../jobs/search';
import { ALL_COUNTRIES } from '../jobs/place-asked';
import { once } from '../lib/once';
import { type PageOf as Paged, pageOf } from '../lib/pages';
import { isOnBoard, listedFrom, type ListedJob } from './listed';
import { STARTUP_JOBS } from './startup-jobs';
import { type BoardTable, HOUR } from './table';
import { AWAY, placesOf, THERE } from './table-kept';
import { type OneJob, oneJobIn, oneJobWith, titleNumbers, type TitlesOf } from './table-same';
import { searchTable, type TableSearch } from './table-search';
import type { Saying } from './table-words';

/*
 * The Jobs page's list (DESIGN 7, "Every job there is"): the board's jobs in their table with the
 * ones kept in the browser beside them, and what the page asks of it. That's a page of the jobs a
 * search finds, in an order, and how many there are of what: it never has them all, only the few it
 * draws. A job's place here is the kept one's among those, the newest first, or its place in the
 * table after them.
 */

/** When they last looked, for what's new since: 0 for what they haven't before. */
export interface LastLook {
  /** At the jobs their feed kept. */
  feed: number;
  /** When the board's files they saw were written, and what they saw of Startup Jobs' read. */
  files: number;
  startupJobs: number;
}

/** What a kept job's own posting says, where there's one to read. */
export interface KeptRead {
  score?: number;
  /** The first language it asks for that isn't theirs. */
  asksFor?: string;
  /** The languages it asks for but English. */
  languages?: readonly string[];
}

/** The fits of the jobs there are. */
export interface ListFits {
  /** The kept ones', by their ids, as they're known when a row is drawn. */
  kept: Pick<ReadonlyMap<string, KeptRead>, 'get'>;
  /**
   * The ids of the kept ones whose fits the list goes by: best fit first it's without the others, and
   * it has no tally while there are any. None while it has no order by them yet.
   */
  known?: ReadonlySet<string> | undefined;
  /** The table's, by place, as `tableFits` gives them. */
  table: Uint8Array;
  /** The first of a posting's languages that isn't theirs. */
  lacks: (languages: readonly string[]) => string | undefined;
}

/** What a list has beside its table. */
export interface ListOf {
  /** The kept jobs that are listed, and the table's places of those that are one of them. */
  kept: readonly ListedJob[];
  same: ReadonlySet<number>;
  /** The kept ones that only a search that says where finds. */
  away?: readonly ListedJob[];
  /** Whether each of the table's is where they look (`THERE`): none where every one is. */
  there?: Uint8Array | undefined;
  /** The kept ones that aren't, which are still found by their address. */
  unlisted?: Iterable<Job>;
  look: LastLook;
  /** None without a profile to measure against. */
  fits?: ListFits | undefined;
}

/** What a row's job is beside it: the company's others found with the same title. */
export interface Others {
  count: number;
  /** In how many places they are that the row's own isn't in. */
  places: number;
  /** In how many places all of them are, the row's own among them. */
  inAll: number;
}

/** A job as a row has it: its languages where only its own posting says them. */
export interface RowOf extends KeptRead {
  job: ListedJob;
  isNew: boolean;
  /** Those it's the row of too, where there are any. */
  others?: Others;
}

/** The orders the list takes: newest first, or best fit first. */
export type JobsOrder = 'newest' | 'fit';

export interface PageAsked {
  search: JobSearch;
  /** The moment "Posted" counts back from. */
  now: number;
  order: JobsOrder;
  /** Which page of those found, the last where there are fewer, and how many jobs one has. */
  page: number;
  size: number;
  /** The ids of those they've applied to, which are never the best of them. */
  sent: ReadonlySet<string>;
}

/** A company whose name a search's words are, by itself or after "at". */
export interface CompanyNamed {
  name: string;
  /** How many jobs it has, in every country and whatever else the search asks. */
  count: number;
  /** Whether the search finds jobs at others too, by the same words. */
  isMixed: boolean;
  /**
   * Where it finds any of the company's own: where they look, or only elsewhere. None where the rest
   * of the search rules out each of them.
   */
  foundAt?: 'here' | 'elsewhere';
}

export interface PageOf {
  /** Where the page is among the rows of those found. */
  at: Paged;
  /** None best fit first without the fits. */
  rows?: RowOf[];
  /** How many the search finds in all. */
  found: number;
  /** How many rows they make, as a job in many places has one. */
  rowCount: number;
  /** How many more it would find in other places than they look in: 0 for one that says where. */
  elsewhere: number;
  /** The company the search names, where it has jobs. */
  company?: CompanyNamed;
  /**
   * How many jobs its words find by themselves, in any country, where that's few or none and they
   * name no company with some.
   */
  alone?: number;
  /** The best of them best fit first, where it fits well: the id of the first they haven't sent. */
  best?: string;
}

/** How few jobs words find for it to be worth saying more of what they may name. */
const FEW = 25;

/** What there is among all the jobs, for the head and what the filters offer. */
export interface AllOf {
  count: number;
  /** How many there are with those in other places than they look in. */
  everywhere: number;
  /** How many have a fit, and how many of those are strong, once they're worked out. */
  tally?: { scored: number; strong: number };
  /** Whether any isn't the board's alone, and on how many boards they are. */
  hasKept: boolean;
  boards: number;
  sources: { value: string; count: number }[];
  currencies: string[];
  moving?: Record<Moving, number>;
  /** How many ask for each list of languages but English, and for none. */
  languages: AskFor[];
}

/** What someone can be about to search by: a field that's gone to, or a filter that's opened. */
export type SearchedBy = Exclude<keyof JobSearch, 'title' | 'from' | 'showsPay'>;

/** The words of a place, and what they say of working from home, are read together. */
const BY_PLACE: JobSearch = { work: 'remote' };

/**
 * A search by each, whatever for: the first that asks something of all the jobs reads that of them,
 * for all the others. The word starts no other, so nothing's done but to read them.
 */
const FIRST_SEARCHES: Readonly<Record<SearchedBy, JobSearch>> = {
  role: { role: 'qzxjq' },
  where: BY_PLACE,
  work: BY_PLACE,
  levels: { levels: ['junior'] },
  moving: { moving: 'not-ruled-out' },
  languages: { languages: ['English'] },
  pay: { showsPay: true },
  posted: { posted: 'week' },
  foundOn: { foundOn: 'Lever' },
};

export interface JobList {
  all: () => AllOf;
  /** Reads what a search by something asks of all the table's jobs, before there's one. */
  ready: (by: SearchedBy) => void;
  page: (asked: PageAsked) => PageOf;
  /** A job by its address: its id, or one of the listings it's kept as. */
  jobAt: (address: string) => RowOf | undefined;
  /**
   * The newest few of the other jobs at a job's company, each once however many places it's in, and
   * how many there are in all of those. The same job in its other places isn't one.
   */
  atCompanyOf: (job: Pick<Job, 'id' | 'company'>, few: number) => { jobs: Job[]; count: number };
  /** What else a job is where they look, by its id: none where it's in one place alone. */
  othersOf: (id: string) => Others | undefined;
}

/**
 * Places by a whole number each has, the highest first: in the order given within one, as those from
 * `most` up are, and those from 0 down. They're counted and not compared, as sorting a million takes
 * many times longer.
 */
function byHighest(
  places: Uint32Array,
  numberOf: (at: number) => number,
  most: number,
): Uint32Array {
  const numbers = places.map((at) => Math.min(most, Math.max(0, numberOf(at))));
  // Where the ones with each number go, which is after all of those with a higher one.
  const next = new Uint32Array(most + 1);
  for (const one of numbers) if (one > 0) next[one - 1] = (next[one - 1] ?? 0) + 1;
  for (let one = most - 1; one >= 0; one -= 1) next[one] = (next[one] ?? 0) + (next[one + 1] ?? 0);
  const sorted = new Uint32Array(places.length);
  for (const [which, one] of numbers.entries()) {
    const to = next[one] ?? 0;
    sorted[to] = places[which] ?? 0;
    next[one] = to + 1;
  }
  return sorted;
}

/** An hour no job is posted after, counted from 1970, unless its board has the date wrong. */
const LAST_HOUR = 2 ** 20;

/** The places set to 1, by the hour of each, the latest first: in their own order within one. */
function newestOrder(listed: Uint8Array, hourOf: (at: number) => number): Uint32Array {
  const places = new Uint32Array(listed.length);
  let count = 0;
  for (const [at, is] of listed.entries()) if (is === 1) places[count++] = at;
  return byHighest(places.subarray(0, count), hourOf, LAST_HOUR);
}

/** Those places by the fit of each, the highest first: in the order given within one. */
const fitOrder = (places: Uint32Array, fits: Uint8Array): Uint32Array =>
  byHighest(places, (at) => fits[at] ?? 0, 255);

/** What whoever has a table can know of its jobs' texts, which are read for it otherwise. */
export interface TextsRead {
  /** What its words say of its jobs. */
  saying?: Saying;
  /** What its titles say of its jobs' levels, and the titles' numbers (`titleNumbers`). */
  levels?: () => ArrayLike<number>;
  titleNumbers?: () => ArrayLike<number>;
}

/** What's read of a table once, for all of the lists over it. */
interface TableRead extends TableSearch {
  /** Which of its jobs are one job in many places, and what tells that. */
  oneJob: () => TitlesOf & { theirs: OneJob };
  ready: JobList['ready'];
}

/** Makes lists over a table, as often as what's kept or seen changes: it's read for them once. */
export function listsOver(table: BoardTable, read: TextsRead = {}): (of: ListOf) => JobList {
  const { jobs } = table;
  const search = searchTable(table, read.saying, read.levels);
  const readied = new Set<JobSearch>();
  const its: TableRead = {
    ...search,
    ready: (by) => {
      const first = FIRST_SEARCHES[by];
      if (readied.has(first)) return;
      readied.add(first);
      search.find(first, 0);
    },
    oneJob: once(() => {
      const titles = read.titleNumbers?.() ?? titleNumbers(jobs.title);
      const of = { employer: jobs.employer, companies: search.companies(), titles };
      return { ...of, theirs: oneJobIn(of) };
    }),
  };
  return (of) => jobList(table, its, of);
}

function jobList(
  table: BoardTable,
  { find, kindsAmong, companies, oneJob, ready }: TableRead,
  { kept, same, away = [], there, unlisted = [], look, fits }: ListOf,
): JobList {
  const mine = [...kept, ...away].toSorted((one, other) => other.createdAt - one.createdAt);
  const first = mine.length;
  const size = first + table.length;
  const { jobs, employers, times } = table;
  const read = (column: Uint32Array, at: number) => column[at - first] ?? 0;
  const employerOf = (at: number) => employers[read(jobs.employer, at)];
  /** Whether a kept job's fit is still to come. */
  const isToCome = (job: Pick<Job, 'id'> | undefined) =>
    job !== undefined && fits?.known?.has(job.id) !== true;
  // By those the list goes by, so a search by language finds the same each time it's asked.
  const languagesOf: LanguagesOf = (job) =>
    job.said?.languages ?? (isToCome(job) ? undefined : fits?.kept.get(job.id)?.languages);

  /** Where each job is, by its place. */
  const whereIs = new Uint8Array(size).fill(THERE);
  if (there !== undefined) whereIs.set(there, first);
  for (const at of same) whereIs[first + at] = 0;
  const outside = new Set(away);
  for (const [at, job] of mine.entries()) if (outside.has(job)) whereIs[at] = AWAY;

  const named = once(
    () => new Set([...companies(), ...mine.map(({ company }) => companyAsked(company))]),
  );
  /** A search as it's looked for: at a company, where its words name one there is. */
  const lookedFor = (search: JobSearch): AskedSearch => ({
    ...search,
    ...namedAfterAt(search.role).find(({ company }) => named().has(company)),
  });
  /**
   * The company a search's words name, after "at" or by themselves, where there is one. Most words
   * name none, so asking costs next to nothing.
   */
  const nameIn = (search: AskedSearch): string | undefined => {
    const { company = companyAsked(search.role ?? '') } = search;
    return company !== '' && named().has(company) ? company : undefined;
  };
  /**
   * The ways a search is looked for: by its words, and where they're all a company's name by that
   * too, as it may be typed another way than it's listed, "Kelpline Ltd".
   */
  const waysOf = (typed: AskedSearch): AskedSearch[] => {
    const search = lookedFor(typed);
    const company = search.company === undefined ? nameIn(search) : undefined;
    return [search, ...(company === undefined ? [] : [{ ...search, role: '', company }])];
  };

  /** Whether each place's job is at a company, by the name it's asked for by. */
  const isAtCompany = (name: string): ((at: number) => boolean) => {
    const isIts = companies().map((its) => its === name);
    return (at) => {
      const job = mine[at];
      return job === undefined
        ? isIts[read(jobs.employer, at)] === true
        : companyAsked(job.company) === name;
    };
  };

  /** Where each job a search finds is, 0 for the others, and how many it does in other places. */
  const lookFor = (typed: AskedSearch, now: number): { found: Uint8Array; elsewhere: number } => {
    const found = new Uint8Array(size);
    for (const way of waysOf(typed)) {
      const isFound = finder(way, now, languagesOf);
      for (const [at, job] of mine.entries()) if (isFound(job)) found[at] = 1;
      const those = find(way, now);
      for (let at = 0; at < those.length; at += 1) if (those[at] === 1) found[first + at] = 1;
    }
    const isWide = saysWhere(typed);
    let elsewhere = 0;
    for (let at = 0; at < size; at += 1) {
      const is = whereIs[at] ?? 0;
      if (found[at] === 0 || is === THERE || (is === AWAY && isWide)) continue;
      found[at] = is;
      elsewhere += Number(is === AWAY);
    }
    return { found, elsewhere };
  };
  const { found: listed, elsewhere: others } = lookFor({}, 0);
  /** The company a search's words name, where it has jobs, for what it finds. */
  const companyIn = (search: JobSearch, found: Uint8Array): CompanyNamed | undefined => {
    const company = nameIn(lookedFor(search));
    if (company === undefined) return undefined;
    const isIts = isAtCompany(company);
    let count = 0;
    let isMixed = false;
    let isHere = false;
    let isElsewhere = false;
    for (let at = 0; at < size; at += 1) {
      const is = found[at];
      if (isIts(at)) {
        count += Number(whereIs[at] !== 0);
        isHere ||= is === THERE;
        isElsewhere ||= is === AWAY;
      } else isMixed ||= is !== 0;
    }
    if (count === 0) return undefined;
    const foundAt = isHere ? 'here' : isElsewhere ? 'elsewhere' : undefined;
    const its =
      employers[companies().indexOf(company)] ??
      mine.find((job) => companyAsked(job.company) === company);
    return { name: its?.company.trim() ?? '', count, isMixed, ...(foundAt && { foundAt }) };
  };
  /** How many jobs a search's words find by themselves, where there are words and that's few. */
  const foundAlone = (
    { role = '', ...others }: JobSearch,
    withOthers: number,
    now: number,
  ): number | undefined => {
    if (companyAsked(role) === '') return undefined;
    if (!isSet(others)) return withOthers;
    const { found, elsewhere } = lookFor({ role }, now);
    const count = countIn(found) + elsewhere;
    return count <= FEW ? count : undefined;
  };
  /** Whether one on a board came to it since they last looked, which on a first look none did. */
  const cameTo = (board: string | undefined, foundAt = 0) => {
    const seenAt = board === STARTUP_JOBS ? look.startupJobs : look.files;
    return seenAt > 0 && foundAt > seenAt;
  };
  /** 1 for each of them that came since they last looked, which is only ever at their own places. */
  const isNew = Uint8Array.from({ length: size }, (_, at) => {
    if (whereIs[at] === AWAY) return 0;
    const job = mine[at];
    if (job === undefined)
      return Number(cameTo(employerOf(at)?.board, times[read(jobs.found, at) - 1]));
    if (isOnBoard(job)) return Number(cameTo(job.source, job.foundAt));
    return Number(job.createdAt > look.feed && !foundOnBoard(job));
  });
  const countOf = (found: Uint8Array, isOne: (at: number) => boolean) =>
    found.reduce((count, is, at) => count + Number(is === 1 && isOne(at)), 0);
  const countIn = (found: Uint8Array) => countOf(found, () => true);
  const count = countIn(listed);
  // Where every one is new, as on a first look, "New" tells no job from another, so none says it.
  const tellsApart = countOf(listed, (at) => isNew[at] === 0) > 0;
  /** The fit of each, and one more, 0 for none: once the list has an order by them. */
  const fitted = fits?.known && new Uint8Array(size);
  if (fits && fitted) {
    fitted.set(fits.table, first);
    for (const [at, { id }] of mine.entries()) fitted[at] = (fits.kept.get(id)?.score ?? -1) + 1;
  }
  /** The orders some of them are listed in. */
  const ordersOf = (some: () => Uint8Array) => {
    const newest = once(() =>
      newestOrder(some(), (at) => {
        const job = mine[at];
        return job === undefined ? read(jobs.posted, at) : Math.floor(job.createdAt / HOUR);
      }),
    );
    return { newest, bestFirst: once(() => fitted && fitOrder(newest(), fitted)) };
  };
  const theirs = ordersOf(() => listed);
  // With none elsewhere, theirs is every one.
  const everyOne =
    others === 0 ? theirs : ordersOf(() => lookFor({ where: ALL_COUNTRIES }, 0).found);

  const theSame = once(() => oneJobWith(mine, oneJob()));
  /** The first few of some places whose jobs aren't one job in many. */
  const eachOnce = (places: Uint32Array, few: number): number[] => {
    const { of, count } = theSame();
    const seen = new Uint8Array(count);
    const first: number[] = [];
    for (const at of places) {
      if (first.length === few) break;
      const one = of[at] ?? 0;
      if (seen[one] === 0) first.push(at);
      seen[one] = 1;
    }
    return first;
  };
  /** How many the jobs found are with each that's in many places once. */
  const countOnce = (found: Uint8Array): number => {
    const { of, count } = theSame();
    const seen = new Uint8Array(count);
    let different = 0;
    for (let at = 0; at < size; at += 1) {
      const one = of[at] ?? 0;
      if (found[at] !== 1 || seen[one] === 1) continue;
      seen[one] = 1;
      different += 1;
    }
    return different;
  };
  /** Each place a job is in, by its words. */
  const placesAt = (at: number) =>
    mine[at]?.place.split('; ').filter(Boolean) ?? table.placeAt(at - first).places;
  /** What each of these is beside itself, among the jobs found: its row's `others`, by its place. */
  const othersOf = (rows: readonly number[], found: Uint8Array): Map<number, Others> => {
    const { of, count } = theSame();
    const isOfRow = new Uint8Array(count);
    const theirs = new Map<number, number[]>();
    for (const at of rows) {
      isOfRow[of[at] ?? 0] = 1;
      theirs.set(of[at] ?? 0, []);
    }
    for (let at = 0; at < size; at += 1) {
      const one = of[at] ?? 0;
      if (found[at] === 1 && isOfRow[one] === 1) theirs.get(one)?.push(at);
    }
    return new Map(
      rows.map((at) => {
        const its = theirs.get(of[at] ?? 0) ?? [];
        const own = new Set(placesAt(at));
        // Its own aren't among them where it isn't found itself, as with one opened from elsewhere.
        const inAll = new Set([...own, ...its.flatMap(placesAt)]).size;
        const count = its.length - Number(found[at] === 1);
        return [at, { count, places: inAll - own.size, inAll }];
      }),
    );
  };

  const jobIn = (at: number): ListedJob | undefined => {
    const filed = at < first ? undefined : table.jobAt(at - first);
    return mine[at] ?? (filed && listedFrom(filed));
  };
  /** A job's fit, as it's known now. */
  const readOf = (at: number, { id, said }: ListedJob): KeptRead | undefined => {
    if (fits === undefined || at < first) return fits?.kept.get(id);
    const score = (fits.table[at - first] ?? 0) - 1;
    const asksFor = fits.lacks(said?.languages ?? []);
    return score < 0 ? undefined : { score, ...(asksFor !== undefined && { asksFor }) };
  };
  const rowOf = (at: number): RowOf[] => {
    const job = jobIn(at);
    if (job === undefined) return [];
    const languages = job.said?.languages === undefined ? languagesOf(job) : undefined;
    const row = {
      ...{ job, isNew: tellsApart && isNew[at] === 1 },
      ...(languages !== undefined && { languages }),
    };
    const { score, asksFor } = readOf(at, job) ?? {};
    if (score === undefined) return [row];
    return [{ ...row, score, ...(asksFor !== undefined && { asksFor }) }];
  };
  /** Whether a kept job is the one at an address. */
  const isAt =
    (address: string, listing = listingIn(address)) =>
    (job: Job) =>
      job.id === address || (listing !== undefined && job.listed.includes(listing));
  /** Where the job at an address is. */
  const placeOf = (address: string): number | undefined => {
    const listing = listingIn(address);
    const at = mine.findIndex(isAt(address, listing));
    if (at !== -1 || listing === undefined) return at === -1 ? undefined : at;
    const there = placesOf(table, [listing]).get(listing);
    return there === undefined ? undefined : first + there;
  };

  /** The kept jobs with one for each kind there is of the table's, and how many each stands for. */
  const ofEachKind = <Of>(there: readonly { job: Of; count: number }[], mine: readonly Of[]) => {
    const kinds = [...mine.map((job) => ({ job, count: 1 })), ...there];
    const standsFor = (at: number) => kinds[at]?.count ?? 0;
    return { jobs: kinds.map(({ job }) => job), standsFor };
  };
  const all = once((): AllOf => {
    const theirs = listed.subarray(first);
    const found = ofEachKind(kindsAmong('foundOn', theirs), kept);
    const paid = ofEachKind(kindsAmong('pay', theirs), kept);
    const moves = ofEachKind(kindsAmong('moving', theirs), kept);
    const moving = movingAmong(moves.jobs, moves.standsFor);
    // By what the board says for those in the table: one they keep can stand for its kind there, and
    // what its own posting asks for is no other job's.
    const asking = [
      ...kept.map((job) => ({ asked: languagesOf(job), count: 1 })),
      ...kindsAmong('languages', theirs).map(({ job, count: its }) => ({
        asked: job.said?.languages,
        count: its,
      })),
    ];
    const byLanguages = Map.groupBy(asking, ({ asked }) => asked?.join());
    return {
      ...{ count, everywhere: count + others },
      ...(fitted &&
        !kept.some(isToCome) && {
          tally: {
            scored: countOf(listed, (at) => fitted[at] !== 0),
            strong: countOf(listed, (at) => (fitted[at] ?? 0) > STRONG_FIT),
          },
        }),
      hasKept: kept.some((job) => !isOnBoard(job)),
      boards: new Set(found.jobs.flatMap((job) => [job, ...job.alsoOn].map(({ source }) => source)))
        .size,
      sources: sourcesAmong(found.jobs, found.standsFor),
      currencies: currenciesAmong(paid.jobs, paid.standsFor),
      ...(moving && { moving }),
      languages: [...byLanguages.values()].map((some) => {
        const asked = some[0]?.asked;
        return {
          ...(asked && { asked }),
          count: some.reduce((sum, { count: its }) => sum + its, 0),
        };
      }),
    };
  });

  return {
    all,
    ready,
    page({ search, now, order, page, size: each, sent }) {
      const { found: isFound, elsewhere } = lookFor(search, now);
      const { newest, bestFirst } = saysWhere(search) ? everyOne : theirs;
      const isAmong = (at: number) => isFound[at] === 1;
      const its = countIn(isFound);
      // Where they're all one job there's no other to make room for, so each place has its row.
      const different = countOnce(isFound);
      const rowCount = different === 1 ? its : different;
      const on = pageOf(page, rowCount, each);
      const company = companyIn(search, isFound);
      // Most find more than a few by themselves, and need no second look.
      const mayBeFew = company === undefined && its + elsewhere <= FEW;
      const alone = mayBeFew ? foundAlone(search, its + elsewhere, now) : undefined;
      const found = {
        ...{ at: on, found: its, rowCount, elsewhere },
        ...(company && { company }),
        ...(alone !== undefined && { alone }),
      };
      const inOrder =
        order === 'fit'
          ? bestFirst()?.filter((at) => isAmong(at) && !isToCome(mine[at]))
          : newest().filter(isAmong);
      if (inOrder === undefined) return found;
      const firstOf = (few: number) =>
        different === 1 ? [...inOrder.subarray(0, few)] : eachOnce(inOrder, few);
      const onPage = firstOf(on.to).slice(on.from);
      const others = different === 1 ? undefined : othersOf(onPage, isFound);
      const rows = onPage.flatMap((at) => {
        const its = others?.get(at);
        return rowOf(at).map((row) => (its?.count ? { ...row, others: its } : row));
      });
      if (order === 'newest') return { rows, ...found };
      // There's one they haven't sent within one more row than they've sent.
      for (const at of firstOf(sent.size + 1)) {
        if ((fitted?.[at] ?? 0) <= STRONG_FIT) break;
        const best = jobIn(at)?.id;
        if (best !== undefined && !sent.has(best)) return { rows, ...found, best };
      }
      return { rows, ...found };
    },
    jobAt(address) {
      const at = placeOf(address);
      const isListed = at !== undefined && at < first;
      // One they keep that isn't listed can be the table's too, which hasn't what they've made of it.
      const job = isListed ? undefined : [...unlisted].find(isAt(address));
      if (job !== undefined) return { job, isNew: false };
      return at === undefined ? undefined : rowOf(at)[0];
    },
    atCompanyOf({ id, company }, few) {
      const name = companyAsked(company);
      const { of } = theSame();
      const itself = placeOf(id);
      const one = itself === undefined ? undefined : of[itself];
      const isIts = isAtCompany(name);
      const its = theirs.newest().filter((at) => name !== '' && of[at] !== one && isIts(at));
      return {
        jobs: eachOnce(its, few).flatMap((at) => jobIn(at) ?? []),
        count: its.length,
      };
    },
    othersOf(id) {
      const itself = placeOf(id);
      const others = itself === undefined ? undefined : othersOf([itself], listed).get(itself);
      return others?.count ? others : undefined;
    },
  };
}
