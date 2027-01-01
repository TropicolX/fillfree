import { storyKindOf } from '../themes';
import { AFTER, QUIETER, type Four, type Steps } from './by-theme';
import { FOR_ANYONE } from './for-anyone';

/** The choices at one step: the four shown, and the four "Something else" brings. */
export interface StepChoices {
  first: Four;
  other: Four;
}

/**
 * What someone can tap at each step of a story told for a question, in fillfree's own words. Once
 * they've tapped one of the quieter moments ("I disagreed but went along with it"), the steps after
 * it start with the quieter choices too, as those are written to go with it.
 * @param about What they tapped at the first step, where they have.
 */
export function ownChoices(question: string, about?: string): Record<keyof Steps, StepChoices> {
  const kind = storyKindOf(question);
  const quieter = QUIETER[kind];
  const isQuiet = quieter.about.some((each) => each === about);
  const after = (step: 'did' | 'ended'): StepChoices =>
    isQuiet
      ? { first: quieter[step], other: AFTER[kind][step] }
      : { first: AFTER[kind][step], other: quieter[step] };
  return {
    about: { first: FOR_ANYONE[kind], other: quieter.about },
    did: after('did'),
    ended: after('ended'),
  };
}
