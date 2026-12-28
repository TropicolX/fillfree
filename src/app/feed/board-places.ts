import { COUNTRY_CODES, countryName, REGIONS } from '../../bank/standing';
import {
  EVERYWHERE,
  everywhereBut,
  leftOutOf,
  NOWHERE_SAID,
  placesFor,
  type JobsByPlace,
} from '../../job-board/places';
import { jobsCount } from './jobs-count';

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

const offered = (counts: JobsByPlace, id: string): PlaceOffered => ({
  id,
  name: nameOf(id),
  jobs: id === EVERYWHERE ? counts.jobs : (counts.places[id] ?? 0),
});

const everywhereIn = (counts: JobsByPlace): PlaceOffered => ({
  ...offered(counts, EVERYWHERE),
  also: ['all countries', 'any country', 'anywhere', 'worldwide'],
});

/**
 * Every place there is to choose: everywhere, then `first` before the others, in their order, then
 * every country with jobs, the most first, and last the jobs that don't say where. The wider parts
 * of the world aren't among them, as they come with the countries they take in.
 */
export function placesToChoose(counts: JobsByPlace, first: readonly string[]): PlaceOffered[] {
  const others = Object.keys(counts.places).filter((id) => KNOWN.has(id) && !first.includes(id));
  return [
    everywhereIn(counts),
    ...first.filter((id) => !(id in NAMED)).map((id) => offered(counts, id)),
    ...others.map((id) => offered(counts, id)).toSorted(byJobs),
    offered(counts, NOWHERE_SAID),
  ];
}

/** The places that make a choice what it is: the ones ticked, or left out of everywhere. */
export const theirOwn = (chosen: readonly string[]): readonly string[] =>
  chosen.includes(EVERYWHERE) ? leftOutOf(chosen) : chosen;

/** Every place with jobs there is to tick, but everywhere, which ticks them all. */
const each = (counts: JobsByPlace): string[] => [
  ...Object.keys(counts.places).filter((id) => KNOWN.has(id)),
  NOWHERE_SAID,
];

/** Every place a list can show: a country they can work in is there with no jobs yet too. */
const COULD_SHOW: readonly string[] = [...COUNTRY_CODES, NOWHERE_SAID];

/**
 * The boxes ticked in a list of the places, for what's chosen: with everywhere, its own and every
 * other; with some left out of it, every one but those and its own.
 */
export function boxesTicked(chosen: readonly string[]): readonly string[] {
  if (!chosen.includes(EVERYWHERE)) return chosen;
  const out = leftOutOf(chosen);
  const rest = COULD_SHOW.filter((id) => !out.includes(id));
  return out.length === 0 ? [EVERYWHERE, ...rest] : rest;
}

/**
 * What's chosen after a press, from what was and the boxes ticked now. Everywhere ticks them all,
 * as ticking the last one left does, and unticked, clears them. A place unticked with it is left
 * out of it, so a country the board has its first job in tomorrow still comes.
 */
export function chosenNow(
  counts: JobsByPlace,
  chosen: readonly string[],
  boxes: Iterable<unknown>,
): readonly string[] {
  const was = boxesTicked(chosen);
  const now = [...boxes].map(String);
  const added = now.filter((id) => !was.includes(id));
  const gone = was.filter((id) => !now.includes(id));
  if (added.includes(EVERYWHERE)) return [EVERYWHERE];
  if (gone.includes(EVERYWHERE)) return [];
  const isLeft = (id: string) => !now.includes(id);
  if (!chosen.includes(EVERYWHERE)) {
    return each(counts).some(isLeft) ? now : [EVERYWHERE];
  }
  const out = [...leftOutOf(chosen), ...gone].filter(isLeft);
  return each(counts).every((id) => out.includes(id)) ? [] : everywhereBut(out);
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

/** Countries, with every one of a region as that region: "the EU and EEA". */
const byRegion = (ids: readonly string[]): readonly string[] =>
  Object.entries(REGIONS).reduce((all, [code, region]) => {
    const isWhole = region?.members.every((id) => all.includes(id)) === true;
    return isWhole ? [code, ...all.filter((id) => !region.members.includes(id))] : all;
  }, ids);

/**
 * The places chosen, in a sentence: "Sweden and Germany", or "Sweden, Germany and 2 more" where
 * there are more than `most`; "all countries" for everywhere, as these follow "in", or as it's
 * named by `every`, and "all countries but Germany" with one left out.
 */
export function placesWords(
  chosen: readonly string[],
  most = MOST_NAMED,
  every = 'all countries',
): string {
  const names = byRegion(theirOwn(chosen).filter((id) => id !== NOWHERE_SAID)).map(countryName);
  if (chosen.includes(EVERYWHERE)) {
    return names.length === 0 ? every : `${every} but ${namedOf(names, most)}`;
  }
  // With no country, it's the jobs that don't say where, which no sentence has "in" before.
  return names.length === 0 ? 'places they don’t name' : namedOf(names, most);
}

/**
 * What's said while the jobs in some places are on their way, with how many there are to come where
 * that's known: in every country, or with none named. One country's are listed with the ones open to
 * the parts of the world it's in, and a job in two places is counted in each.
 */
export function gettingWords(coming: readonly string[], counts: JobsByPlace | undefined): string {
  const isOne = coming.length === 1 && placesFor(coming).length === 1;
  const only = isOne ? coming[0] : undefined;
  const all = only === EVERYWHERE ? counts?.jobs : counts?.places[only ?? ''];
  const jobs = all === undefined || all === 0 ? 'jobs' : jobsCount(all);
  return `Getting the ${jobs} in ${placesWords(coming)}…`;
}

/** Names in a list, how many are left where there are more than `most`. */
function namedOf(names: readonly string[], most: number): string {
  const named = names.length > most ? names.slice(0, most - 1) : names;
  const more = names.length - named.length;
  return new Intl.ListFormat('en-GB', { type: 'conjunction' }).format(
    more > 0 ? [...named, `${String(more)} more`] : named,
  );
}
