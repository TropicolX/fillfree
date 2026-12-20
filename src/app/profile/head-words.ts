import { PARTS } from './missing';
import { writtenIn } from '../../lib/written-in';

/*
 * The Profiles head's words (DESIGN 7, "The Profiles head"): how many lines are left to check in
 * the profile shown or, with none, how much of it is filled in, and a sentence of what the page
 * is for.
 */

/** With lines setup doubted, on the highlighter in the profile below. */
export const TO_CHECK =
  'Setup wasn’t sure of these when it read your resume. They’re on the highlighter below.';
/** With none to check, and more than one profile kept. */
export const FORMS_GET =
  'What fillfree puts on application forms. Change it here and the next form gets it.';
/** With none to check and one profile, why they might keep another. */
export const KEEP_ONE_EACH =
  'What fillfree puts on application forms. Applying for more than one kind of role? Keep a profile for each.';
/** With nothing filled in, as a profile started from nothing is. */
export const NOTHING_FILLED =
  'Add your details below, and fillfree puts them on application forms.';
/** With no profile yet. */
export const NO_PROFILE =
  'Add your resume, and fillfree fills in forms from it. Then check what it read.';

/** The line, with what goes on the highlighter apart from the words before and after it. */
export interface ProfileLine {
  before: string;
  lit: string;
  after: string;
}

/**
 * The line for the profile shown: "2 to check."; with none to check, "10 of 13 filled in.", the
 * parts the "Not found" row names once empty; with none of them filled in, "nothing filled in
 * yet.".
 */
export function profileLine(toCheck: number, filled: number, locale = writtenIn()): ProfileLine {
  if (toCheck > 0) return { before: '', lit: toCheck.toLocaleString(locale), after: ' to check.' };
  if (filled === 0) return { before: 'nothing filled in ', lit: 'yet.', after: '' };
  const of = `${filled.toLocaleString(locale)} of ${PARTS.toLocaleString(locale)}`;
  return { before: '', lit: of, after: ' filled in.' };
}

/** The sentence under the line, for the profile shown. */
export function profileSentence(toCheck: number, profiles: number, filled: number): string {
  if (toCheck > 0) return TO_CHECK;
  if (filled === 0) return NOTHING_FILLED;
  return profiles > 1 ? FORMS_GET : KEEP_ONE_EACH;
}
