import { commonRuns } from '../questions/shared-phrases';
import { runsOf, saidBack, wordsOf, writtenRuns } from '../questions/phrase-words';
import type { Example } from './examples';
import { stemOf, stemsOf } from './kept';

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

/** The words in a row that make a stretch of what they gave, or of the question, theirs to say. */
const THEIRS = 3;

export interface Beside {
  /** The examples their AI was shown. */
  examples?: readonly Example[];
  /** Other answers: on this form, or sent before. */
  answers?: readonly string[];
  /** What the person gave, whose words are for any answer to use. */
  given: string;
  /** The question, whose words are too, as it's asked or as an answer says it back. */
  asked?: string;
}

/**
 * A text's words by their stems, as one line to look in, with a space at each end. A number's one
 * word, however it's written: "1,400" is "1400".
 */
const stemmed = (text: string) =>
  ` ${wordsOf(text.replace(/(?<=\d),(?=\d{3})/gu, ''))
    .map(stemOf)
    .join(' ')} `;

/** A run without the stretches of it in `theirs`: what's left on each side of them. */
function besides(run: readonly string[], theirs: ReadonlySet<string>): string[][] {
  const isTheirs = run.map((_, at) =>
    [0, 1, 2].some((back) => {
      const from = at - back;
      return from >= 0 && theirs.has(run.slice(from, from + THEIRS).join(' '));
    }),
  );
  return run.reduce<string[][]>(
    (left, word, at) =>
      isTheirs[at] === true
        ? [...left, []]
        : [...left.slice(0, -1), [...(left.at(-1) ?? []), word]],
    [[]],
  );
}

/**
 * The phrases an answer shares with an example or another answer, and what an example's own story
 * is about, that the person never gave: each once, as the answer's words run. A phrase that's partly
 * theirs is held to the rest of it.
 */
export function echoesIn(answer: string, beside: Beside): string[] {
  const { examples = [], answers = [], given, asked = '' } = beside;
  const words = wordsOf(answer);
  const gave = new Set([
    ...writtenRuns(wordsOf(given), THEIRS),
    ...runsOf(saidBack(asked), THEIRS),
  ]);
  // One that only joins a sentence up ("it was a") is in nearly anything they write, so it doesn't
  // split a phrase that's copied; but one they gave nearly all of is theirs, whatever it says.
  const theirs = new Set([...gave].filter((run) => stemsOf(run).size > 0));
  const isTheirs = (run: readonly string[], fewest: number) =>
    besides(run, gave).every((left) => left.length < fewest && stemsOf(left.join(' ')).size === 0);
  const shared = (other: string, fewest: number) =>
    commonRuns(words, wordsOf(other), fewest)
      .flatMap((run) => besides(run, theirs))
      .filter((run) => run.length >= fewest && !isTheirs(run, fewest))
      .map((run) => run.join(' '));
  const saysMuch = (run: string) => run.split(' ').length >= LONG || stemsOf(run).size >= 2;
  const said = stemmed(answer);
  const known = stemmed(`${given}\n${asked}`);
  // "PRs" is too short for its ending to come off.
  const has = (text: string, ways: readonly string[]) =>
    ways.some((one) => [one, `${one}s`].some((form) => text.includes(stemmed(form))));
  const about = examples
    .flatMap((example) => example.about)
    .map((one) => [one].flat())
    .filter((ways) => has(said, ways) && !has(known, ways))
    .flatMap(([one]) => one ?? []);
  return [
    ...new Set([
      ...examples.flatMap((example) => shared(example.words, OF_AN_EXAMPLE)),
      ...answers.flatMap((other) => shared(other, OF_ANOTHER).filter(saysMuch)),
      ...about,
    ]),
  ];
}
