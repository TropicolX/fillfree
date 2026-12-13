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

/** "Get ready", or with one ticked, "Get ready, 2 of 5 done", counting only the steps given. */
export function readyWords(steps: readonly { id: string }[], ticked: readonly string[]): string {
  const done = steps.filter(({ id }) => ticked.includes(id)).length;
  return done === 0 ? 'Get ready' : `Get ready, ${done} of ${steps.length} done`;
}
