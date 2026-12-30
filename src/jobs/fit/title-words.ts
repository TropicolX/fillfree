import { SMALL_WORDS, wordSet } from './words';

/*
 * What the words of a title say (DESIGN 7, "How alike two titles are"): the kind of work it is
 * ("developer", "manager") and what in ("product", "route"). How senior it is, and how someone would
 * work, say nothing of what the job is.
 */

/** Small words that are what a job is in, in a title: "IT Manager". */
const NOT_SMALL = 'it';

/**
 * Words for how senior or how qualified a job is, or how someone would work, and those that only
 * join others in the languages of most titles: left out of a title.
 */
const LEVELS = wordSet(`senior sr snr junior jr lead principal staff head intern internship graduate
  grad new trainee apprentice apprenticeship placement student associate entry mid level i ii iii iv
  vice deputy acting interim registered licensed certified role job position opportunity
  vacancy needed experienced remote hybrid onsite contract contractor freelance permanent temporary temp seasonal
  summer parttime fulltime looking interested seeking aspiring currently hiring wanted i\x27m i’m
  ausbildung werkstudent praktikum praktikant stage stagiaire stagiair
  alternance vacature
  de du des la le les et en der die das und fur im zum zur als van het een voor el los y e di del da
  do dos para`);
/** Those of them that a job can be in, said right before the kind of work: "Contracts Manager". */
const ALSO_IN = wordSet('contract hiring placement stage student');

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
  'technician operator worker',
  'architect',
  'writer editor author',
].map((said) => said.split(' '));

/** Each word that says a kind of work, with a bit of its own for each kind. */
const KIND_OF: ReadonlyMap<string, number> = new Map(
  KINDS.flatMap((words, kind) => words.map((word) => [word, 2 ** kind] as const)),
);

/** The kind of work a word can say, as a bit of its own: 0 for one that never does. */
export const workOf = (word: string): number => KIND_OF.get(word) ?? 0;

/**
 * The kind of work a title says, by its main words: the last of them that says one, as those before
 * it say what in ("Executive Assistant", "Assistant Manager"). 0 where none does.
 */
export const kindOf = (words: readonly string[]): number => workOf(words.findLast(workOf) ?? '');

/** The words of a title that say what the work is in: none for one that says its kind alone. */
export function fieldOf(words: readonly string[]): string[] {
  const kind = kindOf(words);
  return kind === 0 ? [...words] : words.filter((word) => workOf(word) !== kind);
}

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

/**
 * The words of a title that say something of the job, in the order they're said.
 * @param isOf Whether they're what a kind of work is of. One said there by itself is then what it's
 *   in, whatever it says elsewhere ("Chief of Staff"), and the last of them comes right before it.
 */
function sayingWords(words: readonly string[], isOf = false): string[] {
  const main: string[] = [];
  for (let at = 0; at < words.length; at += 1) {
    const word = words[at] ?? '';
    const joined = JOINED.get(word)?.get(words[at + 1] ?? '');
    if (joined !== undefined) {
      main.push(joined);
      at += 1;
    } else if ((word === NOT_SMALL || !SMALL_WORDS.has(word)) && !/^\d*$/.test(word)) {
      main.push(word);
    }
  }
  // "Chief Financial Officer" is a chief, as "Chief Executive" is: said last, as the kind of work is.
  const chief = main.indexOf('chief');
  const officer = main.indexOf('officer');
  if (chief >= 0 && officer > chief) {
    main.splice(chief, officer + 1 - chief, ...main.slice(chief + 1, officer), 'chief');
  } else if (chief >= 0 && main[chief + 1] === 'executive') {
    main.splice(chief, 2, 'executive', 'chief');
  }
  const isWork = (word: string) => workOf(word) > 0;
  const next = words[words.indexOf(main[0] ?? '') + 1] ?? '';
  const isByItself = isOf && (next === '' || SMALL_WORDS.has(next) || LEVELS.has(next));
  const isSaid = (word: string, at: number) =>
    !LEVELS.has(word) ||
    (isByItself && at === 0) ||
    (ALSO_IN.has(word) && (at === main.length - 1 ? isOf : isWork(main[at + 1] ?? '')));
  const said = main.filter(isSaid);
  if (said.some(isWork)) return said;
  // Where it says no other kind of work, a head or a lead said last is one. One said first, as in
  // "Head Cook", is how senior it is.
  const last = main.findLastIndex((word) => !LEVELS.has(word) || isWork(word));
  return main.filter((word, at) => isSaid(word, at) || (isWork(word) && at === last));
}

