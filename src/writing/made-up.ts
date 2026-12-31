import { figuresIn, numbersIn } from '../questions/facts';
import { withoutPointingBack, withoutSizes } from './figures';
import { claimsOf } from './claims';
import { namesBeyond } from './given';
import { shareOf, stemOf } from './kept';
import {
  any,
  curled,
  DONE,
  DOING,
  HE_OR_SHE,
  NOT_ALL_WELL,
  PEOPLE,
  RESULTS,
  SAME_TIME,
  THOUGHTS,
  TIME,
  USED,
  type Group,
} from './made-up-words';
import { sentencesOf } from './tell-tales';

/*
 * What a draft says happened that they never gave (SPEC 2.4, 4.14: "Only from them"). Their AI may
 * add a reason, a feeling or an opinion, and those are marked for them to read; what happened,
 * where, who with, how long it took and how it ended is theirs alone, and code holds a draft to it.
 *
 * Code can't know that a sentence is so. It knows what an AI adds: someone else, a call or an email,
 * a late night, a check, praise at the end. A draft with a word of one is held to what they gave
 * having a word of it too. An answer in another language is held to its numbers and its names.
 */

export type MadeUpKind =
  | 'a number'
  | 'a name'
  | 'a person'
  | 'he or she'
  | 'something done'
  | 'a length of time'
  | 'a result'
  | 'a bigger part'
  | 'a better ending'
  | 'their product';

export interface MadeUp {
  what: MadeUpKind;
  /** The words that say it, as the draft does. */
  words: string;
}

export interface Given {
  /** What they tapped, typed or said for this answer, all of it. */
  told: string;
  /** How it ended, as they gave it, where the draft tells a story. */
  ending?: string;
  /** What else is known: their resume, the question, the job. It accounts for names and numbers. */
  known?: string;
  /** The company applied to. */
  company?: string;
  /** Their words with their sums of money as they told them, which a draft may say by size. */
  sums?: string;
  /** Whether the draft is in English. */
  isEnglish?: boolean;
}

/** Two of something, with no number in it. */
const TWO = any('twice|both|second|couple|pair|another');

/** What a draft says that nothing they gave accounts for, each kind of thing once. */
export function madeUpIn(answer: string, given: Given): MadeUp[] {
  const { known = '', company = '', isEnglish = true, sums = '' } = given;
  const text = curled(answer);
  const told = curled(given.told);
  const all = [told, curled(known), company].join('\n');
  const numbers = numbersIn(all);
  // Said some other way: "twice", "both of them", "a second table".
  if (TWO.test(all)) numbers.add('2');
  const found: MadeUp[] = [
    // "One" is too common a word to be a claim ("one night").
    ...figuresIn(withoutPointingBack(withoutSizes(text, sums)))
      .filter(({ value }) => value !== '1' && !numbers.has(value))
      .map(({ said }) => ({ what: 'a number' as const, words: said })),
    ...namesBeyond(text, all).map((words) => ({ what: 'a name' as const, words })),
  ];
  if (!isEnglish) return found;
  const happened = text.replace(THOUGHTS, ' ');
  const hold = (what: MadeUpKind, words: string, groups: readonly Group[]) => {
    for (const [said, from = said] of groups) {
      const one = said.exec(words)?.[0];
      if (one !== undefined && !from.test(told)) found.push({ what, words: one });
    }
  };
  hold('a person', happened, PEOPLE);
  hold('he or she', text, HE_OR_SHE);
  hold('something done', happened, DONE);
  hold('a length of time', happened, timesIn(happened));
  hold('a result', happened, RESULTS);
  for (const { words } of sentencesOf(text)) {
    for (const claim of claimsOf(words, told)) found.push({ what: 'a bigger part', words: claim });
  }
  for (const words of toldAsMine(text, told)) found.push({ what: 'a bigger part', words });
  const better = betterEnding(text, curled(given.ending ?? ''));
  if (better !== undefined) found.push({ what: 'a better ending', words: better });
  const used = usedTheirs(text, told, company);
  if (used !== undefined) found.push({ what: 'their product', words: used });
  return found;
}

/** What a unit of time can come from: "every month" from "a monthly review". */
const saysUnit = (unit: string): string[] => [
  `${unit}s?`,
  ...(unit === 'day' ? ['daily'] : unit === 'year' ? ['annual(?:ly)?', 'yearly'] : [`${unit}ly`]),
];

/** The words said of "I", or of anyone else, each by its stem: up to the next one doing something. */
function saidOf(who: 'I' | 'we|they|he|she', text: string): Set<string> {
  const starts = new RegExp(`^(?:${who})(?!\\p{L})`, 'iu');
  const stems = sentencesOf(text).flatMap(({ words }) =>
    words
      .split(
        /(?<!\p{L})(?=(?:I|[Ww]e|[Tt]hey|[Hh]e|[Ss]he|[Ii]t(?= (?:was|is|had|got)))(?![\p{L}-]))/u,
      )
      .filter((part) => starts.test(part))
      .flatMap((part) => (part.match(/\p{L}+/gu) ?? []).slice(1).map(stemOf)),
  );
  return new Set(stems);
}

/** What they did with others, or others did, told as theirs alone: "I tested it" of "we tested it". */
function toldAsMine(text: string, told: string): string[] {
  const others = saidOf('we|they|he|she', told);
  const mine = saidOf('I', told);
  const done = [...text.matchAll(DOING)].filter(([, verb = '']) => {
    const stem = stemOf(verb);
    return others.has(stem) && !mine.has(stem);
  });
  return [...new Set(done.map(([words]) => words))];
}

/** Each length of time a text says, with what accounts for it: its own unit, one or many. */
const timesIn = (text: string): Group[] =>
  [...new Set([...text.matchAll(TIME)].map(([unit]) => unit.toLowerCase()))].map((unit) => [
    any(unit),
    SAME_TIME.find((same) => same.test(unit)) ?? any(...saysUnit(unit.replace(/s$/u, ''))),
  ]);

/**
 * The last of a draft where their story ended with something not right and the draft doesn't say
 * so: its last two sentences, as an ending is often told in two, where they have neither a word for
 * it nor most of the ending's own.
 */
function betterEnding(text: string, ending: string): string | undefined {
  if (!NOT_ALL_WELL.test(ending)) return undefined;
  const last = sentencesOf(text)
    .slice(-2)
    .map(({ words }) => words)
    .join(' ');
  return NOT_ALL_WELL.test(last) || shareOf(ending, last) > 0.5 ? undefined : last;
}

/** Where a draft says they've used, bought or followed what the company makes, and they never did. */
function usedTheirs(text: string, told: string, company: string): string | undefined {
  const theirs = company === '' ? /your \p{L}+/iu : any(escaped(company), String.raw`your \p{L}+`);
  const saying = (words: string) =>
    [...words.matchAll(USED)].map(([used]) => used).find((used) => theirs.test(used));
  return saying(told) === undefined ? saying(text) : undefined;
}

const escaped = (words: string) => curled(words).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
