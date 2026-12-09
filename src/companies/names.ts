import { companyKey, isLegalForm } from '../jobs/match';

/*
 * Where a company's name is in someone's words, as code finds it with no AI (SPEC 4.14's company
 * names: "where it names the company being applied to is marked … code checks for leftover names
 * of other companies the person is applying to, unless the name is in their own work history").
 */

/** A company named in their words: where, and the name as it was given to look for. */
export interface Named {
  start: number;
  end: number;
  name: string;
}

/** A word of their words: where it is, as names are compared, and whether it starts a name. */
interface Word {
  start: number;
  end: number;
  plain: string;
  capital: boolean;
}

/** The most words a company's name runs to, as their words write it. */
const MOST_WORDS = 6;

/** A name shorter than this, once plain, is too short to tell from other words. */
const SHORTEST = 2;

/**
 * What may stand between two words of one name as their words write it: spaces, a hyphen or an
 * apostrophe, or a dot with no space ("monday.com"). Never a full stop and a space, nor a line
 * break, so "the Pier. Cafe owners" never names Pier Cafe.
 */
const WITHIN = /^(?:[ \t\u00a0]+|[ \t\u00a0]*[-‐–'’][ \t\u00a0]*|\.)$/u;

/** What may stand between a name and its legal form: spaces and a comma, as "Pier Cafe, Inc". */
const BEFORE_FORM = /^[ \t\u00a0]*,?[ \t\u00a0]*$/u;

/** A name as it's compared: "Harbour Ferries Ltd", "harbour-ferries" and "HarbourFerries" agree. */
const keyOf = (name: string) => companyKey(name).replaceAll(' ', '');

/** Each word of their words, letters and digits, with "&" as "and", as `companyKey` reads it. */
const wordsOf = (words: string): Word[] =>
  [...words.matchAll(/[\p{L}\p{N}]+|&/gu)].map(({ 0: found, index: start }) => ({
    start,
    end: start + found.length,
    plain: found === '&' ? 'and' : found.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase(),
    capital: /^[\p{Lu}\p{N}]/u.test(found),
  }));

/** What joins two words into one with nothing else between them: "Smith-Jones", "O’Neill". */
const JOINER = /^[-‐–'’.]$/u;

/** Whether only a joiner stands between two words of theirs, so the two are one word. */
const joinedTo = (words: string, before: Word | undefined, after: Word | undefined): boolean =>
  before !== undefined && after !== undefined && JOINER.test(words.slice(before.end, after.start));

/** Whether word `last` runs on into the next, as "Co" into "Co-op", but for an "’s" after it. */
const runsOn = (words: string, list: readonly Word[], last: number): boolean => {
  const end = list[last];
  const next = list[last + 1];
  const possessive =
    end !== undefined && next?.plain === 's' && /^['’]$/u.test(words.slice(end.end, next.start));
  return joinedTo(words, end, next) && !possessive;
};

/**
 * The last word of a name found, with the legal form their words write after it ("Ltd", ", Inc."),
 * so the whole name is marked: never a word that only looks like one ("as", "se"), nor one after
 * the sentence ends, nor one that runs on into the next word ("Co-op").
 */
const withLegalForm = (words: string, list: readonly Word[], last: number): number => {
  const word = list[last];
  const next = list[last + 1];
  return word !== undefined &&
    next?.capital === true &&
    isLegalForm(next.plain) &&
    BEFORE_FORM.test(words.slice(word.end, next.start)) &&
    !runsOn(words, list, last + 1)
    ? withLegalForm(words, list, last + 1)
    : last;
};

/**
 * Whether a name found from word `at` to word `last` is part of a longer word: "Jones" of
 * "Smith-Jones", "Neill Ferries" of "O’Neill Ferries". The "’s" after a name is
 * no part of it.
 */
const inWord = (words: string, list: readonly Word[], at: number, last: number): boolean =>
  joinedTo(words, list[at - 1], list[at]) || runsOn(words, list, last);

/** The longest of the names whose first word is word `at`, within a sentence, to its last word. */
function longestAt(
  words: string,
  list: readonly Word[],
  keys: ReadonlyMap<string, string>,
  at: number,
): { name: string; last: number } | undefined {
  if (list[at]?.capital !== true) return undefined;
  let joined = '';
  let longest: { name: string; last: number } | undefined;
  for (const [count, word] of list.slice(at, at + MOST_WORDS).entries()) {
    const before = list[at + count - 1];
    if (count > 0 && before !== undefined && !WITHIN.test(words.slice(before.end, word.start))) {
      break;
    }
    joined += word.plain;
    const name = keys.get(joined);
    if (name !== undefined) longest = { name, last: at + count };
  }
  return longest;
}

/**
 * Where their words name any of these companies, in order. A name is found however it's written
 * apart ("Harbour Ferries", "Harbour-Ferries", a board's "harbourferries") within a sentence,
 * without its "Ltd", and with "’s" or its legal form after it, but only as whole words that start
 * with a capital, as a company's name is written: "a square peg" never names Square. Where two
 * names could be found at one place, the longer is, and where two names are the same, the first
 * given is.
 */
export function namedIn(words: string, names: readonly string[]): Named[] {
  const keys = new Map<string, string>();
  for (const name of names) {
    const key = keyOf(name);
    if (key.length >= SHORTEST && !keys.has(key)) keys.set(key, name);
  }
  const list = wordsOf(words);
  const found: Named[] = [];
  let at = 0;
  while (at < list.length) {
    const longest = longestAt(words, list, keys, at);
    const last = longest === undefined ? undefined : withLegalForm(words, list, longest.last);
    const first = list[at];
    const end = last === undefined ? undefined : list[last];
    if (
      longest === undefined ||
      last === undefined ||
      first === undefined ||
      end === undefined ||
      inWord(words, list, at, last)
    ) {
      at += 1;
      continue;
    }
    found.push({ start: first.start, end: end.end, name: longest.name });
    at = last + 1;
  }
  return found;
}

/** Whether two names are the same company's: "Harbour Ferries Ltd" is "harbour-ferries". */
export const sameCompany = (one: string, other: string): boolean => keyOf(one) === keyOf(other);

/** These names, each company once, the first of each as it was given. */
export function companiesIn(names: readonly string[]): string[] {
  const keys = new Set<string>();
  return names.filter((name) => {
    const key = keyOf(name);
    if (key.length < SHORTEST || keys.has(key)) return false;
    keys.add(key);
    return true;
  });
}

/**
 * The other companies they're applying to that their words still name: never the company these
 * words are for, by any name it goes by, nor one they've worked at (their own work history, where
 * its name is theirs to use). Each is said once, as it was given, in the order their words name
 * them.
 */
export function leftoverIn(
  words: string,
  {
    company = [],
    applying,
    worked,
  }: { company?: readonly string[]; applying: readonly string[]; worked: readonly string[] },
): string[] {
  const own = [...company, ...worked];
  const theirs = new Set(own.map(keyOf));
  return companiesIn(
    namedIn(words, [...own, ...applying])
      .map(({ name }) => name)
      .filter((name) => !theirs.has(keyOf(name))),
  );
}
