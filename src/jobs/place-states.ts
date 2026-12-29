import { countryCodeOf } from '../bank/standing';
import { type State, stateName, statesNamed } from '../bank/states';
import { plain, plainWords } from '../engine/fit';
import type { ListedJob } from '../job-board/listed';
import { hasName, isSaid, ruledIn, type StateAsked } from './place-asked';
import { homeOf, townsOf } from './state-towns';

/*
 * The states and provinces in the places employers write (SPEC 4.3): "Reno, NV", "Austin
 * Texas" and "US-UT-Ogden". Someone who asks for a town with its state means the jobs that say the
 * town and not the state too, but not those in the town of the same name in another.
 */

/** One of the places an employer writes, which can be several: "Reno, NV; Ogden, UT". */
interface Written {
  /** The words of each of its parts: "Reno" and "NV". */
  parts: readonly (readonly string[])[];
  /** The states it says it's in, as "WA" is one in two countries. */
  states: readonly State[];
  /** The countries it says it's in, by code: "Vancouver, Canada". */
  countries: readonly string[];
}

/** What's between two places. "OR" in capitals is a state, and one has an "and" in its name. */
const BETWEEN = /[;|/•\n]|\s(?:or|and(?! Labrador))\s/;
/** What's between two parts of one. A dash is only that by itself, or beside a state's code. */
const PARTS = /[,()[\]:]|\s[-–—]+\s|(?<=(?<![A-Za-z])[A-Z]{2,3})-|-(?=[A-Z]{2,3}(?![A-Za-z]))/;
/** A ZIP code after a state, or Australia's. */
const ZIP = /\s\d{4,5}(?:-\d{4})?$/;
/** A state's code after its town with no comma: "Austin TX", "Kelpwick N.S.W.". */
const CODE_AFTER = /\s([A-Z]{2,3}|(?:[A-Z]\.){2,3})$/;
/** The most words a state's name is written in: "Australian Capital Territory". */
const LONGEST_NAME = 3;
/** Los Angeles, and not Louisiana, by itself or before its state. */
const LA = 'LA';

const isSame = (one: State, other: State) =>
  one.country === other.country && one.code === other.code;

/** The states that a part of a place names, its accents or none: "Québec". */
function statesIn(part: string): readonly State[] {
  const named = statesNamed(plain(part).replace(/ state$/, ''));
  return named.length > 0 ? named : statesNamed(part);
}

/** Whether a part is a town by the name of a state, as "Nevada, MO" and "LA, CA" are. */
function isTown(part: string, isBeforeOne: boolean, count: number) {
  if (part === LA && count === 1) return true;
  // "CA, NY" is two states.
  return isBeforeOne && (part === LA || !/^[A-Z.]+$/.test(part));
}

/** The states at the end of a part that says its town first: "Austin TX", "Austin Texas". */
function statesAfter(part: string, isBeforeOne: boolean): readonly State[] {
  const coded = statesNamed(CODE_AFTER.exec(part)?.[1] ?? '');
  // "East Texas, OK" is in the state that's said last.
  if (coded.length > 0 || isBeforeOne) return coded;
  const words = plainWords(part);
  for (let long = Math.min(LONGEST_NAME, words.length); long > 0; long -= 1) {
    const named = statesNamed(words.slice(-long).join(' '));
    if (named.length > 0) return named;
  }
  return [];
}

/** Reads what's between two commas or none as places: each ends where it says its state. */
function placesIn(said: string): Written[] {
  const parts = said.split(PARTS).flatMap((part) => part.trim().replace(ZIP, '') || []);
  const places: Written[] = [];
  let now: string[][] = [];
  let countries: string[] = [];
  /** A state that was said before its town: "US-UT-Ogden". */
  let ahead: readonly State[] = [];
  for (const [at, part] of parts.entries()) {
    const isBeforeOne = statesIn(parts[at + 1] ?? '').length > 0;
    const own = isTown(part, isBeforeOne, parts.length) ? [] : statesIn(part);
    const states = own.length > 0 ? own : statesAfter(part, isBeforeOne);
    now.push(plainWords(part));
    if (states.length === 0) {
      const country = countryCodeOf(part);
      if (country !== undefined) countries.push(country);
      continue;
    }
    // Whether nothing's been said of this one before but its country.
    const isBare = countries.length === now.length - 1;
    places.push({ parts: now, states, countries });
    ahead = isBare ? own : [];
    [now, countries] = [[], []];
  }
  if (now.length > 0) places.push({ parts: now, states: ahead, countries });
  return places;
}

/** The places a job's are, kept: they're slow to read for thousands. */
const known = new WeakMap<ListedJob, readonly Written[]>();
function placesOf(job: ListedJob): readonly Written[] {
  const kept = known.get(job);
  if (kept !== undefined) return kept;
  const places = ruledIn(job.place).split(BETWEEN).flatMap(placesIn);
  known.set(job, places);
  return places;
}

/**
 * Whether a place can be in a state, which is quick to tell of a million: it has its code, or the
 * first word of its name or of a town of its.
 */
function mayBeIn({ country, code }: State): (place: string, words: readonly string[]) => boolean {
  const asCode = new RegExp(`(?<![A-Za-z])${code.replace(/\B/g, '\\.?')}(?![A-Za-z])`);
  const names = [plain(stateName({ country, code })), ...townsOf(country, code)];
  const firsts = new Set(names.map((name) => name.split(' ', 1)[0]));
  return (place, words) => words.some((word) => firsts.has(word)) || asCode.test(place);
}

/**
 * Finds the jobs in a state asked for, by the words of each's place: the ones that say it, and the
 * ones that say only the town. Of a town that's asked for by its name, those are any in the country,
 * but for one that's known to be in another state. Where only the state is, they're its large ones.
 */
export function inState({
  states,
  towns,
  words,
}: StateAsked): (job: ListedJob, placeWords: readonly string[]) => boolean {
  const isTownAsked = towns.length + words.length > 0;
  const hasTown = (said: readonly string[]) =>
    towns.every((names) => names.some((name) => hasName(said, name))) &&
    words.every((word, at) => isSaid(said, word, words[at + 1]));
  const names = [...towns.flatMap((all) => all.map((name) => name.join(' '))), words.join(' ')];
  const each = states.map((state) => {
    const homes = names.flatMap((name) => homeOf(state.country, name) ?? []);
    return {
      state,
      mayBe: mayBeIn(state),
      isElsewhere: homes.length > 0 && !homes.includes(state.code),
    };
  });

  return (job, placeWords) => {
    if (isTownAsked && !hasTown(placeWords)) return false;
    const countries = job.said?.countries ?? [];
    const isKnown = countries.length > 0;
    const theirs = each.filter(({ state }) => !isKnown || countries.includes(state.country));
    if (theirs.length === 0) return false;
    if (!isTownAsked && !theirs.some(({ mayBe }) => mayBe(job.place, placeWords))) return false;
    return placesOf(job).some(({ parts, states: said, countries: its }) => {
      if (isTownAsked && !hasTown(parts.flat())) return false;
      if (said.length > 0)
        return said.some((one) => theirs.some(({ state }) => isSame(one, state)));
      return (
        isKnown &&
        theirs.some(({ state: { country, code }, isElsewhere }) => {
          if (its.length > 0 && !its.includes(country)) return false;
          if (isTownAsked) return !isElsewhere;
          return parts.some((part) => homeOf(country, part.join(' ')) === code);
        })
      );
    });
  };
}
