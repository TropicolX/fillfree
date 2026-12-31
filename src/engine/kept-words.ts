import { sameAsked } from '../bank/kept';
import type { Field } from '../page/snapshot/fields';
import { classify } from './classify';
import { numberedOf } from './entries';
import { asksOfThePast } from './now-or-wanted';

/*
 * The words an answer to a field is kept under for the next form that asks the same (SPEC 4.2),
 * and the words a kept answer is looked for under when a form asks again: one rule for both, so
 * the side panel's cards and a queue's runs agree on which answer is whose.
 */

/** The kinds of field answered with a tick. Nothing of one is kept for the next form. */
const TICKS = new Set<Field['kind']>(['checkbox', 'switch', 'checkboxes']);

/** A field's own words for what it asks, its group's where it has none, or none at all. */
const wordsOf = ({ label, group }: Field): string => label || group;

/**
 * Whether a pay or a start is a past job's by what stands around it, where its own words don't
 * say: "Salary" under "Work experience", "How much?" under "Current salary", or a "Start date"
 * with its end after it.
 */
function isPastByItsPlace(field: Field, form: readonly Field[]): boolean {
  const { topic } = classify(field, form);
  const itsWords = { ...field, label: wordsOf(field), group: '', hint: '' };
  if (!asksOfThePast(field, topic, form)) return false;
  return classify(itsWords, [itsWords]).topic !== topic || !asksOfThePast(itsWords, topic, []);
}

/**
 * The words a field's answer is kept under, or nothing where it isn't kept: the field has no
 * words to tell it by, or another field of this form is asked in the same ones ("Line 2" under
 * two addresses, "Company" under two jobs). Kept under words that aren't one question's alone, an
 * answer would take another's place, and be offered or filled for the wrong field next time. Nor is
 * a tick kept: agreeing to one employer's terms isn't agreeing to
 * another's. A part of a numbered job or school is about that entry, not the person now: a past
 * job's "Start Date" isn't when they could start, so nothing there is kept, whether the job is
 * numbered or not. "Current salary" says it in its own words, so its answer is.
 */
export function keptWords(field: Field, form: readonly Field[]): string | undefined {
  const isOfAnEntry = (each: Field) =>
    numberedOf(each) !== undefined || isPastByItsPlace(each, form);
  if (TICKS.has(field.kind) || isOfAnEntry(field)) return undefined;
  const words = wordsOf(field);
  // A job's or school's field keeps nothing, so it takes no other's place.
  const shared = form.some(
    (each) => each.id !== field.id && sameAsked(wordsOf(each), words) && !isOfAnEntry(each),
  );
  return words === '' || shared ? undefined : words;
}
