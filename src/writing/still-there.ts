import { sentencesOf, type Sentence } from './tell-tales';
import { timingOf } from './tense';
import type { Answering } from './write';

/*
 * A job they've left, never told as theirs now (SPEC 4.14: "a story from a past job is told in the
 * past tense"; 2.4: never invent facts about them): a draft's sentence that has them doing now
 * what they did at a job they've left.
 */

/** A moment that's now, where the present is right in any story: "now I always check twice". */
const NOW = /\b(?:now|today|these days|nowadays|since then|ever since|to this day)\b/i;

/** "I" or "we", with "am" or "are" (or "'m", "'re") where they come: "I", "we're", "I am". */
const SUBJECT = /\b(?:I|[Ww]e)(?:['’](m|re)|\s+(am|are))?(?=\s)/g;

/** The next word, whole where it has a hyphen, with "n't" where it has it: "re-ran", "wasn’t". */
const NEXT = /^\s+([A-Za-z]+(?:-[A-Za-z]+)*)(n?['’]t\b)?/;

/** A word as a verb: a hyphenated one by its last part, "double-checked" as "checked". */
const verbOf = (word: string): string => word.slice(word.lastIndexOf('-') + 1);

/**
 * Words of how or when that come before the verb: "I then trained", "we never miss". And of so,
 * since or perhaps, which a word in "ly" isn't: "I therefore wrote", "we since moved".
 */
const HOW_OR_WHEN = new Set(
  (
    'also still always often sometimes never ever then first once soon later again already ' +
    'even just only rather quite both all each together almost too instead somehow seldom ' +
    'therefore thus hence further twice afterwards afterward meanwhile nevertheless nonetheless ' +
    'likewise indeed perhaps maybe next since earlier last'
  ).split(' '),
);

/** Verbs that end in "ly", so aren't words of how: "I rely on the skipper". */
const LY_VERBS = new Set(
  'apply reply rely supply fly multiply comply imply rally tally'.split(' '),
);

/**
 * Words of an aside between "I" and the verb, or that say "I" again: "we as a crew ran it", "I
 * myself rang", "I alone kept watch", "I not only ran".
 */
const ASIDE = new Set('myself ourselves alone not as a an the'.split(' '));

const isHowOrWhen = (word: string): boolean =>
  HOW_OR_WHEN.has(word) || (word.endsWith('ly') && !LY_VERBS.has(word));

/** The word taken for the verb, and what came before and after it. */
interface Verb {
  word: string;
  /** Whether it's negative, as "wasn’t", "couldn’t" or "don’t" is. */
  not: boolean;
  /** Whether an aside came between it and "I", so it may not be the verb. */
  aside: boolean;
  rest: string;
}

/**
 * The word that says what they do, after any words of how or when and, where `asides` says, any
 * aside: none where the sentence has no word after them. After "I'm" there's no aside: "the" in
 * "I'm the one" is what they are.
 */
function verbIn(after: string, asides: boolean): Verb | undefined {
  let rest = after;
  let aside = false;
  for (;;) {
    const next = NEXT.exec(rest);
    if (next === null) return undefined;
    const word = (next[1] ?? '').toLowerCase();
    rest = rest.slice(next[0].length);
    if (asides && ASIDE.has(word)) aside = true;
    else if (!isHowOrWhen(word)) return { word, not: next[2] !== undefined, aside, rest };
  }
}

/**
 * Whether a past form comes within the next three words, before a comma or a stop: after an
 * aside, the word taken for the verb then wasn't it ("we as a crew ran it", where "crew" was).
 */
function pastSoonAfter(rest: string): boolean {
  let words = rest;
  for (let count = 0; count < 3; count += 1) {
    const next = NEXT.exec(words);
    if (next === null) return false;
    if (isPast(verbOf((next[1] ?? '').toLowerCase()))) return true;
    words = words.slice(next[0].length);
  }
  return false;
}

/**
 * The past forms that don't end in "ed": every irregular verb's, British "learnt" and "spelt"
 * among them. A form the same now and then ("put", "set", "read") counts as past.
 */
const PAST = new Set(
  (
    'arose awoke was were bore beat became began bent bet bid bit bled blew bound broke bred ' +
    'brought broadcast built burnt burst bought cast caught chose clung came cost crept cut dealt ' +
    'dug dove did drew dreamt drank drove dwelt ate fell fed felt fit fought found fled flung flew ' +
    'forbade forgot forgave forsook froze got gave went ground grew hung had heard hid hit held ' +
    'hurt kept knelt knit knew laid lay led leant leapt learnt left lent let lit lost made meant ' +
    'met paid pled put quit read rid rode rang rose ran said saw sought sold sent set shook shed ' +
    'shone shot shrank shut sang sank sat slew slept slid slung slit smelt spoke sped spelt spent ' +
    'spilt spun spat split spoilt spread sprang stood stole stuck stung stank strode struck strung ' +
    'strove swore swept swam swung took taught tore told thought threw thrust trod understood ' +
    'woke wore wove wept won wound wrung wrote'
  ).split(' '),
);

/** What a past form can start with and stay past: "withdrew" is "drew", "upheld" is "held". */
const PREFIX = /^(?:re|over|under|out|with|up|mis|fore|un)(?=[a-z]{2})/;

/** Whether a word after "I" is a past form: "trained", "ran", "learnt", "overheard". */
const isPast = (word: string): boolean =>
  word.endsWith('ed') || PAST.has(word) || PAST.has(word.replace(PREFIX, ''));

/**
 * Words after "I" that aren't something they do now: what may be ("would", "can"), what was
 * ("have" done), and what they think or feel, which is theirs whatever the job. What they don't
 * do, didn't or wasn't is never now either.
 */
const NOT_DONE_NOW = new Set(
  (
    'would will could can should might may must shall do have has ' +
    'think know believe feel remember recall see find hope love like enjoy want care understand ' +
    'mean guess wish prefer try tend value miss appreciate learn admire owe doubt agree need'
  ).split(' '),
);

/**
 * After "I'm" or "we are": a role or a doing ("the one", "in charge", "running"), not a feeling,
 * nor "something" or "nothing".
 */
const BEING = /^(?:the|a|an|in|responsible|part|\w+ing)$/i;

/** Whether some words have them doing something now, in the present: "I run the night rota". */
export function doesNow(words: string): boolean {
  if (NOW.test(words)) return false;
  return [...words.matchAll(SUBJECT)].some((said) => {
    const being = said[1] !== undefined || said[2] !== undefined;
    const verb = verbIn(words.slice(said.index + said[0].length), !being);
    if (verb === undefined || verb.not) return false;
    const word = verbOf(verb.word);
    if (being) return BEING.test(word) && !word.endsWith('thing');
    if (isPast(word) || NOT_DONE_NOW.has(word)) return false;
    return !(verb.aside && pastSoonAfter(verb.rest));
  });
}

/**
 * The sentences of a draft that tell a job they've left as theirs now: none where the story isn't
 * at one (`timingOf`), and none with a moment now in it.
 */
export const leftAsNow = (draft: string, { entry, jobs }: Answering): Sentence[] =>
  timingOf(entry, jobs) === 'left' ? sentencesOf(draft).filter(({ words }) => doesNow(words)) : [];
