import { entriesAdded } from '../../engine/entries';
import type { Answers, Step } from '../../engine/plan';
import { codeSteps, mayAttach, mayOpen, stepsLeft, type CodeStep } from '../../engine/run';
import type { AddButton } from '../../page/fill/adds';
import type { RunState } from './run-words';
import type { Applying } from './seen';

/**
 * Where a form stands before any run: what code can fill of it, if anything. A list a run may
 * open for a saved answer counts: it's filled once the run opens it and finds the choice that
 * says the answer, so a form with nothing else to fill still has a run to offer.
 * So do the resume's own file and their cover letter for the job, where the form asks for one and
 * fillfree kept it.
 * `named`, where the person keeps more than one profile, has it say which it fills from.
 */
export function startOf(
  steps: readonly Step[],
  answers: Answers,
  adds: readonly AddButton[] = [],
  named = false,
): RunState {
  const fillable =
    codeSteps(steps).length +
    steps.filter((step) => mayOpen(step, answers)).length +
    // One resume and one cover letter a form: the first input that takes each.
    new Set(steps.filter((step) => mayAttach(step, answers)).map((step) => step.topic)).size;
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
  const from = named && answers.profile !== undefined ? { from: answers.profile.name } : {};
  if (fillable > 0 || 'adding' in adding) {
    return { state: 'ready', fillable, total: steps.length, ...adding, ...from };
  }
  // With no resume read and no answer saved there's nothing to fill any form with.
  return answers.profile === undefined && answers.saved.length === 0
    ? { state: 'empty' }
    : { state: 'nothing', yours: stepsLeft(steps).length };
}

/**
 * Where a form just looked at stands, with this many of its fields still holding what fillfree put
 * in before: as after a fill where nothing is left for code, and where some is, a ready run that
 * says how many are filled already.
 */
export function withStill(run: RunState, still: number, total: number): RunState {
  if (run.state === 'ready') {
    return { ...run, ...(still > 0 || run.still !== undefined ? { still } : {}) };
  }
  if (run.state !== 'nothing' && run.state !== 'filled') return run;
  const { yours } = run;
  return still === 0
    ? { state: 'nothing', yours }
    : { state: 'filled', filled: still, total, yours };
}

/**
 * How many of the form's fields fillfree has filled: what the panel put in on this visit, its
 * `filled`, and what it put in before that and is still there.
 */
export const filledOf = (
  filled: readonly unknown[],
  { stillIn = [] }: { stillIn?: readonly string[] },
) => filled.length + stillIn.length;

/** Where a form stands once something has gone into it, with `filled` put in on this visit. */
export const filledRun = (
  filled: readonly unknown[],
  shown: { stillIn?: readonly string[] },
  steps: readonly Step[],
): Extract<RunState, { state: 'filled' }> => ({
  state: 'filled',
  filled: filledOf(filled, shown),
  total: steps.length,
  yours: stepsLeft(steps).length,
});

/** A form's steps with these of its fields filled since it was read, by their IDs. */
export const withFilled = (steps: readonly Step[], ids: readonly string[]): Step[] =>
  steps.map((step) => (step.by !== 'nobody' && ids.includes(step.field.id) ? done(step) : step));

/** A step once an undo has emptied its field: open again, for the look after it to plan. */
export const emptied = ({ field, topic }: Step): Step => ({ field, topic, by: 'model' });

/** The panel's form once a run has filled one of its steps: done, and in the log. */
export const withFill = (
  shown: Applying,
  step: CodeStep,
  { other, at }: { other?: string | undefined; at: Date },
): Applying => ({
  ...shown,
  steps: shown.steps.map((each) => (each.field.id === step.field.id ? done(each) : each)),
  filled: [
    ...shown.filled,
    {
      topic: step.topic,
      from: step.from,
      at,
      id: step.field.id,
      ...(other === undefined ? {} : { other }),
    },
  ],
  unsure: step.fit.sure && other === undefined ? shown.unsure : [...shown.unsure, step.field.id],
});

/** A step once its field is filled: nobody's any more. */
export const done = ({ field, topic }: Step): Step => ({
  field,
  topic,
  by: 'nobody',
  why: 'filled',
});
