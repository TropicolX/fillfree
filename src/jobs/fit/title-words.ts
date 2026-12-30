import { SMALL_WORDS, wordSet } from './words';

/*
 * What the words of a title say (DESIGN 7, "How alike two titles are"): the kind of work it is
 * ("developer", "manager") and what in ("product", "route"). How senior it is, and how someone would
 * work, say nothing of what the job is.
 */

/**
 * Words for how senior or how qualified a job is, or how someone would work, and those that only
 * join others in the languages of most titles: left out of a title.
 */
const LEVELS = wordSet(`senior sr snr junior jr lead principal staff head intern internship graduate
  grad new trainee apprentice apprenticeship placement student associate entry mid level i ii iii iv
  vp vice president deputy acting interim registered licensed certified role job position opportunity
  vacancy needed remote hybrid onsite contract contractor freelance permanent temporary temp seasonal
  summer parttime fulltime ausbildung werkstudent praktikum praktikant stage stagiaire stagiair
  alternance vacature
  de du des la le les et en der die das und fur im zum zur als van het een voor el los y e di del da
  do dos para`);

/** The kinds of work, each with the words that say it, as a title's words are compared. */
const KINDS = [
  'engineer developer programmer dev',
  'designer',
  'manager director owner lead leader head chief supervisor vp president',
  'analyst scientist',
  'specialist expert professional',
  'assistant aide clerk coordinator administrator officer secretary',
  'consultant advisor adviser',
  'representative executive agent rep associate',
  'technician operator mechanic worker',
  'architect',
  'writer editor author',
  'teacher instructor trainer lecturer tutor',
].map((said) => said.split(' '));

/** Each word that says a kind of work, with a bit of its own for each kind. */
const KIND_OF: ReadonlyMap<string, number> = new Map(
  KINDS.flatMap((words, kind) => words.map((word) => [word, 2 ** kind] as const)),
);

/** The kind of work a title's word says, as a bit of its own: 0 for one that says what in. */
export const workOf = (word: string): number => KIND_OF.get(word) ?? 0;

/** What someone who does it is called, for a title that names only the work: "Software Engineering". */
const DOER: ReadonlyMap<string, string> = new Map([
  ['engineering', 'engineer'],
  ['development', 'developer'],
  ['programming', 'programmer'],
  ['design', 'designer'],
  ['writing', 'writer'],
  ['analysis', 'analyst'],
  ['analytic', 'analyst'],
  ['accounting', 'accountant'],
  ['nursing', 'nurse'],
]);

/** Two words that are one, by the first of them and then the second: "full stack", "front-end". */
const JOINED: ReadonlyMap<string, ReadonlyMap<string, string>> = new Map(
  Object.entries({
    full: { stack: 'fullstack', time: 'fulltime' },
    part: { time: 'parttime' },
    front: { end: 'frontend' },
    back: { end: 'backend' },
  }).map(([first, then]) => [first, new Map(Object.entries(then))]),
);

const SOFTWARE = wordSet('software fullstack frontend backend web application app');
/** Whether a word is one of those for making software of any sort, which say much the same. */
export const isSoftware = (word: string): boolean => SOFTWARE.has(word);

/** A title's main words, or those of a part of it, from all of them as terms are compared. */
export function mainWords(words: readonly string[]): string[] {
  const main: string[] = [];
  for (let at = 0; at < words.length; at += 1) {
    const word = words[at] ?? '';
    const joined = JOINED.get(word)?.get(words[at + 1] ?? '');
    if (joined !== undefined) {
      main.push(joined);
      at += 1;
    } else if (!SMALL_WORDS.has(word) && !/^\d*$/.test(word)) {
      main.push(word);
    }
  }
  const isWork = (word: string) => workOf(word) > 0;
  const said = main.filter((word) => !LEVELS.has(word));
  if (said.some(isWork)) return said;
  // A lead or a head of something is a kind of work where the title says no other.
  const withLead = main.filter((word) => !LEVELS.has(word) || isWork(word));
  if (withLead.length > said.length) return withLead;
  const doing = said.findLastIndex((word) => DOER.has(word));
  return said.map((word, at) => (at === doing ? (DOER.get(word) ?? word) : word));
}
