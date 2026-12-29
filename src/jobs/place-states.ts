import { countryCodeOf } from '../bank/standing';
import { type State, stateName, statesNamed } from '../bank/states';
import { plain, plainWords } from '../engine/fit';
import type { ListedJob } from '../job-board/listed';
import { hasName, ruledIn, type StateAsked } from './place-asked';
import { homeOf, isAlsoIn, townsOf } from './state-towns';
import { sameWords } from './town-names';

/*
 * The states and provinces in the places employers write (SPEC 4.3): "Reno, NV", "Austin Texas" and
 * "US-UT-Ogden". Someone who asks for a town with its state means the jobs that say the town and not
 * the state too, but not those in the town of the same name in another.
 */

/** One of the places an employer writes, which can be several: "Reno, NV; Ogden, UT". */
interface Written {
  /** The words of each of its parts: "Reno" and "NV". */
  parts: readonly (readonly string[])[];
  /** The states it says it's in, as "WA" is one in two countries. */
  states: readonly State[];
  /** The countries it says it's in, by code: "Vancouver, Canada". */
  countries: readonly string[];
  /** Whether it's a state and no town. */
  isState?: boolean;
}

/** What's between two lists of places. */
const BETWEEN_LISTS = /[;|•·\n]/;
/** What's between two places in one. An "OR" that ends it is a state, as is one with an "and". */
const BETWEEN = /\/|\s(?:or|Or|OR(?=\s+[A-Z][a-z])(?!\s+United)|[Aa]nd(?! Labrador))\s/;
/** What's between two parts of one. A dash is one by itself, and some others (`#pieces`). */
const PARTS = /[,()[\]:>]|\s[-–—]+\s/;
/** A ZIP code after a state, or Australia's. */
const ZIP = /\s\d{4,5}(?:-\d{4})?$/;
/** Codes in capitals with no comma beside them: "Austin TX", "Kelpwick N.S.W. Office", and "ME US". */
const CODES = /(?:(?<=\s)|^(?=\S+\s))(?:[A-Z]{2,3}|(?:[A-Z]\.){2,3})(?!\S)/g;
/** The most words a state's name is written in: "Australian Capital Territory". */
const LONGEST_STATE = 3;
/** And a country's: "United States of America". */
const LONGEST_COUNTRY = 4;
/** A code with only its first letter in capitals, as a part of its own: "Austin, Tx". */
const SMALL_CODE = /^[A-Z][a-z]{1,2}$/;
/** A town whose name has a state's in it, by the word after that or before: "Kansas City". */
const TOWNS_AFTER =
  /^(?:city|beach|springs|heights|falls|park|township|county|valley|university|college)$/;
