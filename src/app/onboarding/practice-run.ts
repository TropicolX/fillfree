import { plan, type Answers, type Step } from '../../engine/plan';
import { fill } from '../../page/fill/fill';
import { snapshotOf } from '../../page/snapshot/fields';
import { ElementIds } from '../../page/snapshot/ids';

/** The practice form as the engine plans it, read from the page as an employer's form is. */
export function planPractice(form: HTMLFormElement, answers: Answers) {
  const ids = new ElementIds();
  return { ids, steps: plan(snapshotOf(form, ids), answers) };
}

/** How many of a plan's fields code fills, from the profile or a saved answer. */
export const fillable = (steps: readonly Step[]): number =>
  steps.filter((step) => step.by === 'code').length;

/** What a practice run did: fields filled, of how many, and those left for the person. */
export interface PracticeResult {
  filled: number;
  total: number;
  yours: number;
  /** The first field left for the person, to take focus. */
  firstYours: Element | undefined;
  /** The person stopped it before it had filled all it could. */
  stopped: boolean;
}

/** How a run goes: how far apart its fills are, who hears of each, and whether to stop. */
export interface RunWay {
  /** Milliseconds between one field filled and the next; none, all at once. */
  pace?: number;
  /** A field is about to be filled: the one being written now. */
  onFilling?: (element: Element, step: Step) => void;
  /** A field was just filled, as its step planned it. */
  onFilled?: (element: Element, step: Step) => void;
  /** Asked before each field; true stops the run there. */
  stopped?: () => boolean;
}

const wait = (ms: number) =>
  new Promise<void>((done) => {
    setTimeout(done, ms);
  });

/**
 * Fills the practice form as fillfree fills an employer's (SPEC 4.1, step 7): the real plan, and
 * the real fill of each field code answers, one after another, `pace` apart. What's left after is
 * the person's: whatever is empty and not locked, a fill the page refused included. Nothing the
 * person typed is replaced.
 */
export async function fillPractice(
  form: HTMLFormElement,
  answers: Answers,
  { pace = 0, onFilling, onFilled, stopped = () => false }: RunWay = {},
): Promise<PracticeResult> {
  const { ids, steps } = planPractice(form, answers);
  let filled = 0;
  let halted = false;
  for (const step of steps) {
    if (step.by !== 'code') continue;
    if (stopped()) {
      halted = true;
      break;
    }
    const element = ids.elementOf(step.field.id);
    if (element !== undefined) onFilling?.(element, step);
    const result = await fill(step.field, step.fit, ids);
    if (!result.done) continue;
    filled += 1;
    if (element !== undefined) onFilled?.(element, step);
    if (pace > 0) await wait(pace);
  }
  const after = planPractice(form, answers);
  const yours = after.steps.filter((step) => step.by !== 'nobody');
  const [first] = yours;
  return {
    filled,
    total: steps.length,
    yours: yours.length,
    firstYours: first === undefined ? undefined : after.ids.elementOf(first.field.id),
    stopped: halted,
  };
}
