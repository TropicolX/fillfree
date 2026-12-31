import { statesNamed } from '../../bank/states';
import { plain } from '../../engine/fit';
import type { ListedJob } from '../../job-board/listed';
import { roleWordsOf } from '../search';

/*
 * The towns the listed jobs are in, by their employers' own names for them, so a sentence that has
 * one ("new grad Berlin") can be told from one that only has a word (SPEC 4.3b).
 */

export interface Towns {
  /**
   * Whether words are a town's name: more jobs are there than have the words in their title or their
   * company, so not "mobile", though it's a town in Alabama. Where the sentence says it's likelier to
   * be one, each job there counts for as many as `trust`.
   */
  isTown: (name: string, trust?: number) => boolean;
  /** The same of a name that's still being typed, by the jobs in every town that starts so. */
  isTownBegun: (name: string, trust?: number) => boolean;
  /** The countries it's in, by the jobs there that are in one country. None where that's unsaid. */
  countriesOf: (name: string) => ReadonlySet<string>;
  /** Whether a job's place has it right before a state: "Portland, ME", but not "Boston, NY". */
  isInState: (name: string, state: string) => boolean;
  /** Looks some words up in one go, where that's quicker than as each is asked about. */
  readAhead: (words: readonly string[]) => void;
}

/** Some jobs' place, as it's written. */
export interface PlaceSaid {
  place: string;
  jobs: number;
  /** The countries of those that are in one. */
  countries: readonly string[];
}

/** A town. */
interface Town {
  /** How many jobs are there. */
  jobs: number;
  /**
   * The codes of its countries, and of the states it's written with, a space between them. There are
   * hundreds of thousands of names, and most have one: a set for each would take many times the room.
   */
  countries: string;
  states: string;
}
/** Towns by their names, as `plain` has them. */
export type TownsNamed = ReadonlyMap<string, Town>;

const codesIn = (codes: string) => (codes === '' ? [] : codes.split(' '));
const withCode = (codes: string, code: string) =>
  codesIn(codes).includes(code) ? codes : [...codesIn(codes), code].join(' ');

/** The names of a state that are a town's too, so "Boston, New York" can be two towns. */
const TOWNS_TOO = /^\s*(?:new york|washington)\s*$/i;

/** What parts one place from another, "Berlin, Germany; Leeds or remote", and the names in each. */
const PLACES = /[;|/]|\s(?:or|and)\s/i;
const NAMES = /[,()]|\s[-–—]\s/;

/** The towns that jobs' places name, as those are read one after another. */
export function townReader(): { named: TownsNamed; read: (place: PlaceSaid) => void } {
  const towns = new Map<string, Town>();
  // Most names are written one way wherever they are, and finding one is far quicker than reading it.
  const asWritten = new Map<string, Town>();
  const townOf = (name: string): Town => {
    const known = asWritten.get(name);
    if (known !== undefined) return known;
    const read = plain(name);
    const town = towns.get(read) ?? { jobs: 0, countries: '', states: '' };
    // Between two commas there can be nothing.
    if (read !== '') towns.set(read, town);
    asWritten.set(name, town);
    return town;
  };
  const states = new Map<string, readonly string[]>();
  const statesIn = (name: string): readonly string[] => {
    const known = states.get(name);
    if (known !== undefined) return known;
    const read = TOWNS_TOO.test(name) ? [] : statesNamed(name).map(({ code }) => code);
    states.set(name, read);
    return read;
  };
  const read = ({ place, jobs, countries }: PlaceSaid) => {
    for (const one of place.split(PLACES)) {
      const names = one.split(NAMES);
      for (const [at, name] of names.entries()) {
        const town = townOf(name);
        town.jobs += jobs;
        for (const country of countries) town.countries = withCode(town.countries, country);
        for (const state of statesIn(names[at + 1] ?? '')) {
          town.states = withCode(town.states, state);
        }
      }
    }
  };
  return { named: towns, read };
}

/** The towns of some jobs, and the titles and companies a town is told from. */
export interface TownsHere {
  named: TownsNamed;
  /** How many of them have each of some words, whole, in their title or their company. */
  saying: (words: readonly string[]) => number;
  /** Counts those with each word by itself, all in one go. */
  readAhead?: (words: readonly string[]) => void;
}

/** The towns of a few jobs, read one by one. */
export function townsOfEach(jobs: readonly ListedJob[]): TownsHere {
  const { named, read } = townReader();
  for (const { place, said: { countries = [] } = {} } of jobs) {
    read({ place, jobs: 1, countries: countries.length === 1 ? countries : [] });
  }
  const isSaidOf = (job: ListedJob, word: string) => roleWordsOf(job).includes(word);
  return {
    named,
    saying: (words) => jobs.filter((job) => words.every((word) => isSaidOf(job, word))).length,
  };
}

/** The towns that jobs are in, wherever each of them is kept. */
export function townsOf(some: readonly TownsHere[]): Towns {
  const total = (ofEach: (jobs: TownsHere) => number) =>
    some.reduce((sum, jobs) => sum + ofEach(jobs), 0);
  const codes = (name: string, of: 'countries' | 'states') =>
    new Set(some.flatMap(({ named }) => codesIn(named.get(name)?.[of] ?? '')));
  const saidOf = (name: string) => total(({ saying }) => saying(name.split(' ')));
  return {
    isTown: (name, trust = 1) => {
      const words = plain(name);
      const there = total(({ named }) => named.get(words)?.jobs ?? 0);
      return there > 0 && there * trust > saidOf(words);
    },
    isTownBegun: (name, trust = 1) => {
      const start = plain(name);
      const there = total(({ named }) => {
        let its = 0;
        for (const [town, { jobs }] of named) if (town.startsWith(start)) its += jobs;
        return its;
      });
      return there > 0 && there * trust > saidOf(start);
    },
    countriesOf: (name) => codes(plain(name), 'countries'),
    isInState: (name, state) => {
      const its = codes(plain(name), 'states');
      return statesNamed(state).some(({ code }) => its.has(code));
    },
    readAhead: (words) => {
      for (const { readAhead } of some) readAhead?.(words);
    },
  };
}
