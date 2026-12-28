import { namesState } from '../../bank/states';
import { placeNamed } from '../place-asked';
import {
  type Around,
  BEFORE_ONE,
  BREAK,
  isStateAt,
  JOINS,
  type Place,
  placeAt,
  READ,
} from './named';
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

/** What's at a word's end and no part of it: quotes, a dash, and a full stop but in "U.K.". */
const ENDS = /^[-–—:"'“”‘’¿¡]+|(?:[-–—:"'“”‘’!?…]|(?<!(?<!\p{L})\p{L})\.)+$/gu;

/** A sentence's words. A dash or a bar by itself is a break, and the end of a line is `READ`. */
const tokensOf = (sentence: string): string[] =>
  (sentence.match(/\n|[,;/|]|[^\s,;/|()[\]]+/g) ?? [])
    .map((token) => token.replace(ENDS, ''))
    .map((token) => (token === READ || /[\p{L}\p{N}&]/u.test(token) ? token : BREAK));

/** What rules out the place after it. "But" does so only after "anywhere". */
const OUT =
  /^(?:no|not|non|never|without|outside|except|excepting|excluding|excl|besides|beyond|avoid|avoiding|minus|than|apart|aside|\p{L}+n['’]t)$/iu;
const ANYWHERE = /^(?:any|some|every)where$/i;
/** Words between what rules a place out and the place: "not in the UK", "don't want to work in the US". */
const STILL_OUT =
  /^(?:the|an?|any|from|for|of|to|at|be|is|are|based|located|live|living|work|working|want|jobs?|roles?)$/i;

/**
 * What each kind of place can be in: a town in a state or a country, and a state in a country. A
 * part of the world is in a list, as in "London, Berlin, Europe".
 */
const WIDTH: Readonly<Record<Place['kind'], number>> = {
  town: 0,
  state: 1,
  country: 2,
  region: 0,
  remote: 0,
};

/** Whether a place is in the one after it: a town in a state its jobs' places have it in. */
function isWithin(one: Place, other: Place, towns: Towns): boolean {
  if (namesState(other.name)) {
    return one.name.length > 3 && towns.isInState(one.name, other.name);
  }
  const isWider =
    one.kind !== 'region' && one.kind !== 'remote' && WIDTH[other.kind] > WIDTH[one.kind];
  const isUnsaid = one.countries.length === 0;
  return isWider && (isUnsaid || one.countries.some((code) => other.countries.includes(code)));
}

/** A place, and how it follows the one before it. */
type Joined = Place & Pick<Around, 'isBeside' | 'isAfterOr'> & { isFrom: boolean };

/**
 * The places as "Where" reads them: one with what it's in, "Leeds, UK", and an "or" between any
 * others, whatever the sentence has: "London, Berlin and Paris" are three.
 */
function whereOf(places: readonly Joined[], towns: Towns): string {
  const names: string[] = [];
  let before: Joined | undefined;
  for (const place of places) {
    const isIn = before !== undefined && !place.isAfterOr && isWithin(before, place, towns);
    names.push(isIn ? `${names.pop() ?? ''}, ${place.name}` : place.name);
    before = place;
  }
  return [...new Set(names)].join(' or ');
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
  const around: Around = { isAfterIn: false, isBeside: false, isAfterOr: false };
  /**
   * Whether the places there are ruled out. "Where" can't leave one out, so it stays a word, and so
   * do those it's joined to: "not in Germany or France".
   */
  let isOut = false;
  let isAfterOut = false;
  const add = ({ name, kind, countries }: Place, isFrom = false) => {
    const { isBeside, isAfterOr } = around;
    found.push({ name, kind, countries, isBeside, isAfterOr, isFrom });
    Object.assign(around, { isAfterIn: false, isBeside: true, isAfterOr: false });
  };

  const say = (...some: readonly string[]) => {
    words.push(...some);
    Object.assign(around, { isAfterIn: false, isBeside: false, isAfterOr: false });
  };

  for (let at = 0; at < tokens.length;) {
    const token = tokens[at] ?? '';
    const [before = '', next = ''] = [tokens[at - 1], tokens[at + 1]];
    const isFrom = /^from$/i.test(token);
    const place = placeAt(tokens, isFrom ? at + 1 : at, around, towns);
    const isState = place !== undefined && isStateAt(tokens, at, around);
    let long = 1;
    if (OUT.test(token) || (/^but$/i.test(token) && ANYWHERE.test(before))) {
      isOut = true;
      isAfterOut = false;
      say(token);
    } else if (JOINS.test(token) && !isState) {
      if (around.isBeside) around.isAfterOr = true;
      else words.push(token);
    } else if (BEFORE_ONE.test(token) && !isState) {
      // "Outside London, in the UK" is in the UK.
      if (isAfterOut && !JOINS.test(before)) isOut = false;
      around.isAfterIn = true;
    } else if (ANYWHERE.test(token) && BEFORE_ONE.test(next)) {
      // "Anywhere in the UK" is the UK.
    } else if (/^remote$/i.test(token)) {
      isOut = false;
      if (OUT.test(before) || isRemoteAWord) say(token);
      else add({ name: 'remote', kind: 'remote', countries: [] });
    } else if (place !== undefined) {
      long = place.long + (isFrom ? 1 : 0);
      // "From Norway to the UK" is in the UK.
      const isLeft = isFrom && /^to$/i.test(tokens[at + long] ?? '');
      if (isOut) {
        say(...tokens.slice(at, at + long).filter((word) => word !== BREAK));
        isAfterOut = true;
      } else if (!isLeft) add(place, isFrom);
    } else if (token !== BREAK && token !== READ) {
      isOut &&= STILL_OUT.test(token);
      say(token);
    }
    at += long;
  }

  const isRemote = found.some(({ kind }) => kind === 'remote');
  const isRemoteAPlace = found.some(
    ({ kind, isAfterOr }, at) =>
      kind === 'remote' && (isAfterOr || found[at + 1]?.isAfterOr === true),
  );
  // "Remote from Sweden", but "remote from Sweden, Norway or Denmark" is in any of them.
  const home = found.find(
    ({ kind, isFrom }, at) => isFrom && kind !== 'region' && found[at + 1]?.isBeside !== true,
  );
  const [from] = placeNamed(home?.name ?? '')?.countries ?? [];
  const isFromOne = isRemote && !isRemoteAPlace && from !== undefined;
  const where = whereOf(
    found.filter(
      (place) => (place.kind !== 'remote' || isRemoteAPlace) && (place !== home || !isFromOne),
    ),
    towns,
  );
  return {
    ...(where !== '' && { where }),
    isRemote: isRemote && !isRemoteAPlace,
    ...(isFromOne && { from: from.code }),
    words,
  };
}
