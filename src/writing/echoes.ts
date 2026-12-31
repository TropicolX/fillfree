import { commonRuns } from '../questions/shared-phrases';
import { wordsOf } from '../questions/phrase-words';
import type { Example } from './examples';
import { stemsOf } from './kept';

/*
 * What an answer says that somebody else's does (SPEC 4.14: "too close to an example or to another
 * answer of ours"): a phrase of an example their AI was shown, what such an example is about, or a
 * phrase of an answer that's already on this form or was sent before. Reading one is learning how
 * it's told; its words are its own.
 */

/** The words in a row that are an example's, whatever they say: none of its phrases is anyone's. */
const OF_AN_EXAMPLE = 4;
/** ... and another answer's, where two or more of them say something: people do repeat themselves. */
const OF_ANOTHER = 5;
/** ... or whatever they say, as nobody says this many alike by chance. */
const LONG = 8;

export interface Beside {
  /** The examples their AI was shown. */
  examples?: readonly Example[];
  /** Other answers: on this form, or sent before. */
  answers?: readonly string[];
  /** What the person gave and the question, whose words are for any answer to use. */
  given: string;
}

/** A text's words as one line to look in, with a space at each end. */
const line = (text: string) => ` ${wordsOf(text).join(' ')} `;

/** Whether a line has some words, or many of what they name: "discounts" for "discount". */
const has = (text: string, words: string) =>
  [' ', 's '].some((end) => text.includes(` ${words}${end}`));

/**
 * The phrases an answer shares with an example or another answer, and the words of an example's own
 * story, that the person never gave: each once, as the answer's words run.
 */
export function echoesIn(answer: string, { examples = [], answers = [], given }: Beside): string[] {
  const words = wordsOf(answer);
  const theirs = line(given);
  const shared = (other: string, fewest: number) =>
    commonRuns(words, wordsOf(other), fewest)
      .map((run) => run.join(' '))
      .filter((run) => !theirs.includes(` ${run} `));
  const saysMuch = (run: string) => run.split(' ').length >= LONG || stemsOf(run).size >= 2;
  const said = line(answer);
  const about = examples
    .flatMap((example) => example.about.map((one) => wordsOf(one).join(' ')))
    .filter((one) => has(said, one) && !has(theirs, one));
  return [
    ...new Set([
      ...examples.flatMap((example) => shared(example.words, OF_AN_EXAMPLE)),
      ...answers.flatMap((other) => shared(other, OF_ANOTHER).filter(saysMuch)),
      ...about,
    ]),
  ];
}
