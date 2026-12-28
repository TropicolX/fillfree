/*
 * Titles that say there's no job. Many companies leave a posting up for whoever would like to be
 * asked later ("General Application", "Talent Pool: Cooks"), and some leave up one they were
 * trying their board with ("Test Job 2"). None of them is a job that someone can get.
 */

/** Not in the middle of a word, in any alphabet. */
const START = String.raw`(?<![\p{L}\p{N}])`;
const END = String.raw`(?![\p{L}\p{N}])`;
const phrase = (...said: string[]) => new RegExp(`${START}(?:${said.join('|')})${END}`, 'iu');

const NOT_ONE = [
  // To be asked later, or for any job there may be.
  phrase(
    // Not "Open Applications Engineer".
    String.raw`(?:general|open|spontaneous|speculative|unsolicited|initiative|proactive) applications?(?! \p{L}*(?:engineer|develop|support|special|analy|manage|consult|architect))`,
    String.raw`general (?:interest|consideration|submissions?|resume|cv|candidate application|(?:candidate|applicant) pool)`,
    String.raw`expressions? of interest|register (?:your )?interest|interest form`,
    String.raw`future (?:career |job |corporate )?(?:opportunit(?:y|ies)|openings?|vacanc(?:y|ies)|considerations?|roles?|positions?)`,
    String.raw`(?:submit|send|drop|share) (?:us )?your (?:resume|résumé|cv)|resume (?:drop|submission)`,
    // Not "Don't see your city?", which is said of a job.
    String.raw`(?:don|didn|can)['’]?t (?:see|find) [^?]* (?:role|job|position|opening|fit|match|looking for)`,
  ),
  // The same in other languages.
  phrase(
    String.raw`initiativbewerbung(?:en)?|spontant?ansökan|öppen ansökan|åpen søknad|uopfordret|avoin hakemus`,
    String.raw`candidatures? (?:spontanées?|libres?)|candidaturas? (?:espontâneas?|espontáneas?|spontane?a)`,
    String.raw`(?:open|spontane) sollicitaties?|aplikacja spontaniczna|banco de talentos|bolsa de (?:empleo|trabajo)`,
  ),
  // Not "Talent Community Manager", nor "Director, Talent Network".
  phrase(
    String.raw`(?<!(?:director|manager|head|lead|president|specialist),? (?:of )?)talent (?:pool|community|network|pipeline)(?! \p{L}*(?:manage|special|partner|lead|coordinat|recruit|build))`,
  ),
  // A board being tried. Not "Test Engineer".
  phrase(String.raw`test (?:job|posting|position|template|title)`),
  /^\W*test(?:ing)?(?: test)?[\W\d]*$/iu,
];

/** Whether a title is of a job that's open, by what it says. */
export const isOpening = (title: string): boolean =>
  !NOT_ONE.some((said) => said.test(title.normalize('NFC')));
