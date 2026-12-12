import { claims, compared, within } from '../ai/backed';
import { keyOf, stem, type Term, wordsOf } from '../jobs/fit/asks';
import { CLAIMS, figuresIn, numbersIn } from '../questions/facts';
import type { Truth } from './truth';

/*
 * The traceability check (SPEC 2.4): a tailored line may rephrase, reorder and emphasize what's
 * true where it sits (`truthAt`), and add nothing. Each thing in it that isn't there is flagged,
 * with what it is, for the person to see; a flag never drops the line, as the check can be wrong
 * where the same thing is said two ways.
 */

/**
 * Something in a line that isn't in what's true where it sits: a figure; words it never says (a
 * name, a term the posting asks for, a qualification); a claim stronger than theirs; more than
 * what's there says, in words of its own (`more`); or any of those found only in a fact they
 * haven't confirmed, named with the fact.
 */
export type Flag =
  | { kind: 'figure' | 'unsaid' | 'stronger' | 'more'; what: string }
  | { kind: 'unconfirmed'; what: string; fact: string };

/** Words that make work bigger or more senior than it was: a claim where theirs never says so. */
const SIZES: readonly RegExp[] = [
  /\bsenior\b/i,
  /\bexpert(ise)?\b/i,
  /\benterprise\b/i,
  /\b(large[- ]scale|at scale)\b/i,
  /\b(global(ly)?|worldwide|international(ly)?)\b/i,
  /\bcomplex\b/i,
  /\b(mission[- ])?critical\b/i,
  /\bhigh[- ](traffic|volume|stakes)\b/i,
  /\baward[- ]winning\b/i,
  /\bworld[- ]class\b/i,
  /\b(significant|dramatic|substantial|massive)(ly)?\b/i,
  /\bstrategic(ally)?\b/i,
];

/** Qualifications: words they never say about themselves unless they hold one. */
const QUALIFICATIONS =
  /\b(bachelor|master|doctorate|ph\.?d|mba|degree|diploma|certified|licensed|chartered)\b/gi;

/**
 * Each sentence of a line, so a capital starting one isn't taken for a name. A colon or a
 * semicolon doesn't end one, as what follows it is often a name ("on one tool: Kubernetes").
 */
const sentencesOf = (line: string) => line.split(/(?<=[.!?])\s+|\n+/);

/**
 * The names in a sentence: each word with a capital past its first word, and its first word
 * only where it has a capital past its own first letter ("SQL", "TideLog"), as a capital starting
 * a sentence may be only the sentence's.
 */
function namesIn(sentence: string): string[] {
  const opening = (sentence.trim().split(' ')[0] ?? '').replace(
    /^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu,
    '',
  );
  return [...(/\p{Lu}/u.test(opening.slice(1)) ? [opening] : []), ...claims(sentence)];
}

/** What a line says that isn't there, each with the test that finds it in a fact. */
interface Missing {
  kind: 'figure' | 'unsaid' | 'stronger' | 'more';
  what: string;
  in: (fact: string) => boolean;
}

function figures(line: string, said: string): Missing[] {
  const given = numbersIn(said);
  // "One" stays, as too common a word to be a claim ("one of three planners").
  return figuresIn(line)
    .filter(({ value }) => value !== '1' && !given.has(value))
    .map(({ said: what, value }) => ({
      kind: 'figure',
      what,
      in: (fact) => numbersIn(fact).has(value),
    }));
}

/** Whether words are in a text as whole words, case aside. */
const holds = (text: string, words: string) => within(compared(text), compared(words));

/** How many other words may come between two of a term's words where theirs says it. */
const APART = 2;

/** Each line of some text (a line each), as its words' keys. */
const linesOf = (text: string) => text.split('\n').map((one) => keyOf(wordsOf(one)).split(' '));

/** Whether one of their lines, as its words' keys, has `words` in order, `APART` apart at most. */
function saysApart(lines: readonly string[][], words: readonly string[]): boolean {
  return lines.some((theirs) =>
    theirs.some((word, start) => {
      if (word !== words[0]) return false;
      let at = start;
      return words.slice(1).every((next) => {
        const found = theirs.slice(at + 1, at + 2 + APART).indexOf(next);
        at += 1 + found;
        return found >= 0;
      });
    }),
  );
}

