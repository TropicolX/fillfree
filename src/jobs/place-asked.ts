import { countriesIn, countryCodeOf } from '../bank/standing';
import { type State, statesNamed } from '../bank/states';
import { plainWords } from '../engine/fit';
import type { Where } from '../job-board/job';
import type { ListedJob } from '../job-board/listed';
import { partNamed, takesIn } from '../job-board/places';
import { groupNamed, groupsIn, regionsIn } from '../job-board/regions';
import { LONGEST_TOWN, sameWords, townAlone, townNamed, type TownNames } from './town-names';

/*
 * What "Where" asks for on the Jobs page (SPEC 4.3). Employers write a place their own way ("Berlin",
 * "London, UK", "Remote, USA"), so a country asked for by name is looked for among a job's countries,
 * a part of the world as each of its countries, and only a town, or a part of a name still being
 * typed, in its place's words. A town with other names is looked for by each of them.
 */

/** Where a job is, which is all that's read of one here: in its place's words, and as the board has it. */
export type Placed = Pick<ListedJob, 'place' | 'workplace' | 'said'>;

/** A country "Where" names. */
interface CountryAsked {
  code: string;
  /** Its name's words, as they were typed. */
  words: readonly string[];
  /** Whether the name is only a part of it, as "Scotland" is. */
  part: boolean;
}

/** A part of the world "Where" names. The Nordics and others as small are countries it names. */
interface PartAsked {
  /** Its countries: none for "anywhere". */
  countries: ReadonlySet<string>;
  /** Its name's words, as they were typed. */
  words: readonly string[];
}

/** A state or province "Where" names (`place-states.ts`). */
export interface StateAsked {
  /** Those it can be: "WA" is one in two countries. */
  states: readonly State[];
  /** The town before it, as in `PlaceAsked`: none where only the state is asked for. */
  towns: readonly TownNames[];
  words: readonly string[];
}

/** One of the places "Where" names, as "Leeds, UK" is in "Leeds, UK or Norway". */
export interface PlaceAsked {
  /** The countries it names, any one of which will do, or any of `parts`. */
  countries: readonly CountryAsked[];
  parts: readonly PartAsked[];
  /** The towns it names that have other names, each by all of them: a place has to have one. */
  towns?: readonly TownNames[];
  /** The words left, all of which a place has to have. */
  words: readonly string[];
  /** Whether it's to be remote: one of the words, but said of the job and not in every place. */
  remote: boolean;
  /** Whether it's every country there is: "All countries". */
  every?: boolean;
  /** The same place by its state, where it names one: a job that's there by either will do. */
  inState?: StateAsked;
}

/** What to say in "Where" to look in every country. */
export const ALL_COUNTRIES = 'All countries';
const EVERY = /^(?:all|any|every) countr(?:y|ies)$|^everywhere$/i;

/** The most words a country's name is written in: "United States of America". */
const LONGEST_NAME = 4;

/** The names of parts of a country, each read as that country's. */
const PART_OF_ONE = /^(?:england|northern ireland|scotland|wales)$/i;

/** "New" just before, or with a compass word between: "New Mexico" and "New South Wales". */
const AFTER_NEW = /(?:^| )new(?: (?:north|south|east|west))?$/i;

/** A word that joins two places. */
const JOINS = /^(?:or|and|&)$/i;
/** The end of the one state's name that has such a word in it: "Newfoundland and Labrador". */
const NAME_ENDS = /^labrador$/i;

/**
 * "OR" and "IN" in capitals where they're states: after a comma ("Portland, OR"), or before one, a
 * semicolon, a slash, a bracket's end or a ZIP code; or an "OR" right before a small "or" ("OR or
 * WA").
 */
const STATE =
  /(?<=,\s*)(?:OR|IN)\b|\bOR(?=\s+(?:or\b|and\b|&))|\b(?:OR|IN)(?=\s*[,;/)]|\s+\d{5}\b)/g;

/** A place as it's typed, and whether it's on one side of an "or". */
interface TypedPlace extends Pick<PlaceAsked, 'countries' | 'parts' | 'words' | 'every'> {
  towns: readonly TownNames[];
  isEither: boolean;
  /** All its words, as they were typed. */
  typed: readonly string[];
}

/**
 * What's typed in "Where", parted at each "or" and "and". A longer name wins over one inside it, as
 * in "South Sudan" and "Mexico City".
 */
