import { z } from 'zod';
import type { DegreeLevel } from '../engine/degrees';
import { PER, type Pay } from '../jobs/facts';
import { titleWords } from '../jobs/fit/asks';
import type { Asked } from '../jobs/fit/score';
import { earnedInAll } from '../jobs/fit/shares';
import {
  BoardEmployer,
  REGISTERS,
  type AlsoThere,
  type BoardJob,
  type EmployerJobs,
  type Licences,
  type Region,
} from './job';
import { once } from '../lib/once';
import { sharesOf } from './job-asks';

/*
 * The job board's jobs as a table (DESIGN 7, "Every job there is"): a column for each thing said of a
 * job, so hundreds of thousands are small to fetch and quick to go through. What many jobs say the
 * same, such as a place, is in a list of its own, each once, and a job has its number there. What a
 * posting asks for is only counted here: which words, the index of words says.
 */

/** The layout below. One that changes gets the next number, and a table with another isn't read. */
export const TABLE = 2;

export const HOUR = 60 * 60 * 1000;

const WORKPLACES = ['remote', 'hybrid', 'onsite'] as const;
const VISAS = ['yes', 'no'] as const;
const DEGREES: readonly DegreeLevel[] = ['associate', 'bachelor', 'master', 'doctorate'];

/** A value's place in its list, from 1: 0 is for none. */
const placeIn = <T>(list: readonly T[], value: T | undefined): number =>
  value === undefined ? 0 : list.indexOf(value) + 1;

const BOARDS: ReadonlySet<string> = new Set(BoardEmployer.shape.board.options);
/** Whether this copy knows a board that a table names. */
const isKnown = (board: string): board is BoardEmployer['board'] => BOARDS.has(board);
/**
 * The employers in a table, each with its entry on each register by its country's code. The tables
 * are written by the newest collector, and read by copies of fillfree that may be older: an employer
 * on a board this one doesn't know is nothing here, in its place, as the jobs go by the places.
 */
export const FiledEmployers = z.array(
  z.union([
    BoardEmployer.extend({ licensed: z.record(z.string(), z.string()).optional() }),
    z.object({ board: z.string().refine((it) => !isKnown(it)) }).transform(() => undefined),
  ]),
);

/** A job in a table: whose it is, and its place there, by which `asksAt` says what it asks. */
export interface FiledJob extends Omit<BoardJob, 'asks'> {
  employer: BoardEmployer;
  /** The fewest years its posting asks for, where it says. */
  years?: number;
  /** The languages its posting asks for but English, where it asks for any. */
  languages?: readonly string[];
  /** Its employer's entry on the register of licensed sponsors in each of its countries. */
  licensed?: Licences;
  at: number;
}

/** A column of numbers, checked quicker than one by one. */
const Numbers = z.custom<number[]>(
  (it) => Array.isArray(it) && it.every((one) => typeof one === 'number'),
);
const Texts = z.custom<string[]>(
  (it) => Array.isArray(it) && it.every((one) => typeof one === 'string'),
);

/** What's said of the jobs, one of each a job, in one order. 0 is where its employer doesn't say. */
const Columns = z.object({
  /** Its employer's place in the table's. */
  employer: Numbers,
  /** The board's own name for it. */
  job: Texts,
  title: Texts,
  /** Its places in `places`, and in `wheres`, from 0. */
  place: Numbers,
  where: Numbers,
  /** The hour it was posted, counted from 1970. */
  posted: Numbers,
  /** When it was first read from its board, in `times`, from 1. */
  found: Numbers,
  /** Its place in `WORKPLACES`, `pays`, `VISAS`, `DEGREES` and `languages`, from 1. */
  workplace: Numbers,
  pay: Numbers,
  visa: Numbers,
  degree: Numbers,
  language: Numbers,
  /** 1 where it helps with moving. */
  moves: Numbers,
  /** The years it asks for and one more, as some ask for none. */
  years: Numbers,
  /** What the words it asks for earn in all (`sharesOf`) and one more: 0 where it wasn't read. */
  asked: Numbers,
});

