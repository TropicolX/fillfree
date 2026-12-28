import { countryCodeOf } from '../../bank/standing';
import { namesState } from '../../bank/states';
import { placeNamed } from '../place-asked';
import type { Towns } from './towns';

/*
 * The places in a sentence that asks for jobs (SPEC 4.3b), written as "Where" reads them: "new grad
 * in the UK or Germany" is "UK or Germany". A country is known by its name, and a town by the listed
 * jobs' places.
 */

/** The places a sentence names, and the words left. */
export interface Placed {
  /** The places, for "Where". */
  where?: string;
  /** Whether it's to be remote, unless that's in `where`, as in "Berlin or remote". */
  isRemote: boolean;
  /** The country they'd work from, of a remote job. */
  from?: string;
  words: string[];
}

const JOINS = /^(?:or|and|&)$/i;

/** Words of a sentence that name no town, though an employer or two write them for a place. */
const NO_TOWN =
  /^(?:remote|hybrid|on-?site|office|only|based|time|hq|headquarters|flexible|various|other|tbd|best|top|new|and|all|any|it|the|as|for|to|at|by|my|me|we|job|jobs|company|companies|work|level|now|can|will|do|need|want|find|show)$/i;

/** How far a town is trusted to be one, for `isTown`: after "in", or before its state. */
const AFTER_IN = 10;
const BEFORE_STATE = 100;

/** The most words in a place's name. */
const LONGEST = 4;

/** What parts the words of a place's name from the next: a comma, or as much as one. */
const BREAK = ',';

/**
 * A sentence's words. A dash or a bar by itself is a break, as is the end of a line, and a dash at a
 * word's end is dropped.
 */
const tokensOf = (sentence: string): string[] =>
  (sentence.match(/\n|[,;/|]|[^\s,;/|()[\]]+/g) ?? [])
    .map((token) => token.replace(/^[-–—:]+|[-–—:]+$/g, ''))
    .map((token) => (/[\p{L}\p{N}&]/u.test(token) ? token : BREAK));

/**
 * Whether a word is a state's code, as it's written after a town: "Gary, IN", "seattle wa". One
 * that's a word of its own is only in capitals, and "OR" and "IN" only after a comma too, as "Berlin
 * OR Munich" is two towns.
 */
function isStateAt(tokens: readonly string[], at: number): boolean {
  const word = tokens[at] ?? '';
  if (!/^(?:[A-Z]{2,3}|(?!(?:or|in|me|la|de)$)[a-z]{2,3})$/.test(word)) return false;
  if (!namesState(word.toUpperCase())) return false;
  return tokens[at - 1] === BREAK || !/^(?:OR|IN)$/.test(word);
}

/** The names of countries and parts of the world that are only letters. */
const LETTERS = /^(?:uk|us|usa|uae|eu|emea|apac|apj|latam|dach|anz)$/;
/** The first letter of a name, and of each word but the small ones: "Stockton on Tees". */
const FIRST_LETTERS = /^\p{L}|(?<!\p{L})(?!(?:of|and|in|the|on|upon|de|la|le)(?!\p{L}))\p{L}/gu;

/** A place as its name's written, where it's typed all in small letters: "New York", "UK". */
function written(name: string): string {
  if (name !== name.toLowerCase()) return name;
  if (LETTERS.test(name)) return name.toUpperCase();
  return name.replace(FIRST_LETTERS, (letter) => letter.toUpperCase());
}

/** A place in a sentence. */
interface Place {
  name: string;
  /** A country or a part of the world is "wider", as a town can be in it. */
  kind: 'town' | 'wider' | 'remote';
}

/** Where in the sentence a place could be named, which says how likely it is. */
interface Around {
  isAfterIn: boolean;
  /** Whether only a comma, an "or" or an "and" is between it and the place before it. */
  isBeside: boolean;
  /** Whether it's an "or" or an "and". */
  isAfterOr: boolean;
}

