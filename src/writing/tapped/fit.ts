import { isToldInAnother } from '../../questions/language';
import { brokenBy, isBulleted, wordsIn } from '../../questions/rules';
import { commonRuns } from '../../questions/shared-phrases';
import { wordsOf } from '../../questions/phrase-words';
import { opensStock } from '../as-a-letter';
import { echoesIn } from '../echoes';
import { habitsCost, habitsIn, readsAsMachine } from '../habits';
import { shareOf, stemsOf } from '../kept';
import { isSureIn, madeUpIn, type MadeUpKind } from '../made-up';
import { namesIn } from '../people';
import { sentencesOf } from '../tell-tales';
import { asThey } from '../telling/they';
import { givenAt, hasScene, type Tapped } from './tapped';

/*
 * Whether an answer written from taps is one to show (SPEC 2.4, 4.14: enforced in code, not
 * prompts): nothing in it that neither the card nor the resume says, what happened told and not
 * passed over, and nothing of how an AI writes.
 */

export interface Fit {
  /** The answer as it goes in the box. */
  words: string;
  /** Why it isn't shown, as the next request says it: none where it can be. */
  refused: readonly string[];
  /** What counts against one that can be shown. */
  against: number;
}

/** What of `madeUpIn` turns an answer down here, and how the next request says each. */
const MADE_UP: Partial<Readonly<Record<MadeUpKind, string>>> = {
  'a number': 'they gave no such number',
  'a name': 'they named no such person, place or thing',
  'a person': 'nobody like that was in it',
  'a length of time': 'they didn’t say how long it took',
  'a result': 'they didn’t say that came of it',
  'their product': 'they never said they use what the company makes',
};

/** How much of a scene, and of their own words, an answer has to have for it to be told. */
const SCENE_TOLD = 0.35;
const TYPED_TOLD = 0.4;
/** The fewest words of their own that can be looked for: "Nope" is said in an answer another way. */
const FEWEST_TYPED = 3;
/** The words in a row that are a line of the resume, and not how anybody says it. */
const OF_THE_RESUME = 6;
/** The most that can count against one that's shown without waiting for the other. */
const LITTLE = 3;

/** An answer as plain text: no bold, no quotes round it, and one empty line between paragraphs. */
export const plain = (answer: string): string =>
  answer
    .replace(/\*\*(?=\S)([^*\n]+?)(?<=\S)\*\*/g, '$1')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{2,}/g, '\n\n')
    .trim()
    .replace(/^["“]([^"“”]*)["”]$/, '$1')
    .replace(/'/g, '’');

/** What they gave without its sums, which are sent by their size and told in words of their own. */
const unsized = (said: string) => said.replace(/\[a sum [^\]]*\]/gu, ' ');

/**
 * What they gave that an answer leaves out: the thing that happened, or what they typed. None of
 * what was said in another language than the answer's, as none of its words are in it however well
 * it's told.
 */
function leftOut(words: string, { steps, language }: Tapped): string[] {
  const canLook = (said: string) => !isToldInAnother(said, language);
  const scenes = steps.flatMap(({ tapped }) =>
    tapped.flatMap(({ name, scene }) =>
      scene !== undefined && canLook(scene) && shareOf(unsized(scene), words) < SCENE_TOLD
        ? [name]
        : [],
    ),
  );
  const isManyScenes = steps.some(
    ({ tapped }) => tapped.filter(({ scene }) => scene !== undefined).length > 1,
  );
  const typed = steps.flatMap(({ typed: said = '' }) =>
    stemsOf(unsized(said)).size >= FEWEST_TYPED &&
    canLook(said) &&
    shareOf(unsized(said), words) < TYPED_TOLD
      ? [said.trim()]
      : [],
  );
  // Of several they tapped together, each may go by quickly.
  return [...(isManyScenes ? [] : scenes), ...typed];
}

/** Whether a name is one they gave, whole, with the word a sentence of the answer starts on before it. */
const isOnlyItsStart = (name: string, words: string, told: string): boolean => {
  const [, ...rest] = name.split(' ');
  return (
    namesIn(told).includes(rest.join(' ')) &&
    sentencesOf(words).some((sentence) => sentence.words.startsWith(name))
  );
};

/** One answer, held to what they gave and to how a person writes. */
export function fitOf(answer: string, tapped: Tapped): Fit {
  const {
    question,
    rules,
    language,
    steps,
    resume = '',
    sums,
    job,
    beside = [],
    examples,
  } = tapped;
  const isEnglish = language === 'en';
  const given = steps.map(givenAt).join('\n');
  // A line typed in another language is outweighed by the taps, so each is looked at alone as well.
  const isTheirs = [given, ...steps.map(({ typed = '' }) => typed)].every(
    (said) => !isToldInAnother(said, language),
  );
  const told = [given, resume].join('\n');
  const written = plain(answer);
  const words = isEnglish ? asThey(written, told) : written;
  const habits = habitsIn(words, { theirs: given, isEnglish });
  const isBullets = rules.some(({ kind }) => kind === 'bullets');
  // A numbered list counts its own points, and no more than that.
  const madeUp = madeUpIn(words.replace(/^[ \t]*\d+[.)](?=[ \t])/gmu, '-'), {
    told,
    asked: question,
    known: [question, job?.title ?? ''].join('\n'),
    company: job?.company ?? '',
    ...(sums === undefined ? {} : { sums }),
    // Their words and the answer's are held together only where they're one language's.
    isEnglish: isEnglish && isTheirs,
  }).flatMap((one) => {
    const why = MADE_UP[one.what];
    if (why === undefined || !isSureIn(language, one, isTheirs)) return [];
    // "Mostly React" is how a sentence starts, and a name they gave.
    if (one.what === 'a name' && isOnlyItsStart(one.words, words, told)) return [];
    return [`“${one.words}”: ${why}`];
  });
  const refused = [
    ...(words === '' ? ['it was empty'] : []),
    ...madeUp,
    ...echoesIn(words, { examples, answers: beside, given: told, asked: question }).map(
      (said) => `“${said}”: another answer’s words`,
    ),
    ...leftOut(words, tapped).map((left) => `it left this out: ${left}`),
    ...brokenBy(words, rules).map(({ why }) => `it broke what the form asks: ${why}`),
    ...(opensStock(words) ? ['it opened as a letter does'] : []),
    ...(!isBullets && isBulleted(words) ? ['it was a list'] : []),
    ...(/\[[^\]\n]*\p{L}[^\]\n]*\]/u.test(words) ? ['it had words in brackets'] : []),
    ...(readsAsMachine(habits)
      ? [`it read as a machine’s: ${habits.map(({ habit }) => habit).join(', ')}`]
      : []),
  ];
  const [least, most] = tapped.length;
  const count = wordsIn(words).length;
  const ofResume = commonRuns(wordsOf(words), wordsOf(resume), OF_THE_RESUME).length;
  const isThin = hasScene(steps) && count < least * 0.75;
  return {
    words,
    refused,
    against:
      habitsCost(habits) +
      1.5 * ofResume +
      0.1 * Math.max(0, count - most, least - count) +
      (isThin ? 2 : 0),
  };
}

/** Whether an answer is one to show as it is, with no other to wait for. */
export const isGoodAsIs = (answer: string, tapped: Tapped): boolean => {
  const { refused, against } = fitOf(answer, tapped);
  return refused.length === 0 && against <= LITTLE;
};
