import type { Field, FieldOption } from '../snapshot/fields';
import type { ElementIds } from '../snapshot/ids';
import { locked, type FillResult } from './basics';

/*
 * A box ticked or unticked as a person does it, with a click, so the page's own code hears of
 * it: a native checkbox, or a site's own box or switch that says whether it's on. Only ever at
 * the person's own press on a card: no value is fitted to a box, and no run ticks one.
 */

/** What a tick says a lone box holds once it's ticked. */
export const TICKED = 'Ticked';

/** What a tick says a group of boxes holds: the ticked ones' words, a line each. */
export const ticksOf = (labels: readonly string[]) => labels.join('\n');

/** What a field holds as it's read, in the words a fill says it put there: a ticked box, "Ticked". */
export const saidOf = (value: Field['value']): string =>
  value === true ? TICKED : Array.isArray(value) ? ticksOf(value) : String(value);

/** How long a box may take to show the change once pressed. */
const TICK_WAIT = 500;

const later = (ms: number) =>
  new Promise<void>((done) => {
    setTimeout(done, ms);
  });

/** Whether a box is ticked: a native one by its own state, a site's own by what it says. */
export const isTicked = (box: Element): boolean =>
  box instanceof HTMLInputElement ? box.checked : box.getAttribute('aria-checked') === 'true';

/**
 * Leaves a box ticked, or not, and says whether it is so after. Pressed only where it isn't
 * already as wanted. It's looked at for a while, not once: a page that draws from its own record
 * of the answer (React does) changes a box of its own a moment after the click, and puts a
 * native one back if it didn't take the change. So the box has to be as wanted twice running.
 */
export async function setTicked(box: Element, ticked: boolean): Promise<boolean> {
  if (!(box instanceof HTMLElement)) return false;
  if (isTicked(box) !== ticked) box.click();
  const until = Date.now() + TICK_WAIT;
  let before = false;
  for (;;) {
    const now = isTicked(box) === ticked;
    if (now && before) return true;
    if (Date.now() >= until) return false;
    before = now;
    await later(25);
  }
}

/**
 * Ticks a lone box, or the named boxes of a group ("tick all that apply"), one after another.
 * Of a group, all of them or none: where the page doesn't take one (a group that allows only so
 * many, say), the ones this ticked are unticked again, so no half-given answer is left, and
 * it's refused. Answered as a fill is, with what the field then holds.
 */
export async function tick(
  field: Field,
  named: readonly FieldOption[] | undefined,
  ids: ElementIds,
): Promise<FillResult> {
  // Of a group, its own boxes among those named: once each and in the page's order, however
  // they were asked for. What the group then holds is told the way an undo reads it, so what
  // this ticked can always be unticked.
  const own =
    named === undefined
      ? undefined
      : field.options.filter((option) => named.some(({ id }) => id === option.id));
  if (named?.some(({ id }) => own?.some((option) => option.id === id) !== true) === true) {
    return { done: false, why: 'gone' };
  }
  const boxes =
    own === undefined
      ? [ids.elementOf(field.id)]
      : own.map(({ id }) => (id === undefined ? undefined : ids.elementOf(id)));
  if (!boxes.every((box) => box !== undefined)) return { done: false, why: 'gone' };
  if (boxes.some(locked)) return { done: false, why: 'locked' };
  const ticked: Element[] = [];
  for (const box of boxes) {
    if (await setTicked(box, true)) {
      ticked.push(box);
      continue;
    }
    for (const each of ticked.toReversed()) await setTicked(each, false);
    return { done: false, why: 'refused' };
  }
  return {
    done: true,
    value: own === undefined ? TICKED : ticksOf(own.map(({ label }) => label)),
  };
}
