import { COUNTRY_CODES, countryName, REGIONS } from '../../bank/standing';
import {
  EVERYWHERE,
  everywhereBut,
  leftOutOf,
  NOWHERE_SAID,
  type BoardIndex,
} from '../../job-board/places';
import { figure } from '../../lib/written-in';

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

/** How many countries the first choice offers: with everywhere and the way to the rest, eight. */
const FIRST_OFFERED = 6;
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

/** Everywhere, where the index has a file of it: one from before there was has none to get. */
const everywhereIn = (index: BoardIndex): PlaceOffered[] =>
  EVERYWHERE in index.places
    ? [
        {
          ...offered(index, EVERYWHERE),
          also: ['all countries', 'any country', 'anywhere', 'worldwide'],
        },
      ]
    : [];

/**
 * Every place there is to choose: everywhere, then `first` before the others, in their order, then
 * every country with jobs, the most first, and last the jobs that don't say where. The wider parts
 * of the world aren't among them, as they come with the countries they take in.
 */
export function placesToChoose(index: BoardIndex, first: readonly string[]): PlaceOffered[] {
  const others = Object.keys(index.places).filter((id) => KNOWN.has(id) && !first.includes(id));
  return [
    ...everywhereIn(index),
    ...first.filter((id) => !(id in NAMED)).map((id) => offered(index, id)),
    ...others.map((id) => offered(index, id)).toSorted(byJobs),
    offered(index, NOWHERE_SAID),
  ];
}

/**
 * The countries to offer first and the ones of those already ticked, from where the person can work
 * already: each country, ticked, then the biggest in a region they can work in all of ("EU"), then
 * the biggest anywhere; and everywhere after them.
 */
export function firstPlaces(
  index: BoardIndex,
  theirs: readonly string[],
): { offered: PlaceOffered[]; ticked: string[] } {
  const ticked = theirs.filter((id) => KNOWN.has(id));
  const members = new Set(theirs.flatMap((id) => REGIONS[id]?.members ?? []));
  const rest = placesToChoose(index, ticked).filter(
    ({ id }) => !(id in NAMED) && !ticked.includes(id),
  );
  const near = rest.filter(({ id }) => members.has(id));
  const far = rest.filter(({ id }) => !members.has(id));
  const countries = [...ticked.map((id) => offered(index, id)), ...near, ...far];
  return {
    offered: [
      ...countries.slice(0, Math.max(FIRST_OFFERED, ticked.length)),
      ...everywhereIn(index),
    ],
    ticked,
  };
}

/** The places that make a choice what it is: the ones ticked, or left out of everywhere. */
export const theirOwn = (chosen: readonly string[]): readonly string[] =>
  chosen.includes(EVERYWHERE) ? leftOutOf(chosen) : chosen;

/**
 * The places offered once some are picked from the full list: those, or the ones left out of
 * everywhere, take the place of the last of the other countries, so there are as many as before
 * unless more are picked than that.
 */
export function withPicked(
  index: BoardIndex,
  shown: readonly PlaceOffered[],
  picked: readonly string[],
): PlaceOffered[] {
  const own = theirOwn(picked);
  const more = own.filter((id) => !shown.some((place) => place.id === id));
  const every = shown.filter(({ id }) => id === EVERYWHERE);
  const countries = shown.filter(({ id }) => id !== EVERYWHERE);
  const spare = countries.filter(({ id }) => !own.includes(id));
  const gone = spare.slice(Math.max(0, spare.length - more.length));
  return [
    ...countries.filter((place) => !gone.includes(place)),
    ...more.map((id) => offered(index, id)),
    ...every,
  ];
}

/** Every place with jobs there is to tick, but everywhere, which ticks them all. */
const each = (index: BoardIndex): string[] => [
  ...Object.keys(index.places).filter((id) => KNOWN.has(id)),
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
  index: BoardIndex,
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
    const all = EVERYWHERE in index.places && !each(index).some(isLeft);
    return all ? [EVERYWHERE] : now;
  }
  const out = [...leftOutOf(chosen), ...gone].filter(isLeft);
  return each(index).every((id) => out.includes(id)) ? [] : everywhereBut(out);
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
 * there are more than `most`; "all countries" for everywhere, as these follow "in", or as it's
 * named by `every`, and "all countries but Germany" with one left out.
 */
export function placesWords(
  chosen: readonly string[],
  most = MOST_NAMED,
  every = 'all countries',
): string {
  const names = theirOwn(chosen)
    .filter((id) => id !== NOWHERE_SAID)
    .map(countryName);
  if (chosen.includes(EVERYWHERE)) {
    return names.length === 0 ? every : `${every} but ${namedOf(names, most)}`;
  }
  // With no country, it's the jobs that don't say where, which no sentence has "in" before.
  return names.length === 0 ? 'places they don’t name' : namedOf(names, most);
}

/** Names in a list, how many are left where there are more than `most`. */
function namedOf(names: readonly string[], most: number): string {
  const named = names.length > most ? names.slice(0, most - 1) : names;
  const more = names.length - named.length;
  return new Intl.ListFormat('en-GB', { type: 'conjunction' }).format(
    more > 0 ? [...named, `${String(more)} more`] : named,
  );
}

/** Countries a search names that they haven't chosen, though the board has jobs there. */
export interface PlacesToAdd {
  ids: readonly string[];
  /** That they aren't theirs, and what the board has there: a sentence each. */
  title: string;
  has: string;
  /** What the way to add them says. */
  add: string;
}

/** The places chosen with these added: back in everywhere, where they were left out of it. */
export const withAdded = (chosen: readonly string[], ids: readonly string[]): string[] =>
  chosen.includes(EVERYWHERE)
    ? everywhereBut(leftOutOf(chosen).filter((id) => !ids.includes(id)))
    : [...chosen, ...ids];

/**
 * The countries a search names that aren't among the ones `chosen`, for the way to add them: none
 * where each is, or has no jobs, or where they've chosen no job board.
 */
export function placesToAdd(
  asked: readonly string[],
  chosen: readonly string[],
  index: BoardIndex,
): PlacesToAdd | undefined {
  if (chosen.length === 0) return undefined;
  const named = new Set(asked);
  const jobsIn = (id: string) => index.places[id]?.jobs ?? 0;
  const own = theirOwn(chosen);
  const isTheirs = (id: string) => own.includes(id) !== chosen.includes(EVERYWHERE);
  const ids = [...named].filter((id) => !isTheirs(id) && jobsIn(id) > 0);
  // Of more than are said by name, as Europe's are, those with the most jobs are.
  if (ids.length > MOST_NAMED) ids.sort((one, other) => jobsIn(other) - jobsIn(one));
  const [first] = ids;
  if (first === undefined) return undefined;
  const names = placesWords(ids);
  const title = names.charAt(0).toUpperCase() + names.slice(1);
  if (ids.length > 1) {
    return {
      ids,
      title: `${title} aren’t among the countries you chose.`,
      has: 'Each has software jobs.',
      add: 'Add them',
    };
  }
  const jobs = jobsIn(first);
  return {
    ids,
    title: `${title} isn’t among the countries you chose.`,
    has: `It has ${jobs === 1 ? '1 software job' : `${figure(jobs)} software jobs`}.`,
    add: `Add ${names}`,
  };
}
