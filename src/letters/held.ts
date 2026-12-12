import { compared } from '../ai/backed';
import type { Term } from '../jobs/fit/asks';
import { TO_SOMEONE } from '../research/hooks';
import { flagsOf, type Flag } from '../tailoring/traced';
import type { Truth } from '../tailoring/truth';
import { sentencesOf } from '../writing/tell-tales';

/*
 * A cover letter's paragraph held to what's true (SPEC 2.4): each sentence in which they speak of
 * themselves to what's true where the paragraph is from, and each other sentence, about the job
 * or the company, to the posting and all that's known. A figure, a name, a term the posting asks
 * for, a qualification or a stronger claim is flagged; not words of its own, as a letter's are
 * mostly the prose round what they did.
 */

/** "I", and its contractions: "I’m", "I’ve", "I’d", "I’ll". */
const I = /(?<![\p{L}\p{N}'’])I(?:['’](?:m|ve|d|ll))?(?![\p{L}\p{N}])/u;
/** Their other words for themselves, in lower case, so "US" isn't "us". */
const ME =
  /(?<![\p{L}\p{N}'’])(?:me|my|mine|myself|we|we['’](?:re|ve|d|ll)|us|our|ours)(?![\p{L}\p{N}'’])/u;

/** Whether a sentence has them speak of themselves: "I", "my", "we". */
export const ofThemselves = (sentence: string): boolean =>
  I.test(sentence) || ME.test(sentence.charAt(0).toLowerCase() + sentence.slice(1));

/** What a paragraph is held to. */
export interface Held {
  /** What's true for a sentence in which they speak of themselves, the job's names among it. */
  ofThem: (sentence: string) => Truth;
  /** The posting and all that's known, for what it says of the job or the company. */
  around: Truth;
  /** The posting's terms: one it asks for is the likeliest thing to be claimed. */
  terms: readonly Term[];
}

/** A flag's key, so each thing is flagged once in a paragraph and each fact named once. */
const keyOf = (flag: Flag): string =>
  flag.kind === 'unconfirmed' ? `fact ${flag.fact}` : compared(flag.what);

/**
 * What in a paragraph isn't true where it's held to (`Held`), each thing once, in order. The
 * posting's terms count only where they speak of themselves alone: "the short-notice change your
 * posting talks about" names what the job asks.
 */
export function flagsIn(words: string, held: Held): Flag[] {
  const seen = new Set<string>();
  return sentencesOf(words).flatMap(({ words: sentence }) => {
    const terms = TO_SOMEONE.test(sentence) ? [] : held.terms;
    const flags = ofThemselves(sentence)
      ? flagsOf(sentence, held.ofThem(sentence), terms, { more: false })
      : flagsOf(sentence, held.around, [], { more: false });
    return flags.filter((flag) => {
      const key = keyOf(flag);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  });
}

/**
 * A paragraph's flags that still stand in its words as they are now: one goes once what it's
 * about is out of them, as they've put it right.
 */
export const standing = (flags: readonly Flag[], words: string): Flag[] => {
  const now = compared(words);
  return flags.filter(({ what }) => now.includes(compared(what)));
};
