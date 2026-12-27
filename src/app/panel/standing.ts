import { sectionKind } from '../../engine/entries';
import type { AddedEntry } from '../../engine/in-turn';
import type { Step } from '../../engine/plan';
import { stepsLeft } from '../../engine/run';
import { sameLine } from '../../page/sites/entries';
import type { Desk } from './desk';
import type { Applying, Seen } from './seen';

/** What a look leaves as it was at the same form. */
type Standing = Pick<
  Applying,
  'run' | 'filled' | 'unsure' | 'aside' | 'skipped' | 'typed' | 'undoable' | 'changeable'
>;

const holds = (step: Step) => step.by === 'nobody' && step.why === 'filled';

/** Whether a job or a school put in whole is still there, by its line beside the form's own "Add". */
export const isStillIn = (
  { kind, line }: Pick<AddedEntry, 'kind' | 'line'>,
  adds: Desk['adds'],
): boolean =>
  adds.some(
    ({ section, lines = [] }) =>
      sectionKind(section) === kind && lines.some((each) => sameLine(each, line)),
  );

/**
 * What was done at the form the panel shows and still stands, for a look made again because a run
 * or an answer overtook it: what the run filled and its undo, the questions set aside and the
 * answer that can be gone back to. None where the look found another form, another page of it, or
 * the same one loaded again: every field filled here must still hold something, and every job put in
 * whole still be on its line.
 */
export function standing(
  { put, added, answered }: Pick<Desk, 'put' | 'added' | 'answered'>,
  seen: Seen,
  found: Pick<Applying, 'tabId' | 'frame' | 'address' | 'steps'> & Pick<Desk, 'adds'>,
): Standing | undefined {
  if (seen.is !== 'application') return undefined;
  if (seen.tabId !== found.tabId || seen.frame !== found.frame) return undefined;
  if (seen.address !== found.address) return undefined;
  const here = new Set([...put.map(([id]) => id), ...answered.map(({ step }) => step.field.id)]);
  // A field the form took away once it was filled, as a file's input can be, says nothing.
  const were = seen.steps.filter((step) => here.has(step.field.id) && holds(step));
  const still = were.every(({ field }) =>
    found.steps.some(
      (step) => step.field.id === field.id && step.field.label === field.label && holds(step),
    ),
  );
  const stillIn = added.every((each) => isStillIn(each, found.adds));
  if (were.length + added.length === 0 || !still || !stillIn) return undefined;
  const { run, filled, unsure, aside, skipped, typed, undoable, changeable } = seen;
  const total = found.steps.length;
  return {
    run: run.state === 'filled' ? { ...run, total, yours: stepsLeft(found.steps).length } : run,
    filled,
    unsure,
    aside,
    skipped,
    typed,
    undoable,
    changeable,
  };
}