export const TableFile = z
  .object({
    version: z.literal(TABLE),
    employers: FiledEmployers,
    /** A job's places in its employer's words: one, or a list. */
    places: z.array(z.union([z.string(), z.array(z.string())])),
    /** Its countries' codes and its regions, a space apart, and 1 where it can be done from home. */
    wheres: z.array(z.tuple([z.string(), z.string(), z.number()])),
    /** Exact times, as they're told apart from when the files were written. */
    times: Numbers,
    /** The currency, the least and the most, and its span's place in `PER`. */
    pays: z.array(z.tuple([z.string(), z.number(), z.number(), z.number()])),
    /** Those a posting asks for. */
    languages: z.array(z.array(z.string())),
    /**
     * The jobs that are on another board too, in their order: a job's place in the table, and then
     * the board, and the names its employer and it go by there. Few are, so they've no column.
     */
    also: z.array(z.tuple([z.number(), z.string(), z.string(), z.string()])).optional(),
    jobs: Columns,
  })
  .refine(({ jobs }) => Object.values(jobs).every(({ length }) => length === jobs.job.length));
export type TableFile = z.infer<typeof TableFile>;

/** A list that has each thing once, and says its place. */
function listOf<T>() {
  const places = new Map<string, number>();
  const list: T[] = [];
  return {
    list,
    placeOf(one: T): number {
      const said = JSON.stringify(one);
      const known = places.get(said);
      if (known !== undefined) return known;
      places.set(said, list.length);
      return list.push(one) - 1;
    },
  };
}

/** What the words a job asks for earn in all. */
const askedIn = ({ asks }: BoardJob): number | undefined => asks && earnedInAll(sharesOf(asks));

/** Puts employers' jobs in a table. The same jobs in the same order make the same one. */
export function tableOf(held: readonly EmployerJobs[]): TableFile {
  const [places, wheres, times, pays, languages] = [
    listOf<TableFile['places'][number]>(),
    listOf<TableFile['wheres'][number]>(),
    listOf<number>(),
    listOf<TableFile['pays'][number]>(),
    listOf<string[]>(),
  ];
  const jobs: TableFile['jobs'] = {
    ...{ employer: [], job: [], title: [], place: [], where: [], posted: [], found: [] },
    ...{ workplace: [], pay: [], visa: [], degree: [], language: [], moves: [], years: [] },
    asked: [],
  };
  const also: NonNullable<TableFile['also']> = [];
  for (const [employer, { jobs: its }] of held.entries()) {
    for (const one of its) {
      const { asks, pay } = one;
      const [only = ''] = one.places;
      const asked = askedIn(one);
      for (const { board, name, job } of one.also ?? []) {
        also.push([jobs.job.length, board, name, job]);
      }
      jobs.employer.push(employer);
      jobs.job.push(one.job);
      jobs.title.push(one.title);
      jobs.place.push(places.placeOf(one.places.length > 1 ? [...one.places] : only));
      jobs.where.push(
        wheres.placeOf([one.countries.join(' '), one.regions.join(' '), Number(one.remote)]),
      );
      jobs.posted.push(Math.floor((one.postedAt ?? 0) / HOUR));
      jobs.found.push(one.foundAt === undefined ? 0 : times.placeOf(one.foundAt) + 1);
      jobs.workplace.push(placeIn(WORKPLACES, one.workplace));
      jobs.pay.push(
        pay === undefined
          ? 0
          : pays.placeOf([pay.currency, pay.min ?? 0, pay.max ?? 0, placeIn(PER, pay.per)]) + 1,
      );
      jobs.visa.push(placeIn(VISAS, one.visa));
      jobs.degree.push(placeIn(DEGREES, asks?.degree));
      jobs.language.push(asks?.languages.length ? languages.placeOf([...asks.languages]) + 1 : 0);
      jobs.moves.push(Number(one.relocation ?? false));
      jobs.years.push(asks?.years === undefined ? 0 : asks.years + 1);
      jobs.asked.push(asked === undefined ? 0 : asked + 1);
    }
  }
  return {
    version: TABLE,
    employers: held.map(({ employer }) => employer),
    places: places.list,
    wheres: wheres.list,
    times: times.list,
    pays: pays.list,
    languages: languages.list,
    ...(also.length > 0 && { also }),
    jobs,
  };
}

const NONE: readonly string[] = [];

