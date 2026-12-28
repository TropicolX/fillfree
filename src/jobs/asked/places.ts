import { namesState } from '../../bank/states';
import { placeNamed } from '../place-asked';
import {
  type Around,
  BEFORE_ONE,
  BREAK,
  countryAfterTown,
  isEdge,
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
  /^(?:no|not|non|never|without|outside|except|excepting|excluding|excl|besides|beyond|avoid|avoiding|minus|than|apart|aside|cannot|\p{L}+n['’]t|(?:do|does|did|ca|wo|is|are|have|would|should)nt)$/iu;
const ANYWHERE = /^(?:any|some|every)where$/i;
/** Words between what rules a place out and the place: "not in the UK", "don't want to work in the US". */
const STILL_OUT =
  /^(?:the|an?|any|from|for|of|to|at|be|is|are|based|located|live|living|work|working|want|need|show|me|looking|searching|interested|open|fully|jobs?|roles?)$/i;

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
type Joined = Place &
  Pick<Around, 'isBeside' | 'isAfterOr'> & {
    isFrom: boolean;
    /** Whether it's where they are, or are leaving: "I live in Norway", "from Norway to Leeds". */
    isHere: boolean;
    /** Whether that's so if another place is named: "I'm a cook in Leeds, looking for one in Kiel". */
    isMaybeHere: boolean;
    /** The words of a town before it that no listed job is in. */
    town: readonly string[];
  };

/** The words before "in" or "from" where it's where they are, and where it could be. */
const HERE =
  /(?:^| )i(?:['’]?m| am| live)(?: (?:currently|now|originally|based|living|located))*$/i;
const MAYBE_HERE =
  /(?:^| )i(?:['’]?m| am) an?(?: (?!.*(?<!\p{L})(?:jobs?|roles?|work|looking|interested|want|after)(?!\p{L}))[^,]+)?$/iu;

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

/** What the places found ask for: where, and whether it's remote and from where. */
function asked(found: readonly Joined[], towns: Towns): Omit<Placed, 'words'> {
  const isRemote = found.some(({ kind }) => kind === 'remote');
  const isRemoteAPlace = found.some(
    ({ kind, isAfterOr }, at) =>
      kind === 'remote' && (isAfterOr || found[at + 1]?.isAfterOr === true),
  );
  // "Remote from Sweden", but "remote from Sweden, Norway or Denmark" is in any of them.
  const countryOf = ({ name, kind }: Place) =>
    kind === 'region' ? undefined : placeNamed(name)?.countries[0];
  const home = found.find((place, at) => {
    const next = found[at + 1];
    const isOfSeveral = next?.isBeside === true && next.kind !== 'remote' && !place.isHere;
    return place.isFrom && !isOfSeveral && countryOf(place) !== undefined;
  });
  const from = home && countryOf(home);
  const isFromOne = isRemote && !isRemoteAPlace && from !== undefined;
  // Where they are is where they look only if no other place is named.
  const isElsewhere = found.some(({ kind, isHere }) => kind !== 'remote' && !isHere);
  const where = whereOf(
    found.filter(
      (place) =>
        (place.kind !== 'remote' || isRemoteAPlace) &&
        !(place === home && isFromOne) &&
        !(place.isHere && (isElsewhere || isFromOne)),
    ),
    towns,
  );
  return {
    ...(where !== '' && { where }),
    isRemote: isRemote && !isRemoteAPlace,
    ...(isFromOne && { from: from.code }),
  };
}

/** Whether a place after the word there is where they are, "I'm currently in Norway", or could be. */
function hereAt(tokens: readonly string[], at: number) {
  const before = tokens.slice(0, at).filter((word) => word !== READ);
  const said = before.join(' ');
  return { isHere: HERE.test(said), isMaybeHere: MAYBE_HERE.test(said) };
}

/** At "to", the places a "from" started are the ones they're leaving: "from Leeds, UK to Norway". */
function leave(found: readonly Joined[]): void {
  const left = found.findLastIndex(({ isFrom }) => isFrom);
  const places = left < 0 ? [] : found.slice(left);
  if (!places.slice(1).every(({ isBeside }) => isBeside)) return;
  for (const one of places) one.isHere = true;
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
  const nowhere = { isHere: false, isMaybeHere: false };
  let here = nowhere;
  const add = (
    { name, kind, countries, town = [] }: Place & { town?: readonly string[] },
    isFrom = false,
  ) => {
    const { isBeside, isAfterOr } = around;
    if (!isBeside) {
      for (const one of found)
        if (one.isMaybeHere) Object.assign(one, { isHere: true, isFrom: true });
    }
    const place = { name, kind, countries, isBeside, isAfterOr };
    const last = isBeside ? found.at(-1) : undefined;
    // "To the UK from Norway", and "I'm in Leeds, UK" is all where they are.
    const isLeft = isFrom && last !== undefined && last.kind !== 'remote';
    const isStillHere = last?.isHere === true && !isAfterOr && isWithin(last, place, towns);
    const isHere = here.isHere || isLeft || isStillHere;
    const isMaybeHere = here.isMaybeHere || last?.isMaybeHere === true;
    here = nowhere;
    found.push({ ...place, town, isFrom: isFrom || isHere, isHere, isMaybeHere });
    Object.assign(around, { isAfterIn: false, isBeside: true, isAfterOr: false });
  };

  const say = (...some: readonly string[]) => {
    here = nowhere;
    words.push(...some);
    Object.assign(around, { isAfterIn: false, isBeside: false, isAfterOr: false });
  };

  for (let at = 0; at < tokens.length;) {
    const token = tokens[at] ?? '';
    const [before = '', next = ''] = [tokens[at - 1], tokens[at + 1]];
    const isFrom = /^from$/i.test(token);
    const start = isFrom ? at + 1 : at;
    if (isFrom) here = hereAt(tokens, at);
    const place = placeAt(tokens, start, around, towns) ?? countryAfterTown(tokens, start, towns);
    const isState = place !== undefined && isStateAt(tokens, at, around);
    let long = 1;
    if (OUT.test(token) || (/^but$/i.test(token) && ANYWHERE.test(before))) {
      isOut = true;
      isAfterOut = false;
      say(token);
    } else if (JOINS.test(token) && !isState) {
      if (around.isBeside) around.isAfterOr = true;
      else if (!around.isAfterIn) words.push(token);
    } else if (BEFORE_ONE.test(token) && !isState) {
      // "Outside London, in the UK" is in the UK.
      if (isAfterOut && !JOINS.test(before)) isOut = false;
      here = hereAt(tokens, at);
      around.isAfterIn = true;
    } else if (isFrom && ANYWHERE.test(next) && BEFORE_ONE.test(tokens[at + 2] ?? '')) {
      long = 2;
    } else if (ANYWHERE.test(token) && BEFORE_ONE.test(next)) {
      // "Anywhere in the UK" is the UK.
    } else if (/^remote$/i.test(token)) {
      const isRuledOut = isOut && !isAfterOut;
      isOut = false;
      if (isRuledOut || isRemoteAWord) say(token);
      else add({ name: 'remote', kind: 'remote', countries: [] });
    } else if (place !== undefined) {
      long = place.long + (isFrom ? 1 : 0);
      if (isOut) {
        say(...tokens.slice(at, at + long).filter((word) => word !== BREAK));
        isAfterOut = true;
      } else add(place, isFrom);
    } else if (token === READ) {
      // What's ruled out is what was read, "without sponsorship in the UK", and so is what's in it.
      isOut = false;
      say();
    } else if (
      /^(?:area|region)$/i.test(token) &&
      around.isBeside &&
      !isEdge(before) &&
      isEdge(tokens[at + 1])
    ) {
      // "The London area" is London, but "London area manager" isn't.
    } else if (token !== BREAK) {
      if (/^to$/i.test(token) && around.isBeside) leave(found);
      isOut &&= STILL_OUT.test(token);
      say(token);
    }
    at += long;
  }

  const others = found.filter(({ isHere }) => !isHere).flatMap(({ town }) => town);
  return { ...asked(found, towns), words: [...words, ...others] };
}