/** Small words that what the work is of, who it's for or where it is comes after. */
const THEN_IN = wordSet('of for on at in with');
/** An assistant, as short as many write it. */
export const SHORT_ASSISTANT = wordSet('pa ea');
/** Those who are "to" someone. An engineer "to" a manager is one becoming the other. */
export const TO_SOMEONE = new Set([...wordSet('assistant aide secretary'), ...SHORT_ASSISTANT]);
/** What an assistant's title can say before it, beside how senior. */
const BEFORE_ASSISTANT = wordSet('executive team');
/** What nobody says before a state. */
const ARTICLES = wordSet('a an');

/**
 * A title's words with an assistant's short name, or both of them ("EA/PA"), as the word it's for:
 * where they're "to" someone, after an "a", or where all that's before it is what an assistant's title
 * has. After a town or another job "PA" is a state, and so it can be by itself, in what someone lists
 * of themselves: one that's all of a title is for `titleWords`.
 */
function withAssistant(words: readonly string[]): readonly string[] {
  const at = words.findIndex((word) => SHORT_ASSISTANT.has(word));
  if (at < 0) return words;
  let end = at + 1;
  while (SHORT_ASSISTANT.has(words[words[end] === 'and' ? end + 1 : end] ?? '')) end += 1;
  const before = words.slice(0, at);
  const last = before.at(-1) ?? '';
  const isTheirs = (word: string) => LEVELS.has(word) || BEFORE_ASSISTANT.has(word);
  const isOne =
    end > at + 1 ||
    words[end] === 'to' ||
    ARTICLES.has(last) ||
    (isTheirs(last) && before.every((word) => isTheirs(word) || SMALL_WORDS.has(word)));
  return isOne ? [...before, 'assistant', ...words.slice(end)] : words;
}

/** Whether a small word comes right after the kind of work a title says, by the words before it. */
function isAfterWork(small: string, before: readonly string[], work: string): boolean {
  if (small === 'to') return TO_SOMEONE.has(work) && !before.includes('from');
  return workOf(work) > 0;
}

/**
 * The main words of a title, or of a part of it, from all of them as terms are compared. A kind of
 * work said right before an "of" or a "for" is put last, where `kindOf` looks for it: "Head of
 * Developer Relations" is a head in "developer relations". Whoever an assistant is "to" has a kind of
 * work that isn't theirs, so of them only what they're in is said.
 */
export function mainWords(said: readonly string[]): string[] {
  const words = withAssistant(said);
  for (const [at, small] of words.entries()) {
    if (small !== 'to' && !THEN_IN.has(small)) continue;
    const before = words.slice(0, at);
    const first = sayingWords(before);
    const work = first.pop() ?? '';
    if (!isAfterWork(small, before, work)) continue;
    const then = sayingWords(words.slice(at), small === 'of');
    return [...first, ...(small === 'to' ? then.filter((word) => workOf(word) === 0) : then), work];
  }
  return sayingWords(words);
}

/** Past this many main words what someone says is a sentence, and not a title or little more. */
const LONGEST_TITLE = 4;
/** Whether some main words are a sentence's: one is alike only to a title that's said in it. */
export const isSentence = (words: readonly string[]): boolean => words.length > LONGEST_TITLE;

/** A title's main words with who does the work, where they name only the work. */
export function withDoer(words: readonly string[]): readonly string[] {
  if (kindOf(words) > 0) return words;
  const doing = words.findLastIndex((word) => DOER.has(word));
  return words.map((word, at) => (at === doing ? (DOER.get(word) ?? word) : word));
}