/** What a job asks beside its title and its words. */
type Needs = Pick<Asked, 'years' | 'degree' | 'languages'>;

/** What each of a table's jobs asks beside those, said once for all that ask the same. */
export function needsIn({
  jobs,
  languages,
}: Pick<TableOf<ArrayLike<number>>, 'jobs' | 'languages'>): {
  /** Which of `each` is a job's, by its place in the table. */
  of: Uint32Array;
  each: Needs[];
} {
  const places = new Map<number, number>();
  const each: Needs[] = [];
  const of = new Uint32Array(jobs.job.length);
  const degrees = DEGREES.length + 1;
  for (let at = 0; at < of.length; at += 1) {
    const [years, degree, language] = [
      jobs.years[at] ?? 0,
      jobs.degree[at] ?? 0,
      jobs.language[at] ?? 0,
    ];
    const said = (years * (languages.length + 1) + language) * degrees + degree;
    let place = places.get(said);
    if (place === undefined) {
      place = each.push(needsOf(languages, { years, degree, language })) - 1;
      places.set(said, place);
    }
    of[at] = place;
  }
  return { of, each };
}

/** What a job asks beside its title and words, from what its columns say of it. */
function needsOf(
  languages: TableFile['languages'],
  { years, degree, language }: Record<'years' | 'degree' | 'language', number>,
): Needs {
  const least = DEGREES[degree - 1];
  return {
    ...(years > 0 && { years: years - 1 }),
    ...(least !== undefined && { degree: least }),
    languages: languages[language - 1] ?? NONE,
  };
}

const spaced = (list: string): string[] => (list === '' ? [] : list.split(' '));

function payOf([currency, min, max, per]: TableFile['pays'][number]): Pay | undefined {
  const span = PER[per - 1];
  if (span === undefined) return undefined;
  return { currency, per: span, ...(min > 0 && { min }), ...(max > 0 && { max }) };
}

/** An employer's licences in some countries: none is said of a job where it has no use. */
function licencesIn(licences: Licences | undefined, countries: readonly string[]) {
  const there = REGISTERS.filter((one) => licences?.[one] !== undefined && countries.includes(one));
  if (there.length === 0) return undefined;
  return Object.fromEntries(there.map((one) => [one, licences?.[one]])) as Licences;
}

/** The columns whose every one is a number. */
export const NumberColumn = Columns.omit({ job: true, title: true }).keyof();
export type NumberColumn = z.infer<typeof NumberColumn>;

/** A table with its numbers in lists of a kind. */
export interface TableOf<Numbers> extends Omit<TableFile, 'version' | 'jobs'> {
  jobs: Pick<TableFile['jobs'], 'job' | 'title'> & Record<NumberColumn, Numbers>;
}
/** A table whose numbers are packed, to go through many jobs quickly. */
export type OpenedTable = TableOf<Uint32Array>;

/** Where a job is, as the board has it. */
export type PlaceOfJob = Pick<
  FiledJob,
  'places' | 'countries' | 'regions' | 'remote' | 'workplace'
>;

/** A table to read jobs from by their places in it. */
export interface BoardTable extends OpenedTable {
  length: number;
  /** A job, or nothing for one of an employer on a board this copy doesn't know. */
  jobAt: (at: number) => FiledJob | undefined;
  /** Where one is alone, and its pay, for a search over many: a whole job takes far more room. */
  placeAt: (at: number) => PlaceOfJob;
  payAt: (at: number) => Pay | undefined;
  /** What it asks, for its fit, or nothing where its posting couldn't be read. */
  asksAt: (at: number) => Asked | undefined;
  /** Whether its employer is on the register of one of its countries. */
  isLicensedAt: (at: number) => boolean;
  /** The jobs that are on other boards too, by their places: those of the boards this copy knows. */
  onOthers: () => ReadonlyMap<number, readonly AlsoThere[]>;
}

/** Opens a table as it was written. */
export function openTable({ version: _, jobs: columns, ...lists }: TableFile): BoardTable {
  const { job, title, ...numbers } = columns;
  const packed = Object.fromEntries(
    Object.entries(numbers).map(([name, column]) => [name, Uint32Array.from(column)]),
  ) as Record<NumberColumn, Uint32Array>;
  return readTable({ ...lists, jobs: { job, title, ...packed } });
}

