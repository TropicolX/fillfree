import type { Where } from './job';
import { EVERYWHERE, NOWHERE_SAID } from './places';

/*
 * Where the board's jobs are filed (DESIGN 7, "Every job there is"): each on one shelf, by the country
 * it's in, so someone's own country can be fetched before the rest. A job in several countries, open
 * to a part of the world or with nowhere said is on one shelf for all of those, which everyone needs
 * first; and the countries with few jobs share one, as a file for each would be hundreds more.
 */

/** The countries with a shelf of their own: the thirty with the most jobs when these were chosen. */
const OWN: ReadonlySet<string> = new Set(
  (
    'US IN DE GB CA FR PL BR ES NL SG MX PH SE PT AU RO MY IL AR ' + 'BE IE IT GR CO CZ CH JP EG CN'
  ).split(' '),
);
/** The shelf the other countries share. */
export const OTHERS = 'others';
/** The shelf of the jobs that aren't in one country alone. */
export const SEVERAL = 'several';

/** The shelf a country's jobs are on. */
export const shelfOfCountry = (country: string): string => (OWN.has(country) ? country : OTHERS);

/** The shelf a job is on. */
export function shelfOf({ countries, regions }: Pick<Where, 'countries' | 'regions'>): string {
  const [only, ...more] = countries;
  return only === undefined || more.length + regions.length > 0 ? SEVERAL : shelfOfCountry(only);
}

/**
 * Shelves in the order to fetch them for someone looking in some countries: the ones that have every
 * job there, then the rest, those with the most jobs first.
 */
export function inOrderFor(
  countries: readonly string[],
  shelves: Readonly<Record<string, { jobs: number }>>,
): { first: string[]; rest: string[] } {
  const theirs = new Set([...countries.map(shelfOfCountry), SEVERAL]);
  const bySize = Object.entries(shelves)
    .sort(([, one], [, other]) => other.jobs - one.jobs)
    .map(([shelf]) => shelf);
  return {
    first: bySize.filter((shelf) => theirs.has(shelf)),
    rest: bySize.filter((shelf) => !theirs.has(shelf)),
  };
}

/** The places among some whose jobs haven't all come, by the shelves that haven't, where that's known. */
export function comingTo(
  coming: ReadonlySet<string> | undefined,
  places: readonly string[],
): readonly string[] {
  // Any country can have jobs on the shelf of the ones in several.
  if (coming === undefined || coming.has(SEVERAL)) return places;
  if (places.includes(EVERYWHERE)) return coming.size > 0 ? places : [];
  return places.filter((place) => place !== NOWHERE_SAID && coming.has(shelfOfCountry(place)));
}