function typedPlaces(where: string): TypedPlace[] {
  // With a full stop, it's a word of the place and joins nothing.
  const typed = where
    .replace(STATE, (state) => `${state}.`)
    .split(/[\s,;/()]+/)
    .filter(Boolean);
  const places: TypedPlace[] = [];
  let countries: CountryAsked[] = [];
  let parts: PartAsked[] = [];
  let towns: TownNames[] = [];
  let left: string[] = [];
  let every = false;
  let isEither = false;
  let from = 0;
  const end = (isOr: boolean, to: number) => {
    const last = places.at(-1);
    const said = plainWords(left.join(' '));
    const alone =
      parts.length + towns.length > 0
        ? undefined
        : townAlone(said.filter((word) => word !== 'remote').join(' '));
    if (alone !== undefined) towns.push(alone);
    const words = alone === undefined ? said : said.filter((word) => word === 'remote');
    if (every || countries.length + parts.length + towns.length + words.length > 0) {
      const its = typed.slice(from, to);
      places.push({
        ...{ countries, parts, towns, words, every, typed: its },
        isEither: isEither || isOr,
      });
      [countries, parts, towns, left, every, isEither] = [[], [], [], [], false, isOr];
    } else if (isOr && last !== undefined) {
      // "Kiel and/or Bend".
      last.isEither = isEither = true;
    }
  };
  for (let at = 0; at < typed.length;) {
    const word = typed[at] ?? '';
    const next = typed[at + 1];
    if (next !== undefined && JOINS.test(word)) {
      end(/^or$/i.test(word), NAME_ENDS.test(next) ? at + 2 : at);
      at++;
      from = at;
      continue;
    }
    const isNew = AFTER_NEW.test(left.join(' '));
    // Before a country's, whose name is only ever inside a town's: "Mexico City".
    const town = isNew ? undefined : townAt(typed, at);
    if (town !== undefined) {
      towns.push(town.names);
      at += town.long;
      continue;
    }
    const named = isNew ? undefined : namedAt(typed, at);
    countries.push(...(named?.countries ?? []));
    parts.push(...(named?.parts ?? []));
    every ||= named?.every === true;
    // "Remote in Europe": the word before a place is no part of it, but Indiana is in "IN or OH".
    const isBeforeOne = next !== undefined && !JOINS.test(next);
    if (named === undefined && !(isBeforeOne && /^in$/i.test(word))) left.push(word);
    at += named?.long ?? 1;
  }
  end(false, typed.length);
  return places;
}

/** The most words a state's name is typed in: "Prince Edward Island". */
const LONGEST_STATE = 3;
/** What can come after a state: its country, "remote", a ZIP code, or "state" itself. */
const AFTER_STATE = /^(?:remote|state|\d{5}(?:-\d{4})?)$/i;

/** The state named by the words just before one, and in how many. */
function stateBefore(typed: readonly string[], end: number) {
  for (let long = Math.min(LONGEST_STATE, end); long > 0; long--) {
    const name = typed
      .slice(end - long, end)
      .join(' ')
      .replace(' & ', ' and ')
      // "Québec".
      .normalize('NFD')
      .replace(/\p{M}/gu, '');
    // A code in small letters is one after a town: "reno, nv". By itself it's a word begun.
    const isCode = end > 1 && /^[a-z]{2,3}$/i.test(name);
    const states = statesNamed(isCode ? name.toUpperCase() : name);
    // The District of Columbia is a town, by all of its names.
    const its = states.filter(({ code }) => code !== 'DC');
    if (its.length > 0) return { states: its, long };
  }
  return undefined;
}

/** How many words name a country just before one. */
function countryBefore(typed: readonly string[], end: number) {
  for (let long = Math.min(LONGEST_NAME, end); long > 0; long--) {
    const named = placeNamed(typed.slice(end - long, end).join(' '));
    if (named !== undefined) return { codes: named.countries.map(({ code }) => code), long };
  }
  return undefined;
}

