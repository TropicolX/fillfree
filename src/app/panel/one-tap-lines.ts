import type { PillChoice } from '../../ui/components/pill-choices';
import type { OneTap, OneTapAnswer } from './seen';

/*
 * What a question's one tap question says (DESIGN 6, "One thing first"): the line over it, the
 * question its choices answer, and the choices.
 */

/** The line over it, where a draft's line goes: what fillfree can write the answer from. */
export const oneTapLine = ({ from, ask }: OneTap): string => {
  if (ask.piece === 'which') return 'Two of your stories give different numbers.';
  if (from.shelf !== 'stories') return 'I can write this from what you told me.';
  return from.name === ''
    ? 'I can write this from your story.'
    : `I can write this from your story “${from.name}”.`;
};

/** The one piece it asks: "Where was it?", "Is this right: led 4 people?" or "Which is right?". */
export const oneTapQuestion = ({ ask }: OneTap): string => {
  if (ask.piece === 'where') return 'Where was it?';
  if (ask.piece === 'which') return 'Which is right?';
  return `Is this right: ${ask.fact.trim().replace(/[.!?]+$/, '')}?`;
};

/** Its choices as pills, each with the answer it gives. */
export const oneTapChoices = ({ ask }: OneTap): (PillChoice & { answer: OneTapAnswer })[] => {
  if (ask.piece === 'where') {
    return ask.choices.map(({ id, words }) => ({
      id,
      words,
      answer: { piece: 'where', choice: id },
    }));
  }
  if (ask.piece === 'fact') {
    return [
      { id: 'yes', words: 'Yes', answer: { piece: 'fact', right: true } },
      { id: 'no', words: 'No, leave it out', answer: { piece: 'fact', right: false } },
    ];
  }
  const [first, second] = ask.figures;
  return [
    { id: 'first', words: first, answer: { piece: 'which', picked: 0 } },
    { id: 'second', words: second, answer: { piece: 'which', picked: 1 } },
  ];
};
