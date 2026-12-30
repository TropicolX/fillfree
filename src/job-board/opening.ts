/*
 * Titles that say there's no job. Many companies leave a posting up for whoever would like to be
 * asked later ("General Application", "Talent Pool: Cooks"), and some leave up one they were
 * trying their board with ("Test Job 2"), or that somebody has got by now ("[FILLED] Cook"). None of
 * them is a job that someone can get.
 */

/** Not in the middle of a word, in any alphabet. */
const START = String.raw`(?<![\p{L}\p{N}])`;
const END = String.raw`(?![\p{L}\p{N}])`;
const phrase = (...said: string[]) => new RegExp(`${START}(?:${said.join('|')})${END}`, 'iu');

/**
 * Not where the words after it make it a job of its own, "Talent Pipeline Program Manager". After
 * a little word they say who it's for, "Talent Pool for Engineers", and it's still no job.
 */
const NO_ROLE = String.raw`(?!(?: (?!(?:for|at|in|to|and)${END})\p{L}+)? (?:manage|special|partner|lead|coordinat|recruit|build|associate|analy|sourc|engineer|develop|support|consult|architect|director|president|officer|assistant|administrat|head of|vp))`;

/** What's put before a title, or after it, once there's nothing to apply for. */
const TAKEN = 'cancell?ed|closed|filled|hired';
const TAKEN_ALONE = 'besetzt|on hold|pourvue?|tillsatt|vervuld';

const NOT_ONE = [
  // To be asked later, or for any job there may be.
  phrase(
    // Not "Open Applications Engineer".
    String.raw`(?:general|open|spontaneous|speculative|unsolicited|initiative|proactive) applications?${NO_ROLE}`,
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
  // Not "Talent Community Manager", nor "Director, Talent Network" or "Recruiter, Talent Pool".
  phrase(
    String.raw`(?<!(?:director|manager|head|lead|president|specialist|recruiter),? (?:of )?)talent (?:pool|community|network|pipeline)${NO_ROLE}`,
  ),
  // A board being tried. Not "Test Engineer".
  phrase(String.raw`test (?:job|posting|position|template|title)|do not (?:apply|use)`),
  /^[^\p{L}]*test(?:ing)?(?: test)?[^\p{L}]*$/iu,
  // One to write others from. Not "Template Engineer".
  phrase('job (?:ad |posting )?template'),
  /^[^\p{L}]*template(?: [-–—|:]|[\])*:])|(?<![\p{L}\p{N}])template[^\p{L}\p{N}]*$/iu,
  // One that's taken. Not "Closed-Loop Engineer", nor "Cook (open until filled)".
  phrase('(?<!until (?:the |this )?)position (?:is |has been )?filled'),
  new RegExp(
    String.raw`^[^\p{L}\p{N}]*(?:(?:${TAKEN_ALONE})${END}|(?:${TAKEN})(?: [-–—|:/(]|[\])!*:|]))`,
    'iu',
  ),
  new RegExp(String.raw`(?: [-–—|:]|[([*:|])\s*(?:${TAKEN}|${TAKEN_ALONE})[^\p{L}\p{N}]*$`, 'iu'),
];

/** Whether a title is of a job that's open, by what it says. */
export const isOpening = (title: string): boolean =>
  !NOT_ONE.some((said) => said.test(title.normalize('NFC')));
