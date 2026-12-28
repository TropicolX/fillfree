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
}

/** A town, or a place as it's written. */
interface Town {
  /** How many jobs are there. */
  jobs: number;
  countries: Set<string>;
  /** The codes of the states it's written with. */
  states: Set<string>;
}
const nowhere = (): Town => ({ jobs: 0, countries: new Set(), states: new Set() });

/** Each of a place's names, with the one after it. */
const besides = (names: readonly string[]) =>
  names.map((name, at) => [plain(name), names[at + 1] ?? ''] as const);

/** The names of a state that are a town's too, so "Boston, New York" can be two towns. */
const TOWNS_TOO = /^\s*(?:new york|washington)\s*$/i;

/** What parts one place from another, "Berlin, Germany; Leeds or remote", and the names in each. */
const PLACES = /[;|/]|\s(?:or|and)\s/i;
const NAMES = /[,()]|\s[-–—]\s/;

/** The towns the jobs are in. */
export function townsAmong(jobs: readonly ListedJob[]): Towns {
  // Many jobs are in one place, which is read once for all of them.
  const places = new Map<string, Town>();
  for (const { place, said } of jobs) {
    const read = places.get(place) ?? nowhere();
    places.set(place, read);
    read.jobs += 1;
    const [country, ...others] = said?.countries ?? [];
    if (country !== undefined && others.length === 0) read.countries.add(country);
  }
  const towns = new Map<string, Town>();
  for (const [place, read] of places) {
    const written = place.split(PLACES).map((one) => one.split(NAMES));
    for (const [name, next] of written.flatMap(besides)) {
      const town = towns.get(name) ?? nowhere();
      towns.set(name, town);
      town.jobs += read.jobs;
      for (const country of read.countries) town.countries.add(country);
      if (!TOWNS_TOO.test(next)) for (const { code } of statesNamed(next)) town.states.add(code);
    }
  }
  towns.delete('');

  /** How many titles or companies have each word, or all of a name's, counted once it's asked. */
  const said = new Map<string, number>();
  const saidOf = (name: string): number => {
    const known = said.get(name);
    if (known !== undefined) return known;
    const words = name.split(' ');
    const all = jobs.filter((job) => words.every((word) => roleWordsOf(job).includes(word)));
    said.set(name, all.length);
    return all.length;
  };
  return {
    isTown: (name, trust = 1) => {
      const words = plain(name);
      const town = towns.get(words);
      return town !== undefined && town.jobs * trust > saidOf(words);
    },
    isTownBegun: (name, trust = 1) => {
      const start = plain(name);
      let there = 0;
      for (const [name, town] of towns) if (name.startsWith(start)) there += town.jobs;
      return there * trust > saidOf(start);
    },
    countriesOf: (name) => towns.get(plain(name))?.countries ?? new Set(),
    isInState: (name, state) => {
      const states = towns.get(plain(name))?.states;
      return statesNamed(state).some(({ code }) => states?.has(code) === true);
    },
  };
}
