import { wholeFill, type AddedEntry } from '../../engine/in-turn';
import type { Answers, Step } from '../../engine/plan';
import { codeSteps, mayAttach, mayOpen, stepsLeft, willAdd, type CodeStep } from '../../engine/run';
import type { AddButton } from '../../page/fill/adds';
import type { Filled } from '../onboarding/narrate';
import type { Adding, RunState } from './run-words';
import type { Applying } from './seen';

/**
 * Where a form stands before any run: what code can fill of it, if anything. A list a run may
 * open for a saved answer counts: it's filled once the run opens it and finds the choice that
 * says the answer, so a form with nothing else to fill still has a run to offer.
 * So do the resume's own file and their cover letter for the job, where the form asks for one and
 * fillfree kept it.
 * `named`, where the person keeps more than one profile, has it say which it fills from.
 * With their profile unread there's no saying what can be filled: it's read again first.
 */
export function startOf(
  steps: readonly Step[],
  answers: Answers,
  adds: readonly AddButton[] = [],
  named = false,
): RunState {
  if (answers.profileUnread === true) return { state: 'unread' };
  const fillable =
    codeSteps(steps).length +
    steps.filter((step) => mayOpen(step, answers)).length +
    // One resume and one cover letter a form: the first input that takes each.
    new Set(steps.filter((step) => mayAttach(step, answers)).map((step) => step.topic)).size;
  // The jobs and schools a run adds with the form's own "Add", and fills.
  const added = willAdd(steps, answers, adds);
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

/** A job or a school put in whole, by its place in the profile. */
export type Whole = Pick<AddedEntry, 'kind' | 'index'>;

/** What fillfree put into a form before this view's own fill, and is still there. */
type Before = Pick<Applying, 'stillIn' | 'wholeIn'>;

/**
 * Where a form just looked at stands, with what fillfree put in before and is still there: as after
 * a fill where nothing is left for code, and where some is, a ready run that says how many fields
 * are filled already.
 */
export function withStill(
  run: RunState,
  { stillIn = [], wholeIn = [] }: Before,
  total: number,
): RunState {
  const still = stillIn.length;
  const added = addingOf(wholeIn);
  if (run.state === 'ready') {
    return { ...run, ...(still > 0 || run.still !== undefined ? { still } : {}) };
  }
  if (run.state !== 'nothing' && run.state !== 'filled') return run;
  const { yours } = run;
  return still === 0 && added === undefined
    ? { state: 'nothing', yours }
    : { state: 'filled', filled: still, total, yours, ...(added === undefined ? {} : { added }) };
}

/**
 * How many of the form's fields fillfree has filled: what the panel put in on this visit, its
 * `filled`, and what it put in before that and is still there.
 */
export const filledOf = (filled: readonly Filled[], { stillIn = [] }: Pick<Before, 'stillIn'>) =>
  filled.filter(({ from }) => from !== 'added').length + stillIn.length;

/** How many of these are jobs, and how many schools; nothing where there are none. */
const addingOf = (whole: readonly Pick<Whole, 'kind'>[]): Adding | undefined => {
  const jobs = whole.filter(({ kind }) => kind === 'job').length;
  return whole.length === 0 ? undefined : { jobs, schools: whole.length - jobs };
};

/**
 * The jobs and schools put in whole, on a form that takes them one at a time: on this visit, and
 * before it where they're still in, each once.
 */
const addedIn = (filled: readonly Filled[], { wholeIn = [] }: Pick<Before, 'wholeIn'>) => {
  const now = filled.filter(({ from }) => from === 'added');
  return addingOf([
    ...wholeIn.filter((each) => !now.some(({ id }) => id === addedId(each))),
    ...now.map(({ topic }) => ({
      kind: topic === 'work-history' ? ('job' as const) : ('school' as const),
    })),
  ]);
};

/** Where a form stands once something has gone into it, with `filled` put in on this visit. */
export const filledRun = (
  filled: readonly Filled[],
  shown: Before,
  steps: readonly Step[],
): Extract<RunState, { state: 'filled' }> => {
  const yours = stepsLeft(steps).length;
  const added = addedIn(filled, shown);
  return {
    state: 'filled',
    // Never more than are done on the page as it stands: a job begun by one run and finished by the
    // next went with its fields.
    filled: Math.min(filledOf(filled, shown), steps.length - yours),
    total: steps.length,
    yours,
    ...(added === undefined ? {} : { added }),
  };
};

/** The same, where the person stopped it there. */
export const stoppedAt = ({
  filled,
  total,
  added,
}: Extract<RunState, { state: 'filled' }>): RunState => ({
  state: 'stopped',
  filled,
  total,
  ...(added === undefined ? {} : { added }),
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

/** The panel's form once a run has put a whole job or school in: in the log, and in the count. */
export const withAdded = (shown: Applying, added: AddedEntry, at: Date): Applying => {
  const id = addedId(added);
  return {
    ...shown,
    // Once, though it may go in again: they took it out on the page, and the next fill put it back.
    filled: [...shown.filled.filter((told) => told.id !== id), { ...wholeFill(added), at, id }],
  };
};

/** What the log calls a whole job or school by, which has no field on the page: no field's ID. */
export const addedId = ({ kind, index }: Whole): string => `${kind} ${String(index)}`;

/** A step once its field is filled: nobody's any more. */
export const done = ({ field, topic }: Step): Step => ({
  field,
  topic,
  by: 'nobody',
  why: 'filled',
});
