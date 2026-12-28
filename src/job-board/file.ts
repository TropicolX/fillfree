import { z } from 'zod';
import type { DegreeLevel } from '../engine/degrees';
import { PER, type Pay } from '../jobs/facts';
import { keyOf, titleWords, wordsOf, type PostingAsks, type Term } from '../jobs/fit/asks';
import {
  BoardEmployer,
  REGISTERS,
  type BoardJob,
  type EmployerJobs,
  type Licences,
  type Region,
} from './job';

/*
 * The job board's jobs as a file: written by the collector, and read by the extension. A country
 * can have tens of thousands of jobs, each with up to 30 terms, so a job is a short list of values
 * in a set order, and its employer and its terms are numbers into lists of their own, each said
 * once. What follows from the rest is left out and worked out as it's read: a term's key, and the
 * title's words.
 */

/** The layout below. One that changes gets the next number, and a file with another isn't read. */
export const LAYOUT = 1;

export const HOUR = 60 * 60 * 1000;
/** A term's weight is in quarters. */
const QUARTERS = 4;

export const WORKPLACES = ['remote', 'hybrid', 'onsite'] as const;
export const VISAS = ['yes', 'no'] as const;
export const DEGREES: readonly DegreeLevel[] = ['associate', 'bachelor', 'master', 'doctorate'];

/** A value's place in its list, from 1: 0 is for none. */
export const placeOf = <T>(list: readonly T[], value: T | undefined): number =>
  value === undefined ? 0 : list.indexOf(value) + 1;

/** A job's values, each 0 where its employer doesn't say. */
const Row = z.tuple([
  /** Its employer's place in the file's. */
  z.number(),
  /** The board's own name for it. */
  z.string(),
  z.string(),
  /** Its places in its employer's words: one, or a list. */
  z.union([z.string(), z.array(z.string())]),
  /** Its countries' codes, and its regions, a space apart. */
  z.string(),
  z.string(),
  /** 1 where it can be done from home. */
  z.number(),
  /** The hour it was posted, counted from 1970. */
  z.number(),
  /** When it was first read from its board, exactly, as it's told apart from the index's time. */
  z.number(),
  /** Its place in `WORKPLACES`. */
  z.number(),
  /** The currency, the least and the most, and its span's place in `PER`. */
  z.union([z.literal(0), z.tuple([z.string(), z.number(), z.number(), z.number()])]),
  /** Its place in `VISAS`. */
  z.number(),
  /** 1 where it helps with moving. */
  z.number(),
  /** The years it asks for and one more, as some ask for none; its degree's place in `DEGREES`. */
  z.number(),
  z.number(),
  /** The languages it asks for. */
  z.array(z.string()),
  /**
   * Its terms, the heaviest first, two numbers each: the words' place in the file's, and the weight
   * in quarters, less than 0 where it isn't asked for. 0 where its posting couldn't be read.
   */
  z.union([z.literal(0), z.array(z.number())]),
]);
type Row = z.infer<typeof Row>;

const BOARDS: ReadonlySet<string> = new Set(BoardEmployer.shape.board.options);
/**
 * An employer in a file, with its entry on each register by its country's code. The files are
 * written by the newest collector, and read by copies of fillfree that may be older: an employer on
 * a board this one doesn't know is nothing here, in its place, as the rows go by the places.
 */
export const FiledEmployer = z.union([
  BoardEmployer.extend({ licensed: z.record(z.string(), z.string()).optional() }),
  z.object({ board: z.string().refine((it) => !BOARDS.has(it)) }).transform(() => undefined),
]);

export const BoardFile = z.object({
  version: z.literal(LAYOUT),
  employers: z.array(FiledEmployer),
  /** Every term's words, as postings write them. */
  words: z.array(z.string()),
  jobs: z.array(Row),
});
export type BoardFile = z.infer<typeof BoardFile>;

