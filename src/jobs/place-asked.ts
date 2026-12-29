import { countriesIn, countryCodeOf } from '../bank/standing';
import { plain } from '../engine/fit';
import type { Where } from '../job-board/job';
import type { ListedJob } from '../job-board/listed';
import { partNamed, takesIn } from '../job-board/places';
import { groupNamed, groupsIn, regionsIn } from '../job-board/regions';
import { LONGEST_TOWN, townAlone, townNamed, type TownNames } from './town-names';

/*
 * What "Where" asks for on the Jobs page (SPEC 4.3). Employers write a place their own way ("Berlin",
 * "London, UK", "Remote, USA"), so a country asked for by name is looked for among a job's countries,
 * a part of the world as each of its countries, and only a town, or a part of a name still being
 * typed, in its place's words. A town with other names is looked for by each of them.
 */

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
}

/** What to say in "Where" to look in every country. */
export const ALL_COUNTRIES = 'All countries';
const EVERY = /^(?:all|any|every) countr(?:y|ies)$|^everywhere$/i;

/** The words of a place, as words are compared: no case, no accents. */
const wordsOf = (text: string): string[] => plain(text).split(' ').filter(Boolean);

/** The most words a country's name is written in: "United States of America". */
const LONGEST_NAME = 4;

/** The names of parts of a country, each read as that country's. */
const PART_OF_ONE = /^(?:england|northern ireland|scotland|wales)$/i;

/** "New" just before, or with a compass word between: "New Mexico" and "New South Wales". */
const AFTER_NEW = /(?:^| )new(?: (?:north|south|east|west))?$/i;

/** A word that joins two places. */
const JOINS = /^(?:or|and|&)$/i;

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
  const end = (isOr: boolean) => {
    const last = places.at(-1);
    const said = wordsOf(left.join(' '));
    const alone =
      parts.length + towns.length > 0
        ? undefined
        : townAlone(said.filter((word) => word !== 'remote').join(' '));
    if (alone !== undefined) towns.push(alone);
    const words = alone === undefined ? said : said.filter((word) => word === 'remote');
    if (every || countries.length + parts.length + towns.length + words.length > 0) {
      places.push({ countries, parts, towns, words, every, isEither: isEither || isOr });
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
      end(/^or$/i.test(word));
      at++;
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
  end(false);
  return places;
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
  return (named.length > 0 ? named : typed).map(({ countries, parts, towns, words, every }) => ({
    countries,
    parts,
    ...(towns.length > 0 && { towns }),
    words: words.filter((word) => word !== 'remote'),
    remote: isOfAll || words.includes('remote'),
    ...(every === true && { every }),
  }));
}

/** What words are the whole name of: a country, the few of a smaller part, or a part of the world. */
export function placeNamed(typed: string): Pick<PlaceAsked, 'countries' | 'parts'> | undefined {
  const name = typed.replace(/^the /i, '');
  const words = wordsOf(name);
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
const ruledIn = (place: string) => place.replace(RULED_OUT, '');

/** The places a job's own words name, kept: they're slow to read for thousands. */
const named = new WeakMap<ListedJob, Places>();
function namedBy(job: ListedJob): Places {
  const known = named.get(job);
  if (known !== undefined) return known;
  const { countries, regions } = readIn(ruledIn(job.place));
  const out = ruledOutBy(job.place);
  const left = { countries: countries.filter((code) => !cover(out, code)), regions };
  named.set(job, left);
  return left;
}

/** Where a job is, as the job board says, or else as its place's words do. */
const whereOf = (job: ListedJob) => job.said ?? namedBy(job);

/**
 * Whether a job is in a country asked for: as the job board says, or as its place's words do, so
 * "Atlanta, Georgia", in the US, is still found by "Georgia". A part of a country is only ever in
 * the words: the board says a job in Leeds is in the UK, not that it isn't in Scotland.
 */
export function isIn(job: ListedJob, placeWords: readonly string[], asked: CountryAsked): boolean {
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
function isAnywhere(job: ListedJob): boolean {
  const { countries, regions } = whereOf(job);
  if (countries.length + regions.length === 0) return /\banywhere\b/i.test(job.place);
  return regions.includes('anywhere');
}

/** Whether a place has a name in it, its words one after another. */
export const hasName = (placeWords: readonly string[], name: readonly string[]): boolean =>
  name.every((word) => placeWords.includes(word)) &&
  ` ${placeWords.join(' ')} `.includes(` ${name.join(' ')} `);

/**
 * Whether a job is in a part of the world: in one of its countries, or open to some of it or to all
 * of it, as "Remote, EU" and "Remote, EMEA" both are to Europe. Not every part is one the job board
 * reads in a place, so one whose place has its name is there too.
 */
export function isInPart(job: ListedJob, placeWords: readonly string[], asked: PartAsked): boolean {
  const part = asked.countries;
  if (part.size === 0) return isAnywhere(job);
  const { countries, regions } = whereOf(job);
  if (countries.some((code) => part.has(code))) return true;
  // Named only in what it rules out, it isn't there.
  if (hasName(placeWords, asked.words)) return hasName(wordsOf(ruledIn(job.place)), asked.words);
  const isWider = regions.length > 0 || isAnywhere(job);
  return isWider && [...part].some((code) => isOpenTo(job, code));
}

/**
 * Whether a job is open to someone in a country: one of its own, or in a part of the world it's open
 * to, as "Remote, Europe" is to Sweden. One that says nothing of where isn't known to be.
 */
export function isOpenTo(job: ListedJob, code: string): boolean {
  return (cover(whereOf(job), code) || isAnywhere(job)) && !cover(ruledOutBy(job.place), code);
}
