import { sectionAround, type EntryLine, type Section } from '../sites/entries';
import { sendsOrLeaves } from './adds';
import { later, locked } from './basics';
import type { ElementIds } from '../snapshot/ids';
import type { EmptyResult } from './empty';

/*
 * A form that takes jobs and schools one at a time (sites/entries.ts): the one that's open put
 * away with the form's own button once it's filled, and one that's in taken out again for an undo.
 */

/**
 * What came of putting one away: the line it's shown as now, and the section that's in, which
 * `takeOut` finds it by; or why not. There's none open, or no button to put it away with; or the
 * form kept it open, as where a field it needs is empty.
 */
export type PutAway =
  { done: true; section: string; line: EntryLine } | { done: false; why: 'gone' | 'refused' };

/** How long a press is given to show on the page, in milliseconds. */
const WAIT = 1_000;

/** Whether something comes to be so within that time. */
async function comesTrue(so: () => boolean): Promise<boolean> {
  const until = Date.now() + WAIT;
  while (!so() && Date.now() < until) await later(25);
  return so();
}

/** Presses one of the form's own buttons, where a person could and it wouldn't send the form. */
function press(button: Element | null): boolean {
  if (!(button instanceof HTMLElement) || locked(button) || sendsOrLeaves(button)) return false;
  button.click();
  return true;
}

const same = (one: EntryLine, other: EntryLine) => JSON.stringify(one) === JSON.stringify(other);

/** The line that's there now and wasn't before: of two alike, one counts for one. */
function newIn(lines: readonly EntryLine[], before: readonly EntryLine[]): EntryLine | undefined {
  const old = [...before];
  return lines.find((line) => {
    const at = old.findIndex((each) => same(each, line));
    if (at !== -1) old.splice(at, 1);
    return at === -1;
  });
}

/** Puts away the job or school a field is part of. */
export async function putAway(
  field: Element | undefined,
  section = field === undefined ? undefined : sectionAround(field),
): Promise<PutAway> {
  if (section === undefined) return { done: false, why: 'gone' };
  const before = section.lines();
  if (!press(section.save())) return { done: false, why: 'gone' };
  const line = () => (section.editor() === null ? newIn(section.lines(), before) : undefined);
  await comesTrue(() => line() !== undefined);
  const added = line();
  if (added === undefined) return { done: false, why: 'refused' };
  return { done: true, section: section.name, line: added };
}

/**
 * Takes out the job or school a section still shows as this line, wherever it is in it now. One
 * that stays is said with what shows it on the page (`at`).
 */
export async function takeOut(
  section: Section | undefined,
  line: EntryLine,
  ids: ElementIds,
): Promise<EmptyResult> {
  if (section === undefined) return { done: false, why: 'gone' };
  const before = section.lines();
  const at = before.findIndex((each) => same(each, line));
  if (at === -1) return { done: false, why: 'changed' };
  press(section.remove(at));
  const out = await comesTrue(() => section.lines().length < before.length);
  if (out) return { done: true };
  const still = section.shown(at);
  return {
    done: false,
    why: 'not-yet',
    ...(still === undefined ? {} : { at: ids.idOf(still) }),
  };
}
