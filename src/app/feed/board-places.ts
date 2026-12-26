import { COUNTRY_CODES, countryName } from '../../bank/standing';
import { EVERYWHERE, NOWHERE_SAID, type BoardIndex } from '../../job-board/places';

/*
 * The countries the job board's jobs are in, as the Jobs page offers them and says them back
 * (DESIGN 7, "The job board on the Jobs page").
 */

/** A country to choose, everywhere, or the jobs whose employers don't say where. */
export interface PlaceOffered {
  id: string;
  /** Its name alone: "United Kingdom". */
  name: string;
  /** How many of the board's jobs it has. */
  jobs: number;
  /** Other words it's found by, each from its start. */
  also?: readonly string[];
}

/** How many countries a sentence names. From one more, it says how many are left. */
const MOST_NAMED = 3;
/** The fewest letters that find a place by its other words: fewer start a country's name. */
const OTHER_WORDS_FROM = 3;

const KNOWN: ReadonlySet<string> = new Set(COUNTRY_CODES);

/** The choices that are no one country, by the names they go by. */
const NAMED: Readonly<Record<string, string>> = {
  [EVERYWHERE]: 'Everywhere',
  [NOWHERE_SAID]: 'Where they don’t say',
};
const nameOf = (id: string) => NAMED[id] ?? countryName(id).replace(/^the /, '');

/** The ones with the most jobs first, and by name where they've as many. */
const byJobs = (one: PlaceOffered, other: PlaceOffered) =>
  other.jobs - one.jobs || one.name.localeCompare(other.name, 'en');

const offered = (index: BoardIndex, id: string): PlaceOffered => ({
  id,
  name: nameOf(id),
  jobs: index.places[id]?.jobs ?? 0,
});

/**
 * Every place there is to choose: everywhere, then `first` before the others, in their order, then
 * every country with jobs, the most first, and last the jobs that don't say where. The wider parts
 * of the world aren't among them, as they come with the countries they take in.
 */
export function placesToChoose(index: BoardIndex, first: readonly string[]): PlaceOffered[] {
  const others = Object.keys(index.places).filter((id) => KNOWN.has(id) && !first.includes(id));
  return [
    // An index from before there was a file of them all has none to get.
    ...(EVERYWHERE in index.places
      ? [
          {
            ...offered(index, EVERYWHERE),
            also: ['all countries', 'any country', 'anywhere', 'worldwide'],
          },
        ]
      : []),
    ...first.filter((id) => !(id in NAMED)).map((id) => offered(index, id)),
    ...others.map((id) => offered(index, id)).toSorted(byJobs),
    offered(index, NOWHERE_SAID),
  ];
}

/**
 * What's ticked after a press, from what was and what the list says now. Everywhere has every
 * country in it, so it's ticked alone: a country ticked after takes its place.
 */
export function tickedNow(was: readonly string[], now: readonly string[]): readonly string[] {
  if (!now.includes(EVERYWHERE)) return now;
  return was.includes(EVERYWHERE) && now.length > 1
    ? now.filter((id) => id !== EVERYWHERE)
    : [EVERYWHERE];
}

/** Words as they're compared: no case, no accents, a space for whatever is between two. */
const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}]+/gu, ' ')
    .trim();

/**
 * The places whose names have what's typed in them, those with a word that starts with it first, as
 * Enter ticks the first. Everywhere, which leads them all, is found by the start of a word alone.
 */
export function placesFound(places: readonly PlaceOffered[], typed: string): PlaceOffered[] {
  const looked = plain(typed);
  const starts = ({ name, also = [] }: PlaceOffered) =>
    ` ${plain(name)}`.includes(` ${looked}`) ||
    (looked.length >= OTHER_WORDS_FROM && also.some((words) => words.startsWith(looked)));
  const inside = ({ name, also }: PlaceOffered) =>
    also === undefined && plain(name).includes(looked);
  return [...places.filter(starts), ...places.filter((place) => !starts(place) && inside(place))];
}

/** Whether two choices are the same. */
export const samePlaces = (one: readonly string[], other: readonly string[]) =>
  one.length === other.length && one.every((place, at) => place === other[at]);

/**
 * The places chosen, in a sentence: "Sweden and Germany", or "Sweden, Germany and 2 more" where
 * there are more than `most`; "all countries" for everywhere, as these follow "in".
 */
export function placesWords(chosen: readonly string[], most = MOST_NAMED): string {
  if (chosen.includes(EVERYWHERE)) return 'all countries';
  const names = chosen.filter((id) => id !== NOWHERE_SAID).map(countryName);
  // With no country, it's the jobs that don't say where, which no sentence has "in" before.
  if (names.length === 0) return 'places they don’t name';
  const named = names.length > most ? names.slice(0, most - 1) : names;
  const more = names.length - named.length;
  return new Intl.ListFormat('en-GB', { type: 'conjunction' }).format(
    more > 0 ? [...named, `${String(more)} more`] : named,
  );
}
