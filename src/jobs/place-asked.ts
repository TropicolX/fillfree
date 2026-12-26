import { countriesIn, countryCodeOf } from '../bank/standing';
import { plain } from '../engine/fit';
import type { ListedJob } from '../job-board/listed';
import { takesIn } from '../job-board/places';
import { regionsIn } from '../job-board/regions';

/*
 * What "Where" asks for on the Jobs page (SPEC 4.3). Employers write a place their own way ("Berlin",
 * "London, UK", "Remote, USA"), so a country asked for by name is looked for among a job's countries,
 * and only a town, or a part of a name still being typed, in its place's words.
 */

/** A country "Where" names. */
interface CountryAsked {
  code: string;
  /** Its name's words, as they were typed. */
  words: readonly string[];
  /** Whether the name is only a part of it, as "Scotland" is. */
  part: boolean;
}

export interface PlaceAsked {
  /** The countries it names, any one of which will do. */
  countries: readonly CountryAsked[];
  /** The words left, all of which a place has to have. */
  words: readonly string[];
}

/** The words of a place, as words are compared: no case, no accents. */
const wordsOf = (text: string): string[] => plain(text).split(' ').filter(Boolean);

/** The most words a country's name is written in: "United States of America". */
const LONGEST_NAME = 4;

/** The names of parts of a country, each read as that country's. */
const PART_OF_ONE = /^(?:england|northern ireland|scotland|wales)$/i;

/** "New" just before, or with a compass word between: "New Mexico" and "New South Wales". */
const AFTER_NEW = /(?:^| )new(?: (?:north|south|east|west))?$/i;

/** Reads what's typed in "Where": a longer name wins over one inside it, as in "South Sudan". */
export function placeAsked(where: string): PlaceAsked {
  const typed = where.split(/[\s,;/()]+/).filter(Boolean);
  const countries: CountryAsked[] = [];
  const left: string[] = [];
  let at = 0;
  while (at < typed.length) {
    const named = AFTER_NEW.test(left.join(' ')) ? undefined : countryAt(typed, at);
    if (named === undefined) left.push(typed[at] ?? '');
    else countries.push(named.country);
    at += named?.long ?? 1;
  }
  // Between two countries, "or" and "and" are no part of a place.
  const words = countries.length > 1 ? left.filter((word) => !/^(?:or|and|&)$/i.test(word)) : left;
  return { countries, words: wordsOf(words.join(' ')) };
}

/** The country named from one word on, and in how many words. */
function countryAt(typed: readonly string[], at: number) {
  for (let long = LONGEST_NAME; long > 0; long--) {
    const name = typed.slice(at, at + long).join(' ');
    const code = countryCodeOf(name);
    if (code !== undefined) {
      return { country: { code, words: wordsOf(name), part: PART_OF_ONE.test(name) }, long };
    }
  }
  return undefined;
}

/** The countries a job's place names in its own words, kept: they're slow to read for thousands. */
const named = new WeakMap<ListedJob, readonly string[]>();
function namedBy(job: ListedJob): readonly string[] {
  const known = named.get(job) ?? countriesIn(job.place);
  named.set(job, known);
  return known;
}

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
  return (says === undefined || saysName()) && namedBy(job).includes(code);
}

/**
 * Whether a job is open to someone in a country: one of its own, or in a part of the world it's open
 * to, as "Remote, Europe" is to Sweden. One that says nothing of where isn't known to be.
 */
export function isOpenTo(job: ListedJob, code: string): boolean {
  const { countries, regions } = job.said ?? {
    countries: namedBy(job),
    regions: regionsIn(job.place),
  };
  if (countries.includes(code) || regions.some((region) => takesIn(region, code))) return true;
  // The board has said so of its own: "Anywhere in the US" isn't anywhere.
  const nowhere = job.said === undefined && countries.length + regions.length === 0;
  return nowhere && /\banywhere\b/i.test(job.place);
}
