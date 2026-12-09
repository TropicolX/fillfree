import { entriesAdded } from '../../engine/entries';
import type { Answers, Step } from '../../engine/plan';
import { codeSteps, mayAttach, mayOpen, stepsLeft } from '../../engine/run';
import type { AddButton } from '../../page/fill/adds';
import type { RunState } from './run-words';

/**
 * Where a form stands before any run: what code can fill of it, if anything. A list a run may
 * open for a saved answer counts: it's filled once the run opens it and finds the choice that
 * says the answer, so a form with nothing else to fill still has a run to offer.
 * So does the resume's own file, where the form asks for one and fillfree kept it.
 */
export function startOf(
  steps: readonly Step[],
  answers: Answers,
  adds: readonly AddButton[] = [],
): RunState {
  const fillable =
    codeSteps(steps).length +
    steps.filter((step) => mayOpen(step, answers)).length +
    // One resume a form: the first input that takes it.
    (steps.some((step) => mayAttach(step, answers)) ? 1 : 0);
  // The jobs and schools a run adds with the form's own "Add", and fills.
  const added =
    answers.profile === undefined
      ? { job: [], school: [] }
      : entriesAdded(
          steps.map((step) => step.field),
          answers.profile,
          adds,
        );
  const adding =
    added.job.length + added.school.length > 0
      ? { adding: { jobs: added.job.length, schools: added.school.length } }
      : {};
  if (fillable > 0 || 'adding' in adding) {
    return { state: 'ready', fillable, total: steps.length, ...adding };
  }
  // With no resume read and no answer saved there's nothing to fill any form with.
  return answers.profile === undefined && answers.saved.length === 0
    ? { state: 'empty' }
    : { state: 'nothing', yours: stepsLeft(steps).length };
}

/** A step once its field is filled: nobody's any more. */
export const done = ({ field, topic }: Step): Step => ({
  field,
  topic,
  by: 'nobody',
  why: 'filled',
});
