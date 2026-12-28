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
}

/** What parts a place's names from one another: "Berlin, Germany; Leeds or remote". */
const BETWEEN = /[;|/,()]|\s[-–—]\s|\s(?:or|and)\s/i;

/** The towns the jobs are in. */
export function townsAmong(jobs: readonly ListedJob[]): Towns {
  // Many jobs are in one place, which is read once for all of them.
  const places = new Map<string, number>();
  for (const { place } of jobs) places.set(place, (places.get(place) ?? 0) + 1);
  /** How many jobs are in each town. */
  const towns = new Map<string, number>();
  for (const [place, count] of places) {
    for (const name of place.split(BETWEEN).map(plain)) {
      towns.set(name, (towns.get(name) ?? 0) + count);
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
      const there = towns.get(words);
      return there !== undefined && there * trust > saidOf(words);
    },
    isTownBegun: (name, trust = 1) => {
      const start = plain(name);
      let there = 0;
      for (const [town, count] of towns) if (town.startsWith(start)) there += count;
      return there * trust > saidOf(start);
    },
  };
}