/** Puts employers' jobs in a file. The same jobs in the same order make the same file. */
export function packed(held: readonly EmployerJobs[]): BoardFile {
  const words = new Map<string, number>();
  const wordsAt = (shown: string) => {
    const at = words.get(shown) ?? words.size;
    words.set(shown, at);
    return at;
  };
  const rowOf = (employer: number, one: BoardJob): Row => {
    const { places, pay, asks } = one;
    const [only = ''] = places;
    return [
      employer,
      one.job,
      one.title,
      places.length > 1 ? [...places] : only,
      one.countries.join(' '),
      one.regions.join(' '),
      Number(one.remote),
      Math.floor((one.postedAt ?? 0) / HOUR),
      one.foundAt ?? 0,
      placeOf(WORKPLACES, one.workplace),
      pay === undefined ? 0 : [pay.currency, pay.min ?? 0, pay.max ?? 0, placeOf(PER, pay.per)],
      placeOf(VISAS, one.visa),
      Number(one.relocation ?? false),
      asks?.years === undefined ? 0 : asks.years + 1,
      placeOf(DEGREES, asks?.degree),
      [...(asks?.languages ?? [])],
      asks === undefined
        ? 0
        : asks.terms.flatMap(({ shown, weight, asked }) => [
            wordsAt(shown),
            weight * QUARTERS * (asked ? 1 : -1),
          ]),
    ];
  };
  return {
    version: LAYOUT,
    employers: held.map(({ employer }) => employer),
    jobs: held.flatMap(({ jobs }, at) => jobs.map((one) => rowOf(at, one))),
    words: [...words.keys()],
  };
}

const spaced = (list: string): string[] => (list === '' ? [] : list.split(' '));

export function payOf([currency, min, max, per]: [string, number, number, number]):
  Pay | undefined {
  const span = PER[per - 1];
  if (span === undefined) return undefined;
  return { currency, per: span, ...(min > 0 && { min }), ...(max > 0 && { max }) };
}

/**
 * What each of a file's jobs asks, by its place in the file, apart from the rest of the job: terms
 * take the most room of all. A term's key is worked out once, however many jobs ask for it.
 */
export function asksIn({ words, jobs }: BoardFile): (at: number) => PostingAsks | undefined {
  const keys: (string | undefined)[] = [];
  const termsOf = (numbers: readonly number[]) => {
    const terms: Term[] = [];
    for (let at = 0; at + 1 < numbers.length; at += 2) {
      const of = numbers[at] ?? -1;
      const shown = words[of];
      const weight = numbers[at + 1] ?? 0;
      if (shown === undefined) continue;
      terms.push({
        key: (keys[of] ??= keyOf(wordsOf(shown))),
        shown,
        weight: Math.abs(weight) / QUARTERS,
        asked: weight > 0,
      });
    }
    return terms;
  };
  return (at) => {
    const row = jobs[at];
    if (row === undefined || row[16] === 0) return undefined;
    const degree = DEGREES[row[14] - 1];
    return {
      title: titleWords(row[2]),
      terms: termsOf(row[16]),
      ...(row[13] > 0 && { years: row[13] - 1 }),
      ...(degree !== undefined && { degree }),
      languages: row[15],
    };
  };
}

/** A job in a file: whose it is, and its place there, by which `asksIn` says what it asks. */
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

/** An employer's licences in some countries: none is said of a job where it has no use. */
export function licencesIn(licences: Licences | undefined, countries: readonly string[]) {
  const there = REGISTERS.filter((one) => licences?.[one] !== undefined && countries.includes(one));
  if (there.length === 0) return undefined;
  return Object.fromEntries(there.map((one) => [one, licences?.[one]])) as Licences;
}

/** A file's jobs, in its order, but those of an employer on a board this copy doesn't know. */
export function jobsIn({ employers, jobs }: BoardFile): FiledJob[] {
  return jobs.flatMap((row, at) => {
    const [of, job, title, places, countries, regions, ...rest] = row;
    const [remote, posted, found, work, paid, visas, moves, years] = rest;
    const employer = employers[of];
    if (employer === undefined) return [];
    const workplace = WORKPLACES[work - 1];
    const pay = paid === 0 ? undefined : payOf(paid);
    const visa = VISAS[visas - 1];
    const within = spaced(countries);
    const licensed = licencesIn(employer.licensed, within);
    const languages = row[15];
    return [
      {
        employer,
        at,
        job,
        title,
        places: typeof places === 'string' ? (places === '' ? [] : [places]) : places,
        countries: within,
        regions: spaced(regions) as Region[],
        remote: remote === 1,
        ...(posted > 0 && { postedAt: posted * HOUR }),
        ...(found > 0 && { foundAt: found }),
        ...(workplace !== undefined && { workplace }),
        ...(pay !== undefined && { pay }),
        ...(visa !== undefined && { visa }),
        ...(moves === 1 && { relocation: true as const }),
        ...(years > 0 && { years: years - 1 }),
        ...(languages.length > 0 && { languages }),
        ...(licensed !== undefined && { licensed }),
      },
    ];
  });
}
