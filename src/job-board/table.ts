import { z } from 'zod';
import type { DegreeLevel } from '../engine/degrees';
import { PER } from '../jobs/facts';
import { titleWords } from '../jobs/fit/asks';
import { wordShares } from '../jobs/fit/shares';
import {
  DEGREES,
  FiledEmployer,
  HOUR,
  licencesIn,
  payOf,
  placeOf,
  VISAS,
  WORKPLACES,
  type FiledJob,
} from './file';
import type { BoardJob, EmployerJobs, Region } from './job';

/*
 * The job board's jobs as a table (DESIGN 7, "Every job there is"): a column for each thing said of a
 * job, so hundreds of thousands are small to fetch and quick to go through. What many jobs say the
 * same, such as a place, is in a list of its own, each once, and a job has its number there. What a
 * posting asks for is only counted here: which words, the index of words says.
 */

/** The layout below. One that changes gets the next number, and a table with another isn't read. */
export const TABLE = 2;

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
  /** What the words it asks for earn in all (`wordShares`) and one more: 0 where it wasn't read. */
  asked: Numbers,
});

export const TableFile = z
  .object({
    version: z.literal(TABLE),
    employers: z.array(FiledEmployer),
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
const askedIn = ({ asks }: BoardJob): number | undefined =>
  asks &&
  wordShares(asks)
    .values()
    .reduce((sum, share) => sum + share, 0);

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
  for (const [employer, { jobs: its }] of held.entries()) {
    for (const one of its) {
      const { asks, pay } = one;
      const [only = ''] = one.places;
      const asked = askedIn(one);
      jobs.employer.push(employer);
      jobs.job.push(one.job);
      jobs.title.push(one.title);
      jobs.place.push(places.placeOf(one.places.length > 1 ? [...one.places] : only));
      jobs.where.push(
        wheres.placeOf([one.countries.join(' '), one.regions.join(' '), Number(one.remote)]),
      );
      jobs.posted.push(Math.floor((one.postedAt ?? 0) / HOUR));
      jobs.found.push(one.foundAt === undefined ? 0 : times.placeOf(one.foundAt) + 1);
      jobs.workplace.push(placeOf(WORKPLACES, one.workplace));
      jobs.pay.push(
        pay === undefined
          ? 0
          : pays.placeOf([pay.currency, pay.min ?? 0, pay.max ?? 0, placeOf(PER, pay.per)]) + 1,
      );
      jobs.visa.push(placeOf(VISAS, one.visa));
      jobs.degree.push(placeOf(DEGREES, asks?.degree));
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
    jobs,
  };
}

/** What a job in a table asks, as its fit is worked out from it: but for which words. */
export interface AskedInTable {
  title: readonly string[];
  /** What the words it asks for earn in all. */
  total: number;
  years?: number;
  degree?: DegreeLevel;
  languages: readonly string[];
}

const NONE: readonly string[] = [];
const spaced = (list: string): string[] => (list === '' ? [] : list.split(' '));

/** A table to read jobs from by their places in it. */
export interface BoardTable extends Omit<TableFile, 'version' | 'jobs'> {
  length: number;
  jobs: Pick<TableFile['jobs'], 'job' | 'title'> &
    Record<Exclude<keyof TableFile['jobs'], 'job' | 'title'>, Uint32Array>;
  /** A job, or nothing for one of an employer on a board this copy doesn't know. */
  jobAt: (at: number) => FiledJob | undefined;
  /** What it asks, or nothing where its posting couldn't be read. */
  asksAt: (at: number) => AskedInTable | undefined;
}

export function openTable({ jobs: columns, ...lists }: TableFile): BoardTable {
  const { job, title, ...numbers } = columns;
  const packed = Object.fromEntries(
    Object.entries(numbers).map(([name, column]) => [name, Uint32Array.from(column)]),
  ) as Omit<BoardTable['jobs'], 'job' | 'title'>;
  const jobs = { job, title, ...packed };
  const { employers, places, wheres, times, pays, languages } = lists;
  const read = (column: Uint32Array, at: number) => column[at] ?? 0;

  const jobAt = (at: number): FiledJob | undefined => {
    const employer = employers[read(jobs.employer, at)];
    const name = job[at];
    if (employer === undefined || name === undefined) return undefined;
    const [codes, regions, remote] = wheres[read(jobs.where, at)] ?? ['', '', 0];
    const place = places[read(jobs.place, at)] ?? '';
    const countries = spaced(codes);
    const posted = read(jobs.posted, at);
    const found = times[read(jobs.found, at) - 1];
    const workplace = WORKPLACES[read(jobs.workplace, at) - 1];
    const paid = pays[read(jobs.pay, at) - 1];
    const pay = paid && payOf(paid);
    const visa = VISAS[read(jobs.visa, at) - 1];
    const years = read(jobs.years, at);
    const asked = languages[read(jobs.language, at) - 1];
    const licensed = licencesIn(employer.licensed, countries);
    return {
      ...{ employer, at, job: name, title: title[at] ?? '', countries, remote: remote === 1 },
      places: typeof place === 'string' ? (place === '' ? [] : [place]) : place,
      regions: spaced(regions) as Region[],
      ...(posted > 0 && { postedAt: posted * HOUR }),
      ...(found !== undefined && { foundAt: found }),
      ...(workplace !== undefined && { workplace }),
      ...(pay !== undefined && { pay }),
      ...(visa !== undefined && { visa }),
      ...(read(jobs.moves, at) === 1 && { relocation: true as const }),
      ...(years > 0 && { years: years - 1 }),
      ...(asked !== undefined && { languages: asked }),
      ...(licensed !== undefined && { licensed }),
    };
  };

  const asksAt = (at: number): AskedInTable | undefined => {
    const asked = read(jobs.asked, at);
    if (asked === 0) return undefined;
    const years = read(jobs.years, at);
    const degree = DEGREES[read(jobs.degree, at) - 1];
    return {
      title: titleWords(title[at] ?? ''),
      total: asked - 1,
      ...(years > 0 && { years: years - 1 }),
      ...(degree !== undefined && { degree }),
      languages: languages[read(jobs.language, at) - 1] ?? NONE,
    };
  };

  return { ...lists, length: job.length, jobs, jobAt, asksAt };
}
