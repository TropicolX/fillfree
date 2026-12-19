import type { KeptInterview } from '../../calendars/kept-interviews';
import { callAddress } from './interview-words';

/*
 * "Get ready" on an interview's card (SPEC 4.12; DESIGN 7, "Getting ready"): the steps it gives,
 * in their order, and what its toggle says. A step is kept ticked by its id, so its words can
 * change without losing what was ticked.
 */

export type ReadyStepId = 'posting' | 'sent' | 'people' | 'stories' | 'questions' | 'call';

export interface ReadyStep {
  id: ReadyStepId;
  words: string;
}

const STEPS: readonly ReadyStep[] = [
  { id: 'posting', words: 'Read the posting again' },
  { id: 'sent', words: 'Reread what you sent them' },
  { id: 'people', words: 'Look up who you’re meeting' },
  { id: 'stories', words: 'Pick two stories that fit' },
  { id: 'questions', words: 'Write two questions to ask them' },
  { id: 'call', words: 'Test the call link' },
];

/** Its steps, "Test the call link" only where it has a call to join. */
export const readySteps = (call: boolean): readonly ReadyStep[] =>
  call ? STEPS : STEPS.filter(({ id }) => id !== 'call');

/** How many of `steps` are ticked, of how many, counting only the steps given. */
export function readyCount(
  steps: readonly { id: string }[],
  ticked: readonly string[],
): { done: number; of: number } {
  return { done: steps.filter(({ id }) => ticked.includes(id)).length, of: steps.length };
}

/**
 * "Get ready, 2 of 5 done", from none (DESIGN 7, "A head says how far you've come"): how much
 * there is to do shows before any of it is done.
 */
export function readyWords(steps: readonly { id: string }[], ticked: readonly string[]): string {
  const { done, of } = readyCount(steps, ticked);
  return `Get ready, ${done} of ${of} done`;
}

/** An interview coming up's steps counted as its card counts them: those it gives, and theirs. */
export const readyOf = (interview: Pick<KeptInterview, 'call' | 'place' | 'ready' | 'own'>) =>
  readyCount(
    [...readySteps(callAddress(interview) !== undefined), ...(interview.own ?? [])],
    interview.ready ?? [],
  );

/** The Interviews head's words for the next one's: "2 of 5 done to get ready", "Ready for it". */
export const readyHeadWords = ({ done, of }: { done: number; of: number }): string =>
  done >= of ? 'Ready for it' : `${done} of ${of} done to get ready`;
