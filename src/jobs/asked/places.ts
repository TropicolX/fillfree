import { namesState } from '../../bank/states';
import { placeNamed } from '../place-asked';
import { type Around, BREAK, JOINS, type Place, placeAt } from './named';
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

/**
 * A sentence's words. A dash or a bar by itself is a break, as is the end of a line, and a dash at a
 * word's end is dropped.
 */
const tokensOf = (sentence: string): string[] =>
  (sentence.match(/\n|[,;/|]|[^\s,;/|()[\]]+/g) ?? [])
    .map((token) => token.replace(/^[-–—:]+|[-–—:]+$/g, ''))
    .map((token) => (/[\p{L}\p{N}&]/u.test(token) ? token : BREAK));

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
  const add = ({ name, kind, countries }: Place, isFrom = false) => {
    const { isBeside, isAfterOr } = around;
    found.push({ name, kind, countries, isBeside, isAfterOr, isFrom });
    Object.assign(around, { isAfterIn: false, isBeside: true, isAfterOr: false });
  };

  for (let at = 0; at < tokens.length;) {
    const token = tokens[at] ?? '';
    const isFrom = /^from$/i.test(token);
    const isNot = /^(?:no|not|non)$/i.test(tokens[at - 1] ?? '');
    const place = placeAt(tokens, isFrom ? at + 1 : at, around, towns);
    let long = 1;
    if (JOINS.test(token)) {
      if (around.isBeside) around.isAfterOr = true;
      else words.push(token);
    } else if (/^(?:in|near|around|within|across)$/i.test(token)) {
      around.isAfterIn = true;
    } else if (/^remote$/i.test(token) && !isNot && !isRemoteAWord) {
      add({ name: 'remote', kind: 'remote', countries: [] });
    } else if (place !== undefined) {
      add(place, isFrom);
      long = place.long + (isFrom ? 1 : 0);
    } else if (token !== BREAK) {
      words.push(token);
      Object.assign(around, { isAfterIn: false, isBeside: false, isAfterOr: false });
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
