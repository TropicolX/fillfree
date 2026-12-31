import { type PlaceSaid, townReader, type TownsHere } from '../jobs/asked/towns';
import type { BoardTable } from './table';
import { type Saying, WORDS_AT_ONCE } from './table-words';

/*
 * The towns that a table's jobs are in, for the sentences that name one (SPEC 4.3b).
 */

type Places = Pick<BoardTable, 'employers' | 'jobs' | 'length' | 'places' | 'wheres'>;

/** Whether a job's employer is on a board this copy knows: no search finds the others. */
const isKnown = ({ employers, jobs }: Places, at: number) =>
  employers[jobs.employer[at] ?? 0] !== undefined;

/** The places its jobs are at, as they're written, with how many are there and in which countries. */
function* placesOf(table: Places): Generator<PlaceSaid> {
  const { jobs, length, places, wheres } = table;
  const counts = new Uint32Array(places.length);
  // Where the jobs of a place are open, by its place in `wheres` and one more: one for them all, at
  // most places.
  const first = new Uint32Array(places.length);
  const others = new Map<number, Set<number>>();
  for (let at = 0; at < length; at += 1) {
    if (!isKnown(table, at)) continue;
    const place = jobs.place[at] ?? 0;
    const where = (jobs.where[at] ?? 0) + 1;
    counts[place] = (counts[place] ?? 0) + 1;
    if (first[place] === 0) first[place] = where;
    else if (first[place] !== where) others.set(place, (others.get(place) ?? new Set()).add(where));
  }
  const countryOf = (where: number) => {
    const [codes = ''] = wheres[where - 1] ?? [];
    return codes === '' || codes.includes(' ') ? [] : [codes];
  };
  for (const [at, place] of places.entries()) {
    const there = counts[at] ?? 0;
    // A joined table has the places of the jobs that are gone too.
    if (there === 0) continue;
    yield {
      place: typeof place === 'string' ? place : place.join('; '),
      jobs: there,
      countries: [first[at] ?? 0, ...(others.get(at) ?? [])].flatMap(countryOf),
    };
  }
}

/** How long it reads places before whatever else is asked for gets its turn, in milliseconds. */
const A_WHILE = 8;

/**
 * The towns its jobs are in, for whoever has the table to keep: reading them all takes a second or
 * more where there are millions, so it's done a little at a time.
 */
export async function townsInTable(table: Places, saying: Saying): Promise<TownsHere> {
  const { named, read } = townReader();
  let since = performance.now();
  for (const place of placesOf(table)) {
    read(place);
    if (performance.now() - since < A_WHILE) continue;
    await new Promise((resolve) => setTimeout(resolve));
    since = performance.now();
  }
  /** How many jobs have which of a few words, by what `saying` says of them: a look at every job. */
  const countBy = (words: readonly string[]): Uint32Array => {
    const has = saying(words, true);
    const by = new Uint32Array(2 ** words.length);
    for (let at = 0; at < table.length; at += 1) {
      if (!isKnown(table, at)) continue;
      const which = has[at] ?? 0;
      by[which] = (by[which] ?? 0) + 1;
    }
    return by;
  };
  // A sentence is read again at every pause in typing it.
  const known = new Map<string, number>();
  return {
    named,
    saying: (words) => {
      const name = words.join(' ');
      const count = known.get(name) ?? countBy(words).at(-1) ?? 0;
      known.set(name, count);
      return count;
    },
    readAhead: (words) => {
      const isWanted = (word: string) => named.has(word) && !known.has(word);
      const wanted = [...new Set(words)].filter(isWanted).slice(0, WORDS_AT_ONCE);
      if (wanted.length === 0) return;
      for (const [which, count] of countBy(wanted).entries()) {
        for (const [at, word] of wanted.entries()) {
          if ((which & (1 << at)) !== 0) known.set(word, (known.get(word) ?? 0) + count);
        }
      }
    },
  };
}
