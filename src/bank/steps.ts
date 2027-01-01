import type { BankEntry, Step, Steps } from './entry';

/*
 * A story told by tapping (SPEC 4.14, "Taps first, and the answer straight after"): what it was
 * about, what they did and how it ended. Its entry keeps the three as one telling, so everything
 * that reads a story reads this one, and apart too, as each is a fact of its own to an answer and
 * only those they said themselves are their writing.
 */

/** The steps, in the order they're asked and told. */
export const STEPS = ['started', 'did', 'ended'] as const;

/** The steps they gave, in order, each with which it is. */
export const given = (steps: Steps): (Step & { step: keyof Steps })[] =>
  STEPS.flatMap((step) => {
    const one = steps[step];
    return one === null ? [] : [{ step, ...one }];
  });

/** A step's words as a sentence: a tap has no full stop. */
const asSentence = (words: string) => {
  const said = words.trim();
  return /[.!?…]$/u.test(said) ? said : `${said}.`;
};

/** The steps as one telling: what the story's entry keeps as its words. */
export const asTold = (steps: Steps): string =>
  given(steps)
    .map(({ words }) => asSentence(words))
    .join(' ');

/**
 * The steps of a story that was tapped. None where its words have been written over since, on the
 * Stories page or as it was merged with another: they're then the person's own telling.
 */
export function stepsOf(entry: BankEntry): Steps | undefined {
  const steps = 'steps' in entry ? entry.steps : undefined;
  return steps !== undefined && asTold(steps) === entry.words ? steps : undefined;
}

/** What of an entry's words the person wrote or said themselves: all of it, but for what they tapped. */
export function ownWriting(entry: BankEntry): string {
  const steps = stepsOf(entry);
  return steps === undefined
    ? entry.words
    : given(steps)
        .filter(({ by }) => by === 'them')
        .map(({ words }) => asSentence(words))
        .join(' ');
}
