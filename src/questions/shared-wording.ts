import { z } from 'zod';
import type { Provider } from '../ai/provider';
import { runsOf, saidBack, wordsOf, writtenRuns } from './phrase-words';
import type { ToJudge } from './whose-writing';

/*
 * SPEC 4.14's blind judge of shared phrasing ("Tests"): the model that names whose
 * writing an answer is (`whose-writing.ts`) reads every answer code took to one question, one from
 * each person who has one, each under a letter, and lists the wording two or more of them share.
 * SPEC's pass mark: none found. Code's own check finds the runs of five words or more
 * (`shared-phrases.ts`); the judge is asked for wording two people writing on their own wouldn't
 * both reach for, however short. It isn't told whose answers they are, and the letters go round
 * from one question to the next.
 */

const LETTERS = ['A', 'B', 'C', 'D'] as const;

const Found = z.object({
  shared: z.array(
    z.object({
      wording: z.string(),
      in: z.array(z.object({ answer: z.enum(LETTERS), written: z.string() })),
    }),
  ),
});

const SHARED_SYSTEM = [
  'You read answers to one question on job applications, each by a different person, each under a letter. Find the phrases two or more of them share: the same words, or nearly the same, that two people writing on their own wouldn’t both reach for. A phrase is two words or more, never a single word. Leave out words the question itself uses, names they’d all write (the company’s, the role’s), and everyday phrases anyone writes (“I am”, “in the”).',
  'List each piece of shared wording once, as it’s written in one of them, with every answer it’s in: the answer’s letter, and the wording as that answer writes it, word for word. Where they share none, the list is empty.',
].join('\n\n');

/** Whether some text has `wording` in it, as whole words. */
const has = (text: string, wording: string) =>
  ` ${wordsOf(text).join(' ')} `.includes(` ${wordsOf(wording).join(' ')} `);

/** Two words alike: the same, or one of them the other with an ending ("team", "teams"). */
const alike = (one: string, other: string) =>
  one === other ||
  (Math.min(one.length, other.length) >= 3 && (one.startsWith(other) || other.startsWith(one)));

/**
 * Whether the judge's quote of an answer is the wording it found, as that answer writes it: a word
 * fewer than the wording at most, and every word of the wording alike to one of the quote's but
 * one, two of them at least ("small friendly teams", "small team"). A quote of one of its words,
 * or of other words of the answer, is no reading of it.
 */
function isQuoteOf(quote: string, wording: string, names: readonly string[]): boolean {
  const said = wordsOf(quote, names);
  const found = wordsOf(wording, names);
  if (said.length < Math.max(2, found.length - 1)) return false;
  const missing = found.filter((word) => !said.some((one) => alike(one, word))).length;
  return missing <= 1 && found.length - missing >= 2;
}

/**
 * Whether some wording in an answer has a phrase of fillfree's in it: two words in a row, neither
 * of them a name of `names`, nor in two words in a row that the question has, as asked or said
 * back, or that they gave fillfree themselves. So "the people at Practice Studio", from someone who
 * tapped "The people", has one word of fillfree's, "at", and a phrase is two words or more.
 */
function hasPhraseNotTheirs(wording: string, { asked, theirs }: ToJudge, names: readonly string[]) {
  const words = wordsOf(wording, names);
  const named = new Set(names.map((name) => wordsOf(name, names).join(' ')));
  const given = new Set([
    ...runsOf(saidBack(asked, names), 2),
    ...writtenRuns(wordsOf(theirs, names), 2),
  ]);
  const pairs = (at: number) => [words.slice(at - 1, at + 1), words.slice(at, at + 2)];
  const isGiven = words.map(
    (word, at) =>
      named.has(word.replace(/'s$/, '')) ||
      pairs(at).some((pair) => pair.length === 2 && given.has(pair.join(' '))),
  );
  return isGiven.some((one, at) => !one && isGiven[at + 1] === false);
}

/**
 * Wording the judge found in more than one person's answers to a question, but for wording with no
 * phrase of fillfree's in any of them, as in code's own check: the question's words, the employer's
 * name and what each gave fillfree themselves aren't fillfree's (`hasPhraseNotTheirs`). Each
 * answer is read as the judge gave the wording and as it quotes that answer, where the quote is
 * that wording (`isQuoteOf`), so one who wrote "do not let it" gave "don't let it", and one whose
 * own words say "Outside work" gave it, whatever their answer made of it.
 */
export interface Shared {
  readonly asked: string;
  readonly wording: string;
  /** Whose answers it's in, in the order they were read. */
  readonly between: readonly string[];
}

/** The answers to each question more than one person answered, in the order the questions come. */
export function byQuestion(answers: readonly ToJudge[]): readonly (readonly ToJudge[])[] {
  const questions = [...new Set(answers.map(({ asked }) => asked))];
  return questions
    .map((asked) => answers.filter((answer) => answer.asked === asked))
    .filter((theirs) => new Set(theirs.map(({ who }) => who)).size > 1);
}

/**
 * The wording the judge finds that answers to one question share, of four answers at most, each
 * from a different person. `at` turns the letters round: the first answer is A for the first
 * question, B for the next, and so on.
 */
export async function sharedWording(
  judge: Provider,
  answers: readonly ToJudge[],
  at: number,
  names: readonly string[] = [],
): Promise<Shared[]> {
  const [first] = answers;
  if (first === undefined) return [];
  if (answers.length > LETTERS.length) throw new Error('The judge reads four answers at most.');
  const turn = at % answers.length;
  const order = [
    ...answers.slice(answers.length - turn),
    ...answers.slice(0, answers.length - turn),
  ];
  const lettered = order.map((answer, index) => ({ letter: LETTERS[index], answer }));
  const read = lettered.map(({ letter, answer }) => `Answer ${letter ?? ''}:\n\n${answer.words}`);
  const { value } = await judge.structured({
    name: 'shared',
    schema: Found,
    messages: [
      { role: 'system', content: SHARED_SYSTEM },
      { role: 'user', content: [`The question: ${first.asked}`, ...read].join('\n\n---\n\n') },
    ],
  });
  return value.shared.flatMap(({ wording, in: quotes }) => {
    // Each answer it's in, read as the judge gave the wording, and as it quotes that answer where
    // the quote is in it and is that wording.
    const inAnswers = lettered.flatMap(({ letter, answer }) => {
      const quote = quotes.find((one) => one.answer === letter);
      if (quote === undefined) return [];
      const quoted = has(answer.words, quote.written) && isQuoteOf(quote.written, wording, names);
      const readings = quoted ? [wording, quote.written] : [wording];
      return [{ answer, gave: readings.some((one) => !hasPhraseNotTheirs(one, answer, names)) }];
    });
    const between = [...new Set(inAnswers.map(({ answer }) => answer.who))];
    const allGave = inAnswers.every(({ gave }) => gave);
    return between.length > 1 && !allGave ? [{ asked: first.asked, wording, between }] : [];
  });
}