/** The place named from one word on, the longest first, and in how many. */
function placeAt(
  tokens: readonly string[],
  at: number,
  { isAfterIn, isBeside, isAfterOr }: Around,
  towns: Towns,
): (Place & { long: number }) | undefined {
  const isLikely = isAfterIn || isAfterOr;
  for (let long = LONGEST; long > 0; long--) {
    const some = tokens.slice(at, at + long);
    if (some.length < long || some.includes(BREAK)) continue;
    // "OR" is a place too, by the jobs in Oregon, and "Leeds &" is Leeds.
    if (JOINS.test(some.at(-1) ?? '')) continue;
    const name = some.join(' ');
    if (placeNamed(name) !== undefined) {
      // "Global" begins many a title, and "us" can be the people asking: "jobs for us".
      const isTitles = /^global$/i.test(name) && !isLikely && !isBeside;
      const isThem = name === 'us' && /^(?:for|with|to|of|let)$/i.test(tokens[at - 1] ?? '');
      if (isTitles || isThem) continue;
      return { name: written(name.replace(/^the /i, '')), kind: 'wider', long };
    }
    const isShort = name.length < 3 && name !== name.toUpperCase();
    if (isShort || some.some((word) => NO_TOWN.test(word) && word !== some[0])) continue;
    if (long === 1 && NO_TOWN.test(name)) continue;
    const next = at + long + (tokens[at + long] === BREAK ? 1 : 0);
    const trust = isStateAt(tokens, next) ? BEFORE_STATE : isLikely ? AFTER_IN : 1;
    const isBegun = isLikely && at + long === tokens.length && towns.isTownBegun(name, AFTER_IN);
    if (isBegun || towns.isTown(name, trust)) return { name: written(name), kind: 'town', long };
  }
  return undefined;
}

/** A place, and whether an "or" or an "and" is between it and the one before it. */
type Joined = Place & { isAfterOr: boolean };

/**
 * The places as "Where" reads them: a town with what it's in, "Leeds, UK", and an "or" between any
 * others, whatever the sentence has: "London, Berlin and Paris" are three.
 */
function whereOf(places: readonly Joined[]): string {
  const [first, ...others] = places;
  let before = first;
  let where = first?.name ?? '';
  for (const place of others) {
    const isWider = place.kind === 'wider' || (place.kind === 'town' && namesState(place.name));
    const isIn = before?.kind === 'town' && isWider && !place.isAfterOr;
    where += `${isIn ? ', ' : ' or '}${place.name}`;
    before = place;
  }
  return where;
}

/**
 * Finds the places in a sentence. "Remote" is one where an "or" joins it to another: "Berlin or
 * remote". It's only a word where `isRemoteAWord`. The end of a line stands for words that are
 * already read, so what's before and after one is no single name.
 */
export function placesIn(sentence: string, towns: Towns, isRemoteAWord = false): Placed {
  const tokens = tokensOf(sentence);
  const found: Joined[] = [];
  const words: string[] = [];
  let from: string | undefined;
  const around: Around = { isAfterIn: false, isBeside: false, isAfterOr: false };
  const add = (place: Place) => {
    found.push({ ...place, isAfterOr: around.isAfterOr });
    [around.isBeside, around.isAfterOr] = [true, false];
  };
  const addWord = (word: string) => {
    words.push(word);
    [around.isAfterIn, around.isBeside, around.isAfterOr] = [false, false, false];
  };

  for (let at = 0; at < tokens.length;) {
    const token = tokens[at] ?? '';
    const last = found.at(-1);
    const isFrom = /^from$/i.test(token);
    const isNot = /^(?:no|not|non)$/i.test(tokens[at - 1] ?? '');
    const isTownsState = around.isBeside && !around.isAfterOr && last?.kind === 'town';
    const place = placeAt(tokens, isFrom ? at + 1 : at, around, towns);
    let long = 1;
    if (isTownsState && isStateAt(tokens, at)) {
      last.name += `, ${token.toUpperCase()}`;
    } else if (JOINS.test(token)) {
      if (around.isBeside) around.isAfterOr = true;
      else words.push(token);
    } else if (/^(?:in|near|around|within|across)$/i.test(token)) {
      around.isAfterIn = true;
    } else if (/^remote$/i.test(token) && !isNot && !isRemoteAWord) {
      add({ name: 'remote', kind: 'remote' });
    } else if (place !== undefined) {
      long = place.long + (isFrom ? 1 : 0);
      const country = isFrom ? countryCodeOf(place.name) : undefined;
      // "Remote from Sweden", but "remote from Sweden or Norway" is in either.
      if (country !== undefined && !JOINS.test(tokens[at + long] ?? '')) from = country;
      else add(place);
    } else if (token !== BREAK) {
      addWord(token);
    }
    at += long;
  }

  const places = found.filter(({ kind }) => kind !== 'remote');
  const isRemoteAPlace = found.some(
    ({ kind, isAfterOr }, at) =>
      kind === 'remote' && (isAfterOr || found[at + 1]?.isAfterOr === true),
  );
  const where = whereOf(isRemoteAPlace ? found : places);
  return {
    ...(where !== '' && { where }),
    isRemote: found.length > places.length && !isRemoteAPlace,
    ...(from !== undefined && { from }),
    words,
  };
}
