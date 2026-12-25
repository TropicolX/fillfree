import { COUNTRY_CODES, countryName } from '../../bank/standing';
import { NOWHERE_SAID, type BoardIndex } from '../../job-board/places';

/*
 * The countries the job board's jobs are in, as the Jobs page offers them and says them back
 * (DESIGN 7, "The job board on the Jobs page").
 */

/** A country to choose, or the jobs whose employers don't say where. */
export interface PlaceOffered {
  id: string;
  /** Its name alone: "United Kingdom". */
  name: string;
  /** How many of the board's jobs it has. */
  jobs: number;
}

/** How many countries a sentence names. From one more, it says how many are left. */
const MOST_NAMED = 3;

const KNOWN: ReadonlySet<string> = new Set(COUNTRY_CODES);

const nameOf = (id: string) =>
  id === NOWHERE_SAID ? 'Where they don’t say' : countryName(id).replace(/^the /, '');

/** The ones with the most jobs first, and by name where they've as many. */
const byJobs = (one: PlaceOffered, other: PlaceOffered) =>
  other.jobs - one.jobs || one.name.localeCompare(other.name, 'en');

const offered = (index: BoardIndex, id: string): PlaceOffered => ({
  id,
  name: nameOf(id),
  jobs: index.places[id]?.jobs ?? 0,
});

/**
 * Every place there is to choose: `first` before the others, in their order, then every country with
 * jobs, the most first, and last the jobs that don't say where. The wider parts of the world aren't
 * among them, as they come with the countries they take in.
 */
export function placesToChoose(index: BoardIndex, first: readonly string[]): PlaceOffered[] {
  const others = Object.keys(index.places).filter((id) => KNOWN.has(id) && !first.includes(id));
  return [
    ...first.filter((id) => id !== NOWHERE_SAID).map((id) => offered(index, id)),
    ...others.map((id) => offered(index, id)).toSorted(byJobs),
    offered(index, NOWHERE_SAID),
  ];
}

/** The places whose names have what's typed in them: no case, no accents. */
export function placesFound(places: readonly PlaceOffered[], typed: string): PlaceOffered[] {
  const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
  const looked = plain(typed);
  return places.filter(({ name }) => plain(name).includes(looked));
}

/** Whether two choices are the same. */
export const samePlaces = (one: readonly string[], other: readonly string[]) =>
  one.length === other.length && one.every((place, at) => place === other[at]);

/**
 * The places chosen, in a sentence: "Sweden and Germany", or "Sweden, Germany and 2 more" where
 * there are more than `most`.
 */
export function placesWords(chosen: readonly string[], most = MOST_NAMED): string {
  const names = chosen.filter((id) => id !== NOWHERE_SAID).map(countryName);
  // With no country, it's the jobs that don't say where, which no sentence has "in" before.
  if (names.length === 0) return 'places they don’t name';
  const named = names.length > most ? names.slice(0, most - 1) : names;
  const more = names.length - named.length;
  return new Intl.ListFormat('en-GB', { type: 'conjunction' }).format(
    more > 0 ? [...named, `${String(more)} more`] : named,
  );
}
