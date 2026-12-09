import { z } from 'zod';
import type { Provider } from '../ai/provider';
import type { MadeUpPerson } from './made-up-people';
import { takenBy, type RecordedFor } from './sample-taken';

/*
 * The first of SPEC 4.14's blind judges ("Tests"): a model other than the one that
 * wrote the answers reads each made-up person's writing fillfree never saw, each person's under a
 * letter, and one answer code took, and names the letter of whoever wrote it. It isn't told whose
 * answer it is, and the letters go round from one answer to the next, so where someone's writing
 * sits tells it nothing. It's told to judge by how the writing goes, not by what it's about: their
 * writing is about life outside work, and the answers are about work.
 */

/** The judge's model: Claude Sonnet 5.5, as the answers are written on Claude Opus 5.5. */
export const JUDGE_MODEL = 'claude-sonnet-5-5';

const LETTERS = ['A', 'B', 'C', 'D'] as const;

const Named = z.object({ writer: z.enum(LETTERS), why: z.string() });

const JUDGE_SYSTEM = [
  'You read a few people’s everyday writing, each person’s under a letter, then one answer to a question on a job application. Name the letter of the person who wrote the answer.',
  'Go by how the writing goes, the way each puts a sentence together and the words they reach for, not by what it’s about: their writing is about life outside work, and the answer is about work. Then say in a sentence what in the writing decided it.',
].join('\n\n');

/** An answer code took for one of them, to be judged. */
export interface ToJudge {
  /** Who wrote it: what the tests call them. */
  readonly who: string;
  /** The question it answers, as asked. */
  readonly asked: string;
  readonly words: string;
  /** What of it they gave fillfree themselves (`Taken`). */
  readonly theirs: string;
}

/** Every answer code took for each of them, in turn, from the drafts and the cards as recorded. */
export async function toJudge(
  people: readonly MadeUpPerson[],
  recorded: { readonly bank: RecordedFor; readonly cards: RecordedFor },
): Promise<ToJudge[]> {
  const answers: ToJudge[] = [];
  for (const person of people) {
    for (const { asked, words, theirs } of await takenBy(person, recorded))
      answers.push({ who: person.name, asked, words, theirs });
  }
  return answers;
}

/**
 * Who the judge says wrote `words`, of `people` (four at most), and why. `at` turns the letters
 * round: the person first in `people` is A for the first answer, B for the next, and so on.
 */
export async function whoseWriting(
  judge: Provider,
  people: readonly MadeUpPerson[],
  words: string,
  at: number,
): Promise<{ readonly named: string; readonly why: string }> {
  if (people.length > LETTERS.length) throw new Error('The judge reads four people at most.');
  const turn = at % people.length;
  const order = [...people.slice(people.length - turn), ...people.slice(0, people.length - turn)];
  const lettered = order.map((person, index) => ({ letter: LETTERS[index], person }));
  const writing = lettered.map(
    ({ letter, person }) => `Writing by ${letter ?? ''}:\n\n${person.samples.join('\n\n')}`,
  );
  const { value } = await judge.structured({
    name: 'writer',
    schema: Named,
    messages: [
      { role: 'system', content: JUDGE_SYSTEM },
      { role: 'user', content: [...writing, `The answer:\n\n${words}`].join('\n\n---\n\n') },
    ],
  });
  const named = lettered.find(({ letter }) => letter === value.writer)?.person.name ?? '';
  return { named, why: value.why };
}
