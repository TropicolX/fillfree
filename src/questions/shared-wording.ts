import { z } from 'zod';
import type { Provider } from '../ai/provider';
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
  shared: z.array(z.object({ wording: z.string(), in: z.array(z.enum(LETTERS)) })),
});

const SHARED_SYSTEM = [
  'You read answers to one question on job applications, each by a different person, each under a letter. Find the phrases two or more of them share: the same words, or nearly the same, that two people writing on their own wouldn’t both reach for. A phrase is two words or more, never a single word. Leave out words the question itself uses, names they’d all write (the company’s, the role’s), and everyday phrases anyone writes (“I am”, “in the”).',
  'List each piece of shared wording once, as it’s written in one of them, with the letters of every answer it’s in. Where they share none, the list is empty.',
].join('\n\n');

/** Text as words, lower case, each with a space either side, to find words in. */
const spaced = (text: string) =>
  ` ${text
    .toLowerCase()
    .replace(/’/g, "'")
    .replace(/[^\p{L}\p{N}']+/gu, ' ')
    .trim()} `;

/** Whether `wording` is in what they gave fillfree for `answer`. */
const theyGave = (wording: string, { theirs }: ToJudge) => spaced(theirs).includes(spaced(wording));

/**
 * Wording the judge found in more than one person's answers to a question, but for wording every
 * one of them gave fillfree themselves, as in code's own check.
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
  return value.shared.flatMap(({ wording, in: letters }) => {
    const inAnswers = lettered.flatMap(({ letter, answer }) =>
      letters.some((one) => one === letter) ? [answer] : [],
    );
    const between = [...new Set(inAnswers.map(({ who }) => who))];
    const allGave = inAnswers.every((answer) => theyGave(wording, answer));
    return between.length > 1 && !allGave ? [{ asked: first.asked, wording, between }] : [];
  });
}