/** Reads the jobs of an opened table. */
export function readTable(opened: OpenedTable): BoardTable {
  const { employers, places, wheres, times, pays, languages, jobs } = opened;
  const { job, title } = jobs;
  const read = (column: Uint32Array, at: number) => column[at] ?? 0;
  const onOthers = once(() => {
    const there = new Map<number, AlsoThere[]>();
    for (const [at, board, name, its] of opened.also ?? []) {
      if (isKnown(board)) there.set(at, [...(there.get(at) ?? []), { board, name, job: its }]);
    }
    return there;
  });

  // One for all of the jobs that are open to the same: most are in one of a few thousand.
  const wheresRead: Pick<PlaceOfJob, 'countries' | 'regions' | 'remote'>[] = [];
  const whereAt = (where: number) => {
    const [codes, regions, remote] = wheres[where] ?? ['', '', 0];
    return (wheresRead[where] ??= {
      ...{ countries: spaced(codes), regions: spaced(regions) as Region[], remote: remote === 1 },
    });
  };
  const placeAt = (at: number): PlaceOfJob => {
    const place = places[read(jobs.place, at)] ?? '';
    const workplace = WORKPLACES[read(jobs.workplace, at) - 1];
    return {
      places: typeof place === 'string' ? (place === '' ? [] : [place]) : place,
      ...whereAt(read(jobs.where, at)),
      ...(workplace !== undefined && { workplace }),
    };
  };
  const payAt = (at: number): Pay | undefined => {
    const paid = pays[read(jobs.pay, at) - 1];
    return paid && payOf(paid);
  };

  const jobAt = (at: number): FiledJob | undefined => {
    const employer = employers[read(jobs.employer, at)];
    const name = job[at];
    if (employer === undefined || name === undefined) return undefined;
    const place = placeAt(at);
    const posted = read(jobs.posted, at);
    const found = times[read(jobs.found, at) - 1];
    const pay = payAt(at);
    const visa = VISAS[read(jobs.visa, at) - 1];
    const years = read(jobs.years, at);
    const asked = languages[read(jobs.language, at) - 1];
    const licensed = licencesIn(employer.licensed, place.countries);
    const also = onOthers().get(at);
    return {
      ...{ employer, at, job: name, title: title[at] ?? '', ...place },
      ...(posted > 0 && { postedAt: posted * HOUR }),
      ...(found !== undefined && { foundAt: found }),
      ...(pay !== undefined && { pay }),
      ...(visa !== undefined && { visa }),
      ...(read(jobs.moves, at) === 1 && { relocation: true as const }),
      ...(years > 0 && { years: years - 1 }),
      ...(asked !== undefined && { languages: asked }),
      ...(licensed !== undefined && { licensed }),
      ...(also !== undefined && { also }),
    };
  };

  const asksAt = (at: number): Asked | undefined => {
    const asked = read(jobs.asked, at);
    if (asked === 0) return undefined;
    const [years, degree] = [read(jobs.years, at), read(jobs.degree, at)];
    const needs = needsOf(languages, { years, degree, language: read(jobs.language, at) });
    return { title: titleWords(title[at] ?? ''), total: asked - 1, ...needs };
  };

  // Asked of every job there is, so not of a job made from the table each time.
  const flagsOf = (isOn: (country: (typeof REGISTERS)[number]) => boolean) =>
    REGISTERS.reduce((flags, one, at) => flags + (isOn(one) ? 2 ** at : 0), 0);
  const registered = employers.map((employer) => {
    const its = employer?.licensed;
    return its === undefined ? 0 : flagsOf((one) => its[one] !== undefined);
  });
  const inTheirs = wheres.map(([codes]) => {
    const countries = spaced(codes);
    return flagsOf((one) => countries.includes(one));
  });
  const isLicensedAt = (at: number) => {
    const theirs = registered[read(jobs.employer, at)] ?? 0;
    return (theirs & (inTheirs[read(jobs.where, at)] ?? 0)) !== 0;
  };

  return { ...opened, length: job.length, jobAt, placeAt, payAt, asksAt, isLicensedAt, onOthers };
}
