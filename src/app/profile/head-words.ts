/*
 * The Profiles head's words (DESIGN 7, "The Profiles head"): how many lines are left to check in
 * the profile shown, and a sentence of what the page is for.
 */

/** With lines setup doubted, on the highlighter in the profile below. */
export const TO_CHECK =
  'Setup wasn’t sure of these when it read your resume. They’re on the highlighter below.';
/** With none to check, and more than one profile kept. */
export const FORMS_GET =
  'What fillfree fills in on application forms. Change it here and the next form gets it.';
/** With none to check and one profile, why they might keep another. */
export const KEEP_ONE_EACH =
  'What fillfree fills in on application forms. Applying for more than one kind of role? Keep a profile for each.';
/** With no profile yet. */
export const NO_PROFILE =
  'fillfree fills in forms from your resume. Add it and check what it read.';

/** The number the line says: "2", or "none". */
export const checkWords = (count: number, locale?: string): string =>
  count === 0 ? 'none' : count.toLocaleString(locale);

/** The sentence under the line, for the profile shown. */
export function profileSentence(toCheck: number, profiles: number): string {
  if (toCheck > 0) return TO_CHECK;
  return profiles > 1 ? FORMS_GET : KEEP_ONE_EACH;
}
