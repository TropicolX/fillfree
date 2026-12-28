import { namesState, statesNamed } from '../../bank/states';
import { plain } from '../../engine/fit';
import { placeNamed } from '../place-asked';
import type { Towns } from './towns';

/*
 * A place's name in a sentence that asks for jobs (SPEC 4.3b): a country or a part of the world by
 * the names "Where" knows, and a town by the listed jobs' places.
 */

/** A word that joins two places. */
export const JOINS = /^(?:or|and|&)$/i;

/** Words of a sentence that name no town, though an employer or two write them for a place. */
const NO_TOWN =
  /^(?:remote|hybrid|on-?site|office|only|based|time|hq|headquarters|flexible|various|other|tbd|best|top|new|and|all|any|it|the|as|for|to|at|by|my|me|we|job|jobs|company|companies|work|level|now|can|will|do|need|want|find|show|go)$/i;

/** How far a town is trusted to be one after "in", for `isTown`. */
const AFTER_IN = 10;

/** The most words in a place's name: "the United States of America". */
const LONGEST = 5;

/** What parts the words of a place's name from the next: a comma, or as much as one. */
export const BREAK = ',';
/** Words that are already read, which part others as a comma does. */
export const READ = '\n';
/** The end of a sentence: what's after it is said anew. */
export const STOP = ';';
const isBreak = (token: string | undefined): boolean =>
  token === BREAK || token === READ || token === STOP;
/** Whether a word of a sentence starts or ends there, or a comma. */
export const isEdge = (token: string | undefined): boolean => token === undefined || isBreak(token);

/** A word that's before a place: "in Berlin". */
export const BEFORE_ONE = /^(?:in|near|around|within|across|throughout)$/i;

/** A place in a sentence. */
export interface Place {
  name: string;
  /** England is a "state" too. A part of the world is a "region". */
  kind: 'town' | 'state' | 'country' | 'region' | 'remote';
  /** The countries it's in, or could be. None where nothing says. */
  countries: readonly string[];
}

/** The names of countries and parts of the world that are only letters. */
const LETTERS = /^(?:uk|us|usa|uae|eu|emea|apac|apj|latam|dach|anz|nyc)$/;
/** The first letter of a name, and of each word but the small ones: "Stockton on Tees". */
const FIRST_LETTERS = /^\p{L}|(?<!\p{L})(?!(?:of|and|in|the|on|upon|de|la|le)(?!\p{L}))\p{L}/gu;

/** A place as its name's written, where it's typed all in small letters: "New York", "UK". */
function written(name: string): string {
  if (name !== name.toLowerCase()) return name;
  // Two letters are a state's, as in "jobs in ny".
  if (name.length < 3 || LETTERS.test(name)) return name.toUpperCase();
  return name.replace(FIRST_LETTERS, (letter) => letter.toUpperCase());
}

/**
 * The state whose code is after a town, and how many words on it ends: "Gary, IN", "seattle wa". Only
 * where a job's place has them together, as "Boston, NY" is two towns. "OR" and "IN" with no comma
 * are a state's only at the end: "Berlin OR Munich".
 */
function stateAfter(town: string, tokens: readonly string[], at: number, towns: Towns) {
  const long = tokens[at] === BREAK ? 2 : 1;
  const word =
    tokens[at + long - 1]?.replace(/^\p{L}\.\p{L}\.$/u, (code) => code.replaceAll('.', '')) ?? '';
  if (!/^(?:[A-Z]{2,3}|(?!(?:or|in)$)[a-z]{2,3})$/.test(word)) return undefined;
  const isJoined = long === 1 && !isEdge(tokens[at + long]);
  if (isJoined && /^(?:OR|IN)$/.test(word)) return undefined;
  const state = word.toUpperCase();
  // A name of a few letters is a state's own, or a town's in short: "NY, NJ", "SF, NY".
  return town.length > 3 && towns.isInState(town, state) ? { state, long } : undefined;
}

/** Where in the sentence a place could be named, which says how likely it is. */
export interface Around {
  isAfterIn: boolean;
  /** Whether only a comma, an "or" or an "and" is between it and the place before it. */
  isBeside: boolean;
  /** Whether it's an "or" or an "and". */
  isAfterOr: boolean;
}

/**
 * Whether "OR" or "IN" is the state there: in capitals, in a list of places or after "in", with no
 * word right beside it but a small one. So "CA, OR, WA" and "in OR", but not "Berlin, OR London".
 */
export function isStateAt(
  tokens: readonly string[],
  at: number,
  { isAfterIn, isBeside }: Around,
): boolean {
  const [before = BREAK, after] = [tokens[at - 1], tokens[at + 1]];
  const isInOne = isAfterIn || isBeside || at === 0;
  const isAlone = before === BREAK || JOINS.test(before) || BEFORE_ONE.test(before);
  const isOver = isEdge(after) || JOINS.test(after ?? '');
  return /^(?:OR|IN)$/.test(tokens[at] ?? '') && isInOne && isAlone && isOver;
}