function unsaid(line: string, said: string, terms: readonly Term[]): Missing[] {
  // A hyphen's parts apart, so "Kubernetes-based" names Kubernetes; and a name without the
  // ending a possessive or a contraction gives it, so "Northwind’s" is Northwind and "I’m" is I.
  const names = sentencesOf(line.replace(/(?<=\p{L})[-‐‑](?=\p{L})/gu, ' '))
    .flatMap(namesIn)
    .map((word) => word.replace(/['’](?:s|m|re|ve|ll|d)$/iu, ''))
    .filter((word) => !/\p{N}/u.test(word) && word !== 'I');
  const key = ` ${keyOf(wordsOf(line))} `;
  const lines = linesOf(said);
  const asked = terms
    .filter((term) => key.includes(` ${term.key} `) && !saysApart(lines, term.key.split(' ')))
    .map(({ shown, key: words }) => ({
      what: shown,
      in: (fact: string) => saysApart(linesOf(fact), words.split(' ')),
    }));
  const qualifications = [...line.matchAll(QUALIFICATIONS)].map(([words]) => words);
  const plain = (what: string) => ({ what, in: (fact: string) => holds(fact, what) });
  const missing = [...names.map(plain), ...asked, ...qualifications.map(plain)]
    .filter(({ what }) => !holds(said, what))
    .map((one) => ({ ...one, key: ` ${keyOf(wordsOf(one.what))} ` }));
  // One inside a longer one that's flagged is said by that one's flag: "AIS" in "AIS charts".
  return missing
    .filter(({ key }) => !missing.some((other) => other.key !== key && other.key.includes(key)))
    .map(({ what, in: inFact }) => ({ kind: 'unsaid', what, in: inFact }));
}

function stronger(line: string, said: string): Missing[] {
  return [...CLAIMS, ...SIZES].flatMap((claim) => {
    const what = claim.exec(line)?.[0];
    if (what === undefined || claim.test(said)) return [];
    return [{ kind: 'stronger' as const, what, in: (fact: string) => claim.test(fact) }];
  });
}

/** Words that say nothing of the work itself, left out of what's new in a line. */
const PLAIN = new Set(
  (
    'a an the and or but nor of to in on at for from by with into onto over under across ' +
    'through per as than then so it its they them their we our us my me you your this that ' +
    'these those who which what when where while each every all any some more most less also ' +
    'both up down out off about after before during within without via was were is are be ' +
    'been has have had too very well just only still now not no'
  ).split(' '),
);

/** A word's root, as lines are compared for what's new: a plural aside, its first four letters. */
const rootOf = (word: string) => stem(word).slice(0, 4);

/**
 * The words of some text that say something of the work: words of letters, not `PLAIN`, and not
 * a number in words ("one", "three"), which is the figures' to check.
 */
const workWords = (text: string) =>
  wordsOf(text).filter(
    (word) =>
      word.length >= 3 &&
      /^\p{L}[\p{L}'’-]*$/u.test(word) &&
      !PLAIN.has(word) &&
      figuresIn(word).length === 0,
  );

/** The roots of some text's work words. */
const rootsOf = (text: string) => new Set(workWords(text).map(rootOf));

/**
 * A line that says more than what's true where it sits, in words no other check catches
 * ("Planned delivery routes" under a job that only answered the phone): two or more of its work
 * words, and more than a third of them, share no root with a word there. Words already flagged
 * don't count again.
 */
function more(line: string, said: string, flagged: readonly string[]): Missing[] {
  const known = rootsOf(said);
  const taken = new Set(flagged.flatMap((what) => [...rootsOf(what)]));
  const words = workWords(line).filter((word) => !taken.has(rootOf(word)));
  const fresh = [
    ...new Map(
      words.filter((word) => !known.has(rootOf(word))).map((word) => [rootOf(word), word]),
    ).values(),
  ];
  if (fresh.length < 2 || fresh.length * 3 <= words.length) return [];
  return [
    {
      kind: 'more',
      what: fresh.join(', '),
      // Most of them in a fact: the line is drawn from it.
      in: (fact) => {
        const roots = rootsOf(fact);
        return fresh.filter((word) => roots.has(rootOf(word))).length * 2 >= fresh.length;
      },
    },
  ];
}

/**
 * What in a tailored line isn't in what's true where it sits (`truthAt`), each thing once, in
 * the order: figures, words never said, stronger claims, more than what's there says. `terms` are
 * the posting's, as a term it asks for is the likeliest thing to be added. Where a thing is only
 * in a fact they haven't confirmed, its flag names that fact, each fact once. None where the line
 * holds to what's true. Without `more`, words of its own aren't counted, for prose round a claim.
 */
export function flagsOf(
  line: string,
  truth: Truth,
  terms: readonly Term[] = [],
  { more: wordsOfItsOwn = true }: { more?: boolean } = {},
): Flag[] {
  const said = truth.said.join('\n');
  const seen = new Set<string>();
  const found = [...figures(line, said), ...unsaid(line, said, terms), ...stronger(line, said)];
  const missing = [
    ...found,
    ...(wordsOfItsOwn
      ? more(
          line,
          said,
          found.map(({ what }) => what),
        )
      : []),
  ];
  return missing.flatMap(({ kind, what, in: inFact }): Flag[] => {
    const key = compared(what);
    if (seen.has(key)) return [];
    seen.add(key);
    const fact = truth.unconfirmed.find(inFact);
    if (fact === undefined) return [{ kind, what }];
    // A fact is named once, however many things in the line come from it.
    if (seen.has(`fact ${fact}`)) return [];
    seen.add(`fact ${fact}`);
    return [{ kind: 'unconfirmed' as const, what, fact }];
  });
}