/** A place that's typed by its state, where it names one: "Reno, NV", "Texas", "Utah, USA". */
function inStateTyped(typed: readonly string[]): StateAsked | undefined {
  let end = typed.length;
  let inCountry: readonly string[] | undefined;
  let named = stateBefore(typed, end);
  while (named === undefined && end > 0) {
    const isAfter = AFTER_STATE.test(typed[end - 1] ?? '');
    const country = isAfter ? undefined : countryBefore(typed, end);
    if (!isAfter && country === undefined) return undefined;
    inCountry ??= country?.codes;
    end -= country?.long ?? 1;
    named = stateBefore(typed, end);
  }
  if (named === undefined) return undefined;
  const states = named.states.filter(({ country }) => inCountry?.includes(country) ?? true);
  if (states.length === 0) return undefined;
  const rest = typed.slice(0, end - named.long).filter((word) => !/^remote$/i.test(word));
  // "Remote in Texas", but "Gary, IN" is in Indiana.
  const before = /^in$/i.test(rest.at(-1) ?? '') ? rest.slice(0, -1) : rest;
  // "United States, Texas".
  const said = before.length === 0 ? undefined : placeNamed(before.join(' '));
  const isTheirs = states.some(({ country }) =>
    said?.countries.some(({ code }) => code === country),
  );
  const [town] = isTheirs ? [] : typedPlaces(before.join(' '));
  // By themselves "New York" and "LA" are towns, and "New York State" is none.
  const name = plainWords(typed.slice(0, end).join(' ')).join(' ');
  const isSaidState = /^state$/i.test(typed[end] ?? '');
  if (town === undefined && !isSaidState && (townNamed(name) ?? townAlone(name)) !== undefined) {
    return undefined;
  }
  return {
    states,
    towns: town?.towns ?? [],
    // A town can have a country's name: "Peru, IN".
    words: [
      ...(town?.countries ?? []).flatMap(({ words }) => words),
      ...(town?.parts ?? []).flatMap(({ words }) => words),
      ...(town?.words ?? []),
    ],
  };
}

/** Whether nothing's said of a place but that it's remote. */
const isAnyRemote = ({ countries, parts, towns, words, every }: TypedPlace) =>
  every !== true &&
  countries.length + parts.length + towns.length === 0 &&
  words.every((word) => word === 'remote');

/** Reads what's typed in "Where" as the places it names, any one of which will do. */
export function placesAsked(where: string): PlaceAsked[] {
  const typed = typedPlaces(where);
  // "Remote" by itself beside an "or" is one of the places. Anywhere else it's of them all.
  const isOne = typed.some((place) => isAnyRemote(place) && place.isEither);
  const isOfAll = !isOne && typed.some(({ words }) => words.includes('remote'));
  const named = isOfAll ? typed.filter((place) => !isAnyRemote(place)) : typed;
  return (named.length > 0 ? named : typed).map((place) => {
    const { countries, parts, towns, words, every } = place;
    const inState = inStateTyped(place.typed);
    return {
      countries,
      parts,
      ...(towns.length > 0 && { towns }),
      words: words.filter((word) => word !== 'remote'),
      remote: isOfAll || words.includes('remote'),
      ...(every === true && { every }),
      ...(inState !== undefined && { inState }),
    };
  });
}

/** What words are the whole name of: a country, the few of a smaller part, or a part of the world. */
export function placeNamed(typed: string): Pick<PlaceAsked, 'countries' | 'parts'> | undefined {
  const name = typed.replace(/^the /i, '');
  const words = plainWords(name);
  const asked = (code: string) => ({ code, words, part: PART_OF_ONE.test(name) });
  // The browser's own names have "&": "Bosnia & Herzegovina".
  const code = countryCodeOf(name) ?? countryCodeOf(name.replace(/ and /i, ' & '));
  if (code !== undefined) return { countries: [asked(code)], parts: [] };
  const part = partNamed(name);
  if (part !== undefined) return { countries: [], parts: [{ countries: part, words }] };
  const group = groupNamed(name);
  return group && { countries: group.map(asked), parts: [] };
}

/** The country, part of the world or all of it named from one word on, and in how many words. */
function namedAt(typed: readonly string[], at: number) {
  for (let long = LONGEST_NAME; long > 0; long--) {
    const name = typed.slice(at, at + long).join(' ');
    if (EVERY.test(name)) return { countries: [], parts: [], every: true, long };
    const named = placeNamed(name);
    if (named !== undefined) return { ...named, every: false, long };
  }
  return undefined;
}

/** The town with other names that's named from one word on, and in how many words. */
function townAt(typed: readonly string[], at: number) {
  for (let long = LONGEST_TOWN; long > 0; long--) {
    const names = townNamed(typed.slice(at, at + long).join(' '));
    if (names !== undefined) return { names, long };
  }
  return undefined;
}

/** Whether some places name anywhere, or only say that it's to be remote. */
export const isSomewhere = (places: readonly PlaceAsked[]): boolean =>
  places.some(
    ({ countries, parts, towns = [], words, every }) =>
      every === true || countries.length + parts.length + towns.length + words.length > 0,
  );

/** The countries of all that's named, by their codes. */
export const countriesNamed = (places: readonly PlaceAsked[]): string[] =>
  places.flatMap(({ countries, parts }) => [
    ...countries.map(({ code }) => code),
    ...parts.flatMap((part) => [...part.countries]),
  ]);