/** A country or a part of the world by its whole name, or a state by its own in full. */
function widerNamed(name: string): Place | undefined {
  const states = statesNamed(name).map(({ country }) => country);
  const named = placeNamed(name);
  if (named === undefined) {
    if (/^new england$/i.test(name)) return { name, kind: 'region', countries: ['US'] };
    return name.length > 3 && states.length > 0
      ? { name, kind: 'state', countries: states }
      : undefined;
  }
  const [country, ...others] = named.countries;
  if (country === undefined || others.length > 0) return { name, kind: 'region', countries: [] };
  // England is in the UK, and Georgia can be in the US.
  const isSmaller = country.part || states.length > 0;
  return { name, kind: isSmaller ? 'state' : 'country', countries: [country.code, ...states] };
}

/** Whether words have one that's in no town's name, but for a first: "The Hague". */
const isNoTown = ([first = '', ...others]: readonly string[]): boolean =>
  others.length === 0 ? NO_TOWN.test(first) : others.some((word) => NO_TOWN.test(word));

/** The town words are the whole name of, by the listed jobs' places. One can be a state: "NY". */
function townNamed(
  typed: string,
  { isLikely, isApart, isAtEnd }: { isLikely: boolean; isApart: boolean; isAtEnd: boolean },
  towns: Towns,
): Place | undefined {
  // "C++" is no town by the letter that's left of it, nor ".NET" by the start of one.
  const { length } = plain(typed);
  if (length < 2 || typed.startsWith('.')) return undefined;
  if (length < 3 && typed !== typed.toUpperCase() && !isApart) return undefined;
  // Of two letters only a state's are likelier to be one there: "in ny", but not "in hr".
  const isLikelier = isLikely && (length > 2 || namesState(typed.toUpperCase()));
  const isBegun = isLikelier && isAtEnd && towns.isTownBegun(typed, AFTER_IN);
  if (!isBegun && !towns.isTown(typed, isLikelier ? AFTER_IN : 1)) return undefined;
  return { name: written(typed), kind: 'town', countries: [...towns.countriesOf(typed)] };
}

/** The place named from one word on, the longest first, and in how many. */
export function placeAt(
  tokens: readonly string[],
  at: number,
  around: Around,
  towns: Towns,
): (Place & { long: number }) | undefined {
  const { isAfterIn, isBeside, isAfterOr } = around;
  const isState = isStateAt(tokens, at, around);
  const isLikely = isAfterIn || isAfterOr || isState;
  for (let long = Math.min(LONGEST, tokens.length - at); long > 0; long--) {
    const some = tokens.slice(at, at + long);
    // "Leeds &" is Leeds.
    if (some.some(isBreak) || (JOINS.test(some.at(-1) ?? '') && !isState)) continue;
    const typed = some.join(' ').replace(/-based$/i, '');
    // "Global" begins many a title, and "us" can be the people asking: "jobs for us".
    if (/^global$/i.test(typed) && !isLikely && !isBeside) continue;
    if (typed === 'us' && /^(?:for|with|to|of|let)$/i.test(tokens[at - 1] ?? '')) continue;
    const isNone = isNoTown(some);
    const after = isNone ? undefined : stateAfter(typed, tokens, at + long, towns);
    // "Boston MA" is some employers' name for the town, and the state is read by itself.
    const isWithState = stateAfter(some.slice(0, -1).join(' '), tokens, at + long - 1, towns);
    if (isWithState !== undefined) continue;
    if (after !== undefined) {
      const name = `${written(typed)}, ${after.state}`;
      const countries = statesNamed(after.state).map(({ country }) => country);
      return { name, kind: 'state', countries, long: long + after.long };
    }
    const isAtEnd = at + long === tokens.length;
    const isApart = isLikely || isBreak(tokens[at - 1]);
    const wider = widerNamed(typed.replace(/^the /i, ''));
    if (wider !== undefined) {
      // Victoria is a town in Canada too, by its jobs.
      const countries = [...wider.countries, ...towns.countriesOf(typed)];
      return { ...wider, countries, name: written(wider.name), long };
    }
    const town = isNone ? undefined : townNamed(typed, { isLikely, isApart, isAtEnd }, towns);
    if (town !== undefined) return { ...town, long };
  }
  return undefined;
}

/** A country after a town no listed job is in, as in "Nairobi, Kenya", and the town's words. */
export function countryAfterTown(
  tokens: readonly string[],
  at: number,
  towns: Towns,
): (Place & { long: number; town: readonly string[] }) | undefined {
  let end = at;
  while (/^\p{Lu}.*\p{Ll}/u.test(tokens[end] ?? '')) end++;
  if (tokens[end] !== BREAK) return undefined;
  const around = { isAfterIn: false, isBeside: false, isAfterOr: false };
  const country = placeAt(tokens, end + 1, around, towns);
  if (country?.kind !== 'country') return undefined;
  return { ...country, long: end + 1 - at + country.long, town: tokens.slice(at, end) };
}
