import { namesState } from '../../bank/states';
import { plainWords } from '../../engine/fit';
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
  STOP,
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

/**
 * A sentence's words. A dash or a bar by itself is a break, and a semicolon or the end of a sentence
 * a `STOP`, but not the dot of "St. Louis". The end of a line is `READ`.
 */
const tokensOf = (sentence: string): string[] =>
  (
    sentence
      .replace(/(?<=\p{L}{3}|\p{Lu}{2}|[\d%])[.!?]+(?=\s)/gu, ' ;')
      // "US/UK citizen" is one of each.
      .replace(
        /([^\s/]+)\s*\/(?=\s*(?:[^\s/]+\s*\/\s*){0,3}[^\s/]+\s+(?:citizen|passport))/gi,
        (typed, name: string) => (placeNamed(name) ? `${name} citizen, ` : typed),
      )
      .match(/\n|[,;/|]|[^\s,;/|()[\]]+/g) ?? []
  )
    .map((token) => token.replace(ENDS, ''))
    .map((token) =>
      token === READ || token === STOP || /[\p{L}\p{N}&]/u.test(token) ? token : BREAK,
    );

/** What rules out the place after it. "But" does so only after "anywhere". */
const OUT =
  /^(?:no|not|non|never|without|outside|except|excepting|excluding|excl|besides|beyond|avoid|avoiding|minus|than|apart|aside|cannot|\p{L}+n['’]t|(?:do|does|did|ca|wo|is|are|have|would|should)nt)$/iu;
const ANYWHERE = /^(?:any|some|every)where$/i;
/** Words between what rules a place out and the place: "not in the UK", "don't want to work in the US". */
const STILL_OUT =
  /^(?:the|an?|any|from|for|of|to|at|be|is|are|based|located|live|living|work|working|want|need|show|me|looking|searching|interested|open|fully|jobs?|roles?)$/i;

const AND_OUT = /^(?:live|living|work|working|based|located)$/i;
/** What someone's a citizen of isn't where they look: "UK citizen", "with an EU passport". */
const PAPERS = /^(?:citizen(?:s|ship)?|passports?)$/i;
/** The same said first, and where they live: "a citizen of Norway", "a resident of Leeds". */
const PAPERS_OF = /^(?:citizen(?:s|ship)?|passports?|nationals?|residents?)$/i;
const OF = /^(?:of|from)$/i;
/** Words before a place that leave it beside the one before it: "Kiel or maybe Leeds". */
const MAYBE = /^(?:maybe|perhaps|possibly|also|even|ideally|preferably)$/i;
/** A word after a town that's only the town: "the Leeds area", "Boston metro area". */
const AREA = /^(?:area|region|metro|metropolitan)$/i;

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
  Around & {
    isFrom: boolean;
    /** Whether it's where they are, or are leaving: "I live in Norway", "from Norway to Leeds". */
    isHere: boolean;
    /** Whether that's so if another place is named: "I'm a cook in Leeds, looking for one in Kiel". */
    isMaybeHere: boolean;
    /** Whether they're a citizen of it. */
    isPapers: boolean;
    /** The words of a town before it that no listed job is in. */
    town: readonly string[];
  };

/** A word for looking, which is no part of a country's name: "a citizen of Norway looking in Kiel". */
const LOOKING =
  '(?:jobs?|roles?|work|working|looking|searching|seeking|interested|open|wanting)(?: |$)';
/** Someone by their papers, with what they're of: "UK citizen", "citizen of the United Kingdom". */
const CITIZEN = String.raw`(?:^| )(?:citizen|national|holder)s?(?: of (?:the )?[^\s,;]+(?: (?!${LOOKING})[^\s,;]+)?)?`;
/**
 * The words before "in" or "from" where it's where they are, and where it could be. "Living" by itself
 * says so at the start of what they say, or of a citizen, but not in "interested in living in Kiel".
 * A "UK citizen from Leeds" could be there, but "jobs for UK citizens in Leeds" are.
 */
const HERE = new RegExp(
  String.raw`(?:(?:^| )i(?:['’]?m| am| live)(?: (?:currently|now|originally|based|living|located))*|(?:^|[,;] |(?<!ing )and |currently |now )(?:living|residing)|${CITIZEN}(?: ,)? (?:(?:(?:currently|now) )?(?:living|residing|based|located)|currently|now))$`,
  'i',
);
const MAYBE_HERE = new RegExp(
  String.raw`${CITIZEN.replace('s?', '')}$|(?:^| )i(?:['’]?m| am) an?(?: (?!.*(?<!\p{L})(?:jobs?|roles?|work|positions?|openings?|(?:intern|apprentice|trainee)ships?|open|looking|searching|seeking|hunting|hoping|applying|considering|interested|want(?:ing)?|after|for|to)(?!\p{L}))[^,;]+)?$`,
  'iu',
);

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
  /** Whether the place is what the one before it is in: the "UK" of "Leeds, UK". */
  const isInOneBefore = (at: number) => {
    const [before, place] = [found[at - 1], found[at]];
    return before && place && !place.isAfterOr && isWithin(before, place, towns);
  };
  /** Whether it's one of several, each with what it's in: "from Norway or from Leeds, UK". */
  const isInList = (at: number) => {
    let [start, end] = [at, at + 1];
    while (isInOneBefore(start)) start -= 1;
    while (isInOneBefore(end)) end += 1;
    const next = found[end];
    const isLast = found[start]?.isBeside === true && found[start - 1]?.kind !== 'remote';
    return isLast || (next?.isBeside === true && next.kind !== 'remote' && !next.isPapers);
  };
  /** Whether a "from" says where they are, or would work from, and not where the jobs are. */
  const isHome = (place: Joined, at: number) => place.isFrom && (place.isHere || !isInList(at));
  // The country of "Georgia, USA" is the US's, by the last of what's in one another.
  const homes = found.filter(
    (place, at) => isHome(place, at) && !isInOneBefore(at + 1) && countryOf(place) !== undefined,
  );
  // A UK citizen living in Norway works from Norway.
  const home = homes.find(({ isPapers }) => !isPapers) ?? homes[0];
  // "Atlanta, Georgia" is in the US, by the jobs in Atlanta, but "in the US, I'm in Lebanon" isn't.
  const homeAt = home?.isBeside === true ? found.indexOf(home) : -1;
  const before = isInOneBefore(homeAt) ? found[homeAt - 1] : undefined;
  const town = before?.isFrom === true ? before : undefined;
  // Georgia is a state by its own name too: a US citizen living there is in the US.
  const said =
    home && namesState(home.name)
      ? found.filter(({ kind }) => kind === 'country').map((one) => countryOf(one)?.code)
      : [];
  const inBoth = home?.countries.find(
    (code) => town?.countries.includes(code) === true || said.includes(code),
  );
  const from = home && (inBoth ?? countryOf(home)?.code);
  // Where they are is where they look only if no other place is named.
  const isElsewhere = found.some(({ kind, isHere }) => kind !== 'remote' && !isHere);
  // "UK citizen, remote" works from the UK, but a UK citizen in Leeds, or looking there, is there.
  const isBesidesPapers = found.some(({ kind, isPapers }) => kind !== 'remote' && !isPapers);
  const isFromOne =
    isRemote && !isRemoteAPlace && from !== undefined && !(isBesidesPapers && home?.isPapers);
  const where = whereOf(
    found.filter(
      (place, at) =>
        (place.kind !== 'remote' || isRemoteAPlace) &&
        !(isFromOne && isHome(place, at)) &&
        !(isElsewhere && place.isHere) &&
        !(isBesidesPapers && place.isPapers),
    ),
    towns,
  );
  return {
    ...(where !== '' && { where }),
    isRemote: isRemote && !isRemoteAPlace,
    ...(isFromOne && { from }),
  };
}

/** Whether a place after the word there is where they are, "I'm currently in Norway", or could be. */
function hereAt(tokens: readonly string[], at: number) {
  const before = tokens.slice(0, at).filter((word) => word !== READ);
  const said = before.join(' ');
  return { isHere: HERE.test(said), isMaybeHere: MAYBE_HERE.test(said), isPapers: false };
}

/** At "to", the places a "from" started are the ones they're leaving: "from Leeds, UK to Norway". */
function leave(found: readonly Joined[]): void {
  const left = found.findLastIndex(
    ({ isFrom, isBeside }, at) => isFrom && !(isBeside && found[at - 1]?.isFrom === true),
  );
  const places = left < 0 ? [] : found.slice(left);
  if (!places.slice(1).every(({ isBeside }) => isBeside)) return;
  for (const one of places) one.isHere = true;
}

const IN: Around = { isAfterIn: true, isBeside: false, isAfterOr: false };

/** The countries joined to one they're a citizen of are too: "US, UK and EU citizen". */
function countPapers(found: readonly Joined[]): void {
  const start = found.findLastIndex(({ isBeside }) => !isBeside);
  const other = found.findLastIndex(({ kind }) => kind === 'town' || kind === 'remote');
  const joined = found.slice(Math.max(start, other + 1));
  // "Jobs in Kiel or Norway and UK citizen" is where they look, and then who they are.
  if (joined.some(({ isAfterIn, isAfterOr }) => isAfterIn || isAfterOr)) return;
  for (const one of joined) Object.assign(one, { isHere: true, isFrom: true, isPapers: true });
}

/**
 * Finds the places in a sentence. "Remote" is one where an "or" joins it to another: "Berlin or
 * remote". It's only a word where `isRemoteAWord`. The end of a line stands for words that are
 * already read, so what's before and after one is no single name.
 */
export function placesIn(sentence: string, towns: Towns, isRemoteAWord = false): Placed {
  const tokens = tokensOf(sentence);
  towns.readAhead(plainWords(sentence));
  const found: Joined[] = [];
  const words: string[] = [];
  const around: Around = { isAfterIn: false, isBeside: false, isAfterOr: false };
  /**
   * Whether the places there are ruled out. "Where" can't leave one out, so it stays a word, and so
   * do those it's joined to: "not in Germany or France".
   */
  let isOut = false;
  let isAfterOut = false;
  const nowhere = { isHere: false, isMaybeHere: false, isPapers: false };
  let here = nowhere;
  /** Whether the place there is one they're "a citizen of", or "a resident of". */
  let isOfPapers = false;
  let isResident = false;
  /** Whether they say where they look, or "remote", before who they are: "Kiel jobs, I'm a cook". */
  let isNamedFirst = false;
  const add = (
    { name, kind, countries, town = [] }: Place & { town?: readonly string[] },
    isFrom = false,
  ) => {
    const { isAfterIn, isBeside, isAfterOr } = around;
    const last = isBeside ? found.at(-1) : undefined;
    if (!isBeside) {
      for (const one of found)
        if (one.isMaybeHere) Object.assign(one, { isHere: true, isFrom: true });
    }
    const place = { name, kind, countries, isAfterIn, isBeside, isAfterOr };
    // "To the UK from Norway", but "from the UK or from Norway" is either, unless they're there.
    const isEither = (isAfterOr || last?.isFrom === true) && last?.isHere === false;
    const isLeft = isFrom && last !== undefined && last.kind !== 'remote' && !isEither;
    // "I'm in Leeds, UK" and "from Leeds, UK" are one place each.
    const isIn = last !== undefined && !isAfterOr && isWithin(last, place, towns);
    const isStillHere = isIn && last.isHere;
    const isSecond = here.isMaybeHere && isNamedFirst;
    const isHere = (here.isHere && kind !== 'remote') || isLeft || isStillHere || isSecond;
    const isMaybeHere = here.isMaybeHere || last?.isMaybeHere === true;
    const { isPapers } = here;
    here = nowhere;
    found.push({
      ...place,
      town,
      isFrom: isFrom || isHere || (isIn && last.isFrom),
      isHere,
      isMaybeHere,
      isPapers,
    });
    Object.assign(around, { isAfterIn: false, isBeside: true, isAfterOr: false });
  };

  const placeOf = (at: number) =>
    BEFORE_ONE.test(tokens[at] ?? '')
      ? undefined
      : (placeAt(tokens, at, IN, towns) ?? countryAfterTown(tokens, at, towns));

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
    const place =
      placeAt(tokens, start, around, towns) ??
      (isFrom || around.isAfterIn ? countryAfterTown(tokens, start, towns) : undefined);
    const isState = place !== undefined && isStateAt(tokens, at, around);
    let long = 1;
    if (OUT.test(token) || (/^but$/i.test(token) && ANYWHERE.test(before))) {
      isOut = true;
      isAfterOut = false;
      say(token);
    } else if (JOINS.test(token) && !isState) {
      if (around.isBeside) {
        around.isAfterOr = true;
        // "Living in Leeds or Kiel" is in either, unless another place is named.
        const own = found.filter(({ kind, isPapers }) => kind !== 'remote' && !isPapers);
        const lastOwn = own.at(-1) === found.at(-1) ? own.at(-1) : undefined;
        if (/^or$/i.test(token) && !isOfPapers && lastOwn?.isHere === true) {
          // Said last, "jobs in Kiel, I'm in Leeds or Bergen", both are where they are.
          if (own.some(({ isHere }) => !isHere)) here = { ...nowhere, isHere: true };
          else for (const one of own) Object.assign(one, { isHere: false, isMaybeHere: true });
        }
      } else if (!around.isAfterIn) words.push(token);
      // "Not working and looking for jobs in Kiel", but not "don't want to live and work in Kiel".
      const isStillOut = isAfterOut || BEFORE_ONE.test(next) || AND_OUT.test(next);
      if (/^and$/i.test(token) && !isStillOut) isOut = false;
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
      // "I live in Leeds and want remote work", with or without the words between.
      if (/^(?:and|&)$/i.test(before) && found.at(-1)?.isHere === true) around.isAfterOr = false;
      if (isRuledOut || isRemoteAWord) say(token);
      else add({ name: 'remote', kind: 'remote', countries: [] });
    } else if (PAPERS_OF.test(token) && OF.test(next) && placeOf(at + 2) !== undefined) {
      isOfPapers = true;
      isResident = /^residents?$/i.test(token);
      around.isAfterIn = true;
      long = 2;
    } else if (place !== undefined) {
      long = place.long + (isFrom ? 1 : 0);
      const [after = '', later = ''] = tokens.slice(at + long);
      // "Kiel citizen of Norway" and "Kiel passport from Norway", but "a US citizen from Boston".
      const isOfNext = OF.test(later) && !/^citizens? from$/i.test(`${after} ${later}`);
      const isBefore = PAPERS.test(after) && !isOfNext;
      const isPapers = isBefore || isOfPapers;
      // "A citizen of Norway and Sweden", "of Leeds, UK" or "of Leeds in the UK", but not "of Norway
      // and in Leeds".
      const other = placeOf(at + long + 1);
      isOfPapers &&=
        other !== undefined &&
        (JOINS.test(after) ||
          ((after === BREAK || /^in$/i.test(after)) && isWithin(place, other, towns)));
      if (isPapers) {
        isNamedFirst = found.some(({ isHere }) => !isHere);
        here = { isHere: true, isMaybeHere: false, isPapers: isBefore || !isResident };
        if (isBefore && around.isAfterOr) countPapers(found);
        around.isAfterOr = false;
      }
      if (isOut) {
        say(...tokens.slice(at, at + long).filter((word) => word !== BREAK));
        isAfterOut = true;
      } else add(place, isFrom);
      if (isBefore) long += /^holders?$/i.test(later) ? 2 : 1;
      if (isPapers && !isOfPapers) {
        // "UK citizen and remote" isn't the UK or remote, and "not a US citizen, Kiel" is in Kiel.
        around.isBeside = false;
        isOut = false;
      }
    } else if (token === READ || (token === STOP && !JOINS.test(next))) {
      // What's ruled out is what was read, "without sponsorship in the UK", and so is what's in it.
      isOut = false;
      say();
    } else if (MAYBE.test(token)) {
      isOut = false;
      words.push(token);
    } else if (
      AREA.test(token) &&
      around.isBeside &&
      !isEdge(before) &&
      (isEdge(tokens[at + 1]) || JOINS.test(next) || AREA.test(next))
    ) {
      // "The London area" is London, but "London area manager" isn't.
    } else if (token === BREAK || token === STOP) {
      // "Not working, looking for jobs in Kiel" is in Kiel.
      if (!isAfterOut && !OUT.test(before)) isOut = false;
    } else {
      if (/^i(?:['’]?m)?$/i.test(token)) {
        isNamedFirst = found.some(({ isHere }) => !isHere);
      }
      if (/^to$/i.test(token) && around.isBeside) leave(found);
      isOut &&= (isAfterOut ? /^the$/i : STILL_OUT).test(token);
      say(token);
    }
    at += long;
  }

  const others = found.filter(({ isHere }) => !isHere).flatMap(({ town }) => town);
  return { ...asked(found, towns), words: [...words, ...others] };
}