/** Countries, and the parts of the world that take others in. */
type Places = Pick<Where, 'countries' | 'regions'>;

/** Whether a country is one of them, or in one of the parts. */
const cover = ({ countries, regions }: Places, code: string): boolean =>
  countries.includes(code) || regions.some((region) => takesIn(region, code));

/** The places words name. */
const readIn = (words: string): Places => ({
  countries: [...countriesIn(words), ...groupsIn(words)],
  regions: regionsIn(words),
});

/** What a place rules out, to the end of its brackets: "Remote, worldwide except the US". */
const RULED_OUT = /\b(?:except|exclud(?:es|ing)|outside|not (?:available )?in)\b([^()[\];|]*)/i;
const ruledOutBy = (place: string) => readIn(RULED_OUT.exec(place)?.[1] ?? '');
/** What's left of a place's words without that. */
export const ruledIn = (place: string) => place.replace(RULED_OUT, '');

/** The places a job's own words name, kept: they're slow to read for thousands. */
const named = new WeakMap<Placed, Places>();
function namedBy(job: Placed): Places {
  const known = named.get(job);
  if (known !== undefined) return known;
  const { countries, regions } = readIn(ruledIn(job.place));
  const out = ruledOutBy(job.place);
  const left = { countries: countries.filter((code) => !cover(out, code)), regions };
  named.set(job, left);
  return left;
}

/** Where a job is, as the job board says, or else as its place's words do. */
const whereOf = (job: Placed) => job.said ?? namedBy(job);

/**
 * Whether a job is in a country asked for: as the job board says, or as its place's words do, so
 * "Atlanta, Georgia", in the US, is still found by "Georgia". A part of a country is only ever in
 * the words: the board says a job in Leeds is in the UK, not that it isn't in Scotland.
 */
export function isIn(job: Placed, placeWords: readonly string[], asked: CountryAsked): boolean {
  const { code, words, part } = asked;
  const says = job.said?.countries;
  const saysName = () => words.every((word) => placeWords.includes(word));
  if (part) return saysName() && (says === undefined || says.includes(code));
  if (says?.includes(code) === true) return true;
  // Where the board says, the words are read only if they have the name: reading tens of thousands
  // of places would hold the typing up.
  return (says === undefined || saysName()) && namedBy(job).countries.includes(code);
}

/** Whether a job is open to anywhere, as "Remote, worldwide" is. "Anywhere in the US" isn't. */
function isAnywhere(job: Placed): boolean {
  const { countries, regions } = whereOf(job);
  if (countries.length + regions.length === 0) return /\banywhere\b/i.test(job.place);
  return regions.includes('anywhere');
}

/** Whether a place has a name in it, its words one after another. */
export const hasName = (placeWords: readonly string[], name: readonly string[]): boolean =>
  name.every((word) => placeWords.includes(word)) &&
  ` ${placeWords.join(' ')} `.includes(` ${name.join(' ')} `);

/**
 * Whether a place has a word asked for, or that word as it's shortened or written out before the
 * next one: "MT" alone is Montana, and "Mt Laurel" is Mount Laurel.
 */
export const isSaid = (place: readonly string[], word: string, next: string | undefined): boolean =>
  place.some(
    (one, at) =>
      one.startsWith(word) ||
      (next !== undefined &&
        sameWords(word).includes(one) &&
        place[at + 1]?.startsWith(next) === true),
  );

/**
 * Whether a job is in a part of the world: in one of its countries, or open to some of it or to all
 * of it, as "Remote, EU" and "Remote, EMEA" both are to Europe. Not every part is one the job board
 * reads in a place, so one whose place has its name is there too.
 */
export function isInPart(job: Placed, placeWords: readonly string[], asked: PartAsked): boolean {
  const part = asked.countries;
  if (part.size === 0) return isAnywhere(job);
  const { countries, regions } = whereOf(job);
  if (countries.some((code) => part.has(code))) return true;
  // Named only in what it rules out, it isn't there.
  if (hasName(placeWords, asked.words)) return hasName(plainWords(ruledIn(job.place)), asked.words);
  const isWider = regions.length > 0 || isAnywhere(job);
  return isWider && [...part].some((code) => isOpenTo(job, code));
}

/**
 * Whether a job is open to someone in a country: one of its own, or in a part of the world it's open
 * to, as "Remote, Europe" is to Sweden. One that says nothing of where isn't known to be.
 */
export function isOpenTo(job: Placed, code: string): boolean {
  return (cover(whereOf(job), code) || isAnywhere(job)) && !cover(ruledOutBy(job.place), code);
}
