import { claims, compared, within } from '../ai/backed';
import { keyOf, type Term, wordsOf } from '../jobs/fit/asks';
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
 * name, a term the posting asks for, a qualification); a claim stronger than theirs; or any of
 * those found only in a fact they haven't confirmed, named with the fact.
 */
export type Flag =
  | { kind: 'figure' | 'unsaid' | 'stronger'; what: string }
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
  kind: 'figure' | 'unsaid' | 'stronger';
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

function unsaid(line: string, said: string, terms: readonly Term[]): Missing[] {
  // A hyphen's parts apart, so "Kubernetes-based" names Kubernetes; and a name without the
  // ending a possessive or a contraction gives it, so "Northwind’s" is Northwind and "I’m" is I.
  const names = sentencesOf(line.replace(/(?<=\p{L})[-‐‑](?=\p{L})/gu, ' '))
    .flatMap(namesIn)
    .map((word) => word.replace(/['’](?:s|m|re|ve|ll|d)$/iu, ''))
    .filter((word) => !/\p{N}/u.test(word) && word !== 'I');
  const key = ` ${keyOf(wordsOf(line))} `;
  const theirs = ` ${keyOf(wordsOf(said))} `;
  const asked = terms
    .filter((term) => key.includes(` ${term.key} `) && !theirs.includes(` ${term.key} `))
    .map(({ shown }) => shown);
  const qualifications = [...line.matchAll(QUALIFICATIONS)].map(([words]) => words);
  return [...names, ...asked, ...qualifications]
    .filter((words) => !holds(said, words))
    .map((what) => ({ kind: 'unsaid', what, in: (fact) => holds(fact, what) }));
}

function stronger(line: string, said: string): Missing[] {
  return [...CLAIMS, ...SIZES].flatMap((claim) => {
    const what = claim.exec(line)?.[0];
    if (what === undefined || claim.test(said)) return [];
    return [{ kind: 'stronger' as const, what, in: (fact: string) => claim.test(fact) }];
  });
}

/**
 * What in a tailored line isn't in what's true where it sits (`truthAt`), each thing once, in
 * the order: figures, words never said, stronger claims. `terms` are the posting's, as a term it
 * asks for is the likeliest thing to be added. Where a thing is only in a fact they haven't
 * confirmed, its flag names that fact. None where the line holds to what's true.
 */
export function flagsOf(line: string, truth: Truth, terms: readonly Term[] = []): Flag[] {
  const said = truth.said.join('\n');
  const seen = new Set<string>();
  return [...figures(line, said), ...unsaid(line, said, terms), ...stronger(line, said)].flatMap(
    ({ kind, what, in: inFact }) => {
      const key = compared(what);
      if (seen.has(key)) return [];
      seen.add(key);
      const fact = truth.unconfirmed.find(inFact);
      return [fact === undefined ? { kind, what } : { kind: 'unconfirmed' as const, what, fact }];
    },
  );
}