const TOWNS_BEFORE = /^(?:port|fort|ft|mount|mt|lake|new)$/;
/** What's beside a town's name and leaves it the same: "Greater Reno Area", and not "Reno Rd". */
const BESIDE: ReadonlySet<string> = new Set(
  (
    'office offices hq headquarters head corporate hub campus location greater downtown metro ' +
    'metropolitan area region remote hybrid onsite on site in person based preferred only ' +
    'us usa united states canada australia'
  ).split(' '),
);
/** What's before a large town's for a side of it. Before a small one's it's another: "South Bend". */
const SIDES: ReadonlySet<string> = new Set(['north', 'south', 'east', 'west']);
/** Whether what's first in a place has a comma after it: "NY, SF", and not "NY - SF". */
const COMMA_FIRST = /^[^-–—([:>,]*,/;
/** Los Angeles, and not Louisiana, by itself or before its state. */
const LA = 'LA';
/** What's before that where it's in a place's words: "Greater LA Area". */
const ITS_AREAS: ReadonlySet<string> = new Set([...SIDES, 'greater', 'downtown']);
/** Whether a code in a part says no state, by what's before it: "108th Ave NE", "Downtown LA". */
const isNone = (code: string, before: string) =>
  (code === 'NE' && /\d/.test(before)) ||
  (code === LA && plainWords(before).every((word) => ITS_AREAS.has(word)));
/** A state and its town, as in "Austin, New York". */
const NEW_YORK = 'new york';

const isSame = (one: State, other: State) =>
  one.country === other.country && one.code === other.code;

/** A part of a place without what's beside its town: "Reno Office". */
const bare = (part: readonly string[]) => part.filter((word) => !BESIDE.has(word)).join(' ');
/** The state a part's town is known to be in. */
const homeOfPart = (country: string, part: readonly string[]) =>
  homeOf(country, part.join(' ')) ?? homeOf(country, bare(part));

/** Reads the places in what an employer wrote, of a job in some countries: any, where none's known. */
class Reading {
  readonly #countries: readonly string[];
  /** All that the employer wrote. */
  readonly #place: string;
  constructor(place: string, countries: readonly string[]) {
    this.#place = place;
    this.#countries = countries;
  }

  /** "CA" is Canada's in Toronto, and "Victoria" a town of its. */
  readonly #isTheirs = (country: string) =>
    this.#countries.length === 0 || this.#countries.includes(country);

  /**
   * Those of some states that none of a place's towns is known to be out of: "Toronto" is in none
   * of the United States, in a job there and in Canada.
   */
  #possible(states: readonly State[], parts: readonly (readonly string[])[]): readonly State[] {
    const isElsewhere = (state: State, part: readonly string[]) => {
      const home = homeOfPart(state.country, part);
      if (home !== undefined) return home !== state.code;
      if (isAlsoIn(state.country, bare(part))) return false;
      return this.#countries.some((other) => homeOfPart(other, part) !== undefined);
    };
    return states.filter((state) => !parts.some((part) => isElsewhere(state, part)));
  }

  /**
   * The places in a list that's said with a state: the towns that are known to be elsewhere, each by
   * itself, and the others together, with any that's sure to be in the state.
   */
  #inOne(
    towns: readonly (readonly string[])[],
    { states, countries }: Pick<Written, 'states' | 'countries'>,
    isSure: (at: number) => boolean,
  ): Written[] {
    const others = towns.filter(
      (town, at) => !isSure(at) && this.#possible(states, [town]).length < states.length,
    );
    const rest = towns.filter((town) => !others.includes(town));
    const possible = this.#possible(states, rest);
    return [
      ...others.map((town) => ({ parts: [town], states: [], countries })),
      { parts: rest, states: possible.length > 0 ? possible : states, countries },
    ];
  }

  /** The states that a whole part names. */
  #named(part = ''): readonly State[] {
    return statesNamed(part).filter(({ country }) => this.#isTheirs(country));
  }

  /** Whether the place says a country by its name, or by a state of its: "Toronto, ON". */
  #isSaid(country: string): boolean {
    return this.#place
      .split(BETWEEN_LISTS)
      .flatMap((list) => list.split(BETWEEN))
      .flatMap((said) => this.#parts(said))
      .some(
        (part) =>
          this.#country(part, []).includes(country) ||
          [part, ...(part.match(CODES) ?? [])].some((one) =>
            statesNamed(one).some((state) => state.country === country),
          ),
      );
  }

  /**
   * Whether a part is the code of one of the job's countries, and not of a state in another: "DE" in
   * "Berlin, DE; Reno, US". What's after it or before tells, by its country: a town after it, only
   * where none is before. Where neither does, it's the country's if nothing else in the place says that.
   */
  #isCountry(parts: readonly string[], at: number): boolean {
    const code = parts[at] ?? '';
    const states = this.#named(code);
    if (!this.#countries.includes(code)) return false;
    const [before, after] = [parts[at - 1] ?? '', parts[at + 1] ?? ''];
    for (const beside of [after, before]) {
      const canBeItsTown = beside === before || before === '';
      const isIn = (country: string) =>
        countryCodeOf(beside) === country ||
        statesNamed(beside).some((state) => state.country === country) ||
        (canBeItsTown && homeOf(country, plain(beside)) !== undefined);
      if (isIn(code)) return true;
      if (states.some(({ country }) => isIn(country))) return false;
    }
    return !this.#isSaid(code);
  }

  /** The states a part names, where it's no country. */
  #statesAt(parts: readonly string[], at: number): readonly State[] {
    return this.#isCountry(parts, at) ? [] : this.#named(parts[at]);
  }

  /** The states a part has after its town's name, the last one first: "Austin TX", "Austin Texas". */
  #within(part: string, next: string, isBeforeOne: boolean): readonly State[] {
    const coded = [...part.matchAll(CODES)].map(({ 0: code, index }) => {
      const [before, after] = [part.slice(0, index), part.slice(index + code.length)];
      if (isNone(code, before)) return [];
      return this.#statesAt([before, code, after || next], 1);
    });
    const last = coded.findLast((states) => states.length > 0);
    // "East Texas, OK" is in the state that's said last.
    if (last !== undefined || isBeforeOne) return last ?? [];
    const words = plainWords(part);
    for (let end = words.length; end > 0; end -= 1) {
      for (let long = Math.min(LONGEST_STATE, end); long > 0; long -= 1) {
        const isTown =
          TOWNS_AFTER.test(words[end] ?? '') || TOWNS_BEFORE.test(words[end - long - 1] ?? '');
        const named = isTown ? [] : this.#named(words.slice(end - long, end).join(' '));
        if (named.length > 0) return named;
      }
    }
    return [];
  }

  /** The country a part is, or ends with: "Toronto Canada". */
  #country(part: string, codes = this.#countries): readonly string[] {
    const words = part.split(/\s+/);
    for (let long = Math.min(LONGEST_COUNTRY, words.length); long > 0; long -= 1) {
      const last = words.slice(-long).join(' ');
      const code = codes.includes(last) ? last : countryCodeOf(last);
      if (code !== undefined) return this.#isTheirs(code) ? [code] : [];
    }
    return [];
  }

  /** A part, or the pieces of one that's written with dashes: "US-Reno", "Maine-Portland". */
  #pieces(part: string): string[] {
    const pieces = part.split('-').map((piece) => piece.trim());
    const isDashed = pieces.some(
      (piece) => this.#countries.includes(piece) || this.#named(piece).length > 0,
    );
    return (isDashed ? pieces : [part.trim()]).flatMap((one) => one.replace(ZIP, '') || []);
  }

  /** The parts of a place, with the codes among them in capitals. */
  #parts(said: string): string[] {
    return said
      .split(PARTS)
      .flatMap((part) => this.#pieces(part))
      .map((part) => (SMALL_CODE.test(part) ? part.toUpperCase() : part));
  }

  /** Whether a part is a town by the name of a state, as "Nevada, MO" and "LA, CA" are. */
  #isTown(parts: readonly string[], at: number): boolean {
    const part = parts[at] ?? '';
    if (part === LA && parts.length === 1) return true;
    if (this.#named(parts[at + 1]).length === 0) return false;
    if (part === LA) return true;
    // "CA, NY" is two states, and so are any more that are written out: "Ohio, Utah, Iowa".
    const isWrittenOut = (one = '') => !/^[A-Z.]*$/.test(one) && this.#named(one).length > 0;
    return isWrittenOut(part) && !isWrittenOut(parts[at - 1]) && !isWrittenOut(parts[at + 2]);
  }

  /** Reads what's between two commas or none as places: each ends where it says its state. */
  places(said: string): Written[] {
    const parts = this.#parts(said);
    const places: Written[] = [];
    let now: string[][] = [];
    let countries: string[] = [];
    /** A state that was said before its town: "US-UT-Ogden". */
    let ahead: readonly State[] = [];
    /** Whether the town after it is sure to be in it. "NY, SF" is a list. */
    let isNext = false;
    for (const [at, part] of parts.entries()) {
      const own = this.#isTown(parts, at) ? [] : this.#statesAt(parts, at);
      const isBeforeOne = this.#statesAt(parts, at + 1).length > 0;
      const states = own.length > 0 ? own : this.#within(part, parts[at + 1] ?? '', isBeforeOne);
      now.push(plainWords(part));
      if (states.length === 0) {
        countries.push(...this.#country(part));
        continue;
      }
      // Whether nothing's been said of this one before but its country.
      const isBare = countries.length === now.length - 1;
      const isState = own.length > 0 && now.length === 1;
      // "Austin, Denver, CO" are in two, as only the last is sure to be in the one that's said.
      const last = now.length - (own.length > 0 && plain(part) !== NEW_YORK ? 2 : 1);
      const its = this.#inOne(now, { states, countries }, (n) => n >= last);
      places.push(...its.map((one) => ({ ...one, isState })));
      ahead = isBare ? own : [];
      const isListed = countries.length === 0 && COMMA_FIRST.test(said);
      isNext = plain(part) !== NEW_YORK && !isListed;
      [now, countries] = [[], []];
    }
    if (now.length === 0) return places;
    return [...places, ...this.#inOne(now, { states: ahead, countries }, (n) => n === 0 && isNext)];
  }

  /** Reads a list of places, where the last one's state is said for all: "Reno & Elko, NV". */
  list(said: string): Written[] {
    /** The state of the place after the one that's read. */
    let next: readonly State[] = [];
    const each = said.split(BETWEEN).map((one) => this.places(one));
    return each
      .toReversed()
      .map((places) => {
        const [first] = places;
        if (first === undefined) return places;
        if (places.length > 1 || first.states.length + first.countries.length > 0) {
          next = first.isState === true ? [] : first.states;
          return places;
        }
        return [{ ...first, states: this.#possible(next, first.parts) }];
      })
      .toReversed()
      .flat();
  }
}

/** The places a job's are, kept: they're slow to read for thousands. */
const known = new WeakMap<ListedJob, readonly Written[]>();
function placesOf(job: ListedJob): readonly Written[] {
  const kept = known.get(job);
  if (kept !== undefined) return kept;
  const place = ruledIn(job.place).replace(/\s&\s/g, ' and ');
  const reading = new Reading(place, job.said?.countries ?? []);
  const places = place.split(BETWEEN_LISTS).flatMap((said) => reading.list(said));
  known.set(job, places);
  return places;
}

/**
 * Whether a place can be in a state, which is quick to tell of a million: it has its code, or the
 * first word of its name or of a town of its.
 */
function mayBeIn({ country, code }: State): (place: string, words: readonly string[]) => boolean {
  const small = `${code.charAt(0)}${code.slice(1).toLowerCase()}`;
  const asCode = new RegExp(`(?<![A-Za-z])(?:${code.replace(/\B/g, '\\.?')}|${small})(?![A-Za-z])`);
  const names = [plain(stateName({ country, code })), ...townsOf(country, code)];
  const firsts = new Set(names.map((name) => name.split(' ', 1)[0]));
  return (place, words) => words.some((word) => firsts.has(word)) || asCode.test(place);
}

/** Whether a place has a word of a town's name, or it's shortened or written out: "St Kelp". */
const hasWord = (said: readonly string[], word: string, next: string | undefined) =>
  said.includes(word) ||
  said.some((one, at) => sameWords(word).includes(one) && said[at + 1] === next);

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
    words.every((word, at) => hasWord(said, word, words[at + 1]));
  const names = [...towns.flat(), words].map((name) => name.join(' '));
  const theirWords = new Set(
    [...names.flatMap((name) => name.split(' ')), ...words].flatMap((one) => [
      one,
      ...sameWords(one),
    ]),
  );
  const each = states.map((state) => {
    const homes = names.flatMap((name) => homeOf(state.country, name) ?? []);
    const isLarge = homes.length > 0;
    /** Whether a part has nothing that makes it another town: "New York City" isn't York. */
    const isPlain = (part: readonly string[]) => {
      const others = part.filter((word) => !theirWords.has(word));
      const home = homeOfPart(state.country, part);
      if (others.length > 0 && home !== undefined) return homes.includes(home);
      return others.every((word) => BESIDE.has(word) || (isLarge && SIDES.has(word)));
    };
    return { state, homes, isPlain, mayBe: mayBeIn(state) };
  });

  return (job, placeWords) => {
    if (isTownAsked && !hasTown(placeWords)) return false;
    const countries = job.said?.countries ?? [];
    const theirs = each.filter(
      ({ state }) => countries.length === 0 || countries.includes(state.country),
    );
    if (theirs.length === 0) return false;
    if (!isTownAsked && !theirs.some(({ mayBe }) => mayBe(job.place, placeWords))) return false;

    /** Whether a town that's written alone is in the state: of several countries, it's the known one. */
    const isIn = ({ country, code }: State, town: string) =>
      homeOf(country, town) === code &&
      !countries.some((other) => other !== country && isAlsoIn(other, town));
    return placesOf(job).some(({ parts, states: said, countries: its }) => {
      if (isTownAsked && !hasTown(parts.flat())) return false;
      if (said.length > 0)
        return said.some((one) => theirs.some(({ state }) => isSame(one, state)));
      if (countries.length === 0) return false;
      return theirs.some(({ state, homes, isPlain }) => {
        if (its.length > 0 && !its.includes(state.country)) return false;
        if (isTownAsked && !hasTown(parts.filter(isPlain).flat())) return false;
        const isOne = countries.length === 1 || its.length > 0;
        if (isTownAsked && isOne) return homes.length === 0 || homes.includes(state.code);
        const alone = isTownAsked ? names : parts.flatMap((part) => [part.join(' '), bare(part)]);
        return alone.some((town) => isIn(state, town));
      });
    });
  };
}
