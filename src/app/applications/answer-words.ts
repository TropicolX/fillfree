import type { Answered, Came } from '../../tracker/record';
import { figure } from '../../lib/written-in';

/*
 * The answers of an application ready to submit, as its row shows them (SPEC 2.4's "Reviewing
 * many at once"; DESIGN 7, "A ready row's answers"): what's new, for the person to read, and
 * what's the same as they approved before, each with where it came from.
 */

/** An answer whose source is known. */
export type Sourced = Answered & { came: Came };

/**
 * A record's answers, new and reused, in the form's order. An answer with no source, kept before
 * fillfree knew where answers came from or locked on the page, is in neither.
 */
export function sortedAnswers(answers: readonly Answered[]): {
  fresh: Sourced[];
  same: Sourced[];
} {
  const sourced = answers.filter((each): each is Sourced => each.came !== undefined);
  return {
    fresh: sourced.filter(({ came }) => came.from === 'new'),
    same: sourced.filter(({ came }) => came.from !== 'new'),
  };
}

/** A source and its answers. */
export interface FromOne {
  /** Where they came from, in words: "From your profile". */
  words: string;
  answers: Sourced[];
}

/**
 * Answers the same as approved before, under where they came from, each source once, in the
 * order the form first reaches it.
 */
export function bySource(same: readonly Sourced[]): FromOne[] {
  const sources = new Map<string, Sourced[]>();
  for (const each of same) {
    const words = cameWords(each.came);
    sources.set(words, [...(sources.get(words) ?? []), each]);
  }
  return Array.from(sources.values()).flatMap((answers) => {
    const [first] = answers;
    return first === undefined ? [] : [{ words: cameWords(first.came, answers.length), answers }];
  });
}

/** Words in their paragraphs, as a blank line parts them, each to be marked on its own. */
export const paragraphs = (words: string): string[] =>
  words
    .split(/\n\s*\n/)
    .map((each) => each.trim())
    .filter((each) => each !== '');

/** "1 new answer", "3 new answers". */
export const freshLine = (count: number) =>
  `${figure(count)} new ${count === 1 ? 'answer' : 'answers'}`;

/** "1 answer the same as you approved before", "12 answers the same as you approved before". */
export const sameLine = (count: number) =>
  `${figure(count)} ${count === 1 ? 'answer' : 'answers'} the same as you approved before`;

/**
 * Where a reused answer came from, or `count` of them: "From your profile", "From your answer for
 * Harbour Ferries", "From your answers on earlier forms".
 */
export function cameWords({ from, company }: Came, count = 1): string {
  const one = count === 1;
  switch (from) {
    case 'profile':
      return 'From your profile';
    case 'saved':
      return 'From your saved answers';
    case 'kept':
      if (company !== undefined) return `From your ${one ? 'answer' : 'answers'} for ${company}`;
      return one ? 'From your answer on an earlier form' : 'From your answers on earlier forms';
    case 'job':
      return 'From where fillfree found the job';
    case 'new':
      return 'New';
  }
}
