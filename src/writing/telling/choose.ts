import { isToldInAnother } from '../../questions/language';
import { brokenBy, wordsIn } from '../../questions/rules';
import { opensStock } from '../as-a-letter';
import { echoesIn } from '../echoes';
import { habitsCost, habitsIn, readsAsMachine } from '../habits';
import { shareOf, wordsBeyond } from '../kept';
import { madeUpIn, type MadeUpKind } from '../made-up';
import { any, curled } from '../made-up-words';
import { opensLike } from '../openings';
import { doesNow } from '../still-there';
import { sentencesOf, tellTalesIn } from '../tell-tales';
import { endsBadly, isTold, type Fact, type Telling, type Version } from './telling';
import { asThey } from './they';

/*
 * Which of three versions is the answer (SPEC 4.14: "Code scores them and takes the best"). First
 * what turns one down: something they never gave, a fact of theirs left out, another answer's words,
 * the way an AI writes, a rule of the question's broken. Of the ones left, the one that keeps most
 * of what they gave and has least of an AI's habits.
 */

/** Why a version isn't taken. */
export type Refused =
  | MadeUpKind
  | 'an echo'
  | 'an AI’s habits'
  | 'a fact left out'
  | 'a part left out'
  | 'a rule broken'
  /** Words in brackets, sent in place of a sum or a number, or left for them to fill. */
  | 'a gap'
  /** A job they've left, told as theirs now. */
  | 'a job left, told as now'
  | 'a letter'
  | 'a list'
  | 'nothing';

export interface Judged {
  version: Version;
  /** The answer as it goes in the box. */
  words: string;
  refused: readonly { why: Refused; words: string }[];
  /** The parts of the question it says nothing for, as nothing they gave does: theirs to add. */
  left: readonly string[];
  /** What counts against it, each fault by how much it matters. */
  against: number;
  /** ... less what it keeps of what they gave: the lowest is the best. */
  cost: number;
}

/** What anybody could have written, whatever happened. */
const VAGUE = any(
  'various|several things|some issues?|an issue|the situation|a few things|some problems?',
  'in the end it (?:worked|was) (?:out|fine)|things (?:improved|got better)',
);
/**
 * The question said back before it's answered, which the box is already under: "I'm proudest of".
 * People do it too, so where every version does, it stays.
 */
const SAYS_IT_BACK =
  /^(?:(?:one of )?my proudest |(?:(?:what|something|one of the(?: \p{L}+){1,2}|(?:the|one)(?: \p{L}+){0,2})(?: that)? )?(?:I’m|I am) (?:(?:most|really|very|so|especially|particularly) )?proud)/iu;

/** Not up to the job, which nobody says of themselves on a form. */
const DOUBT = any(
  '(?:wasn’t|not) (?:very |that |really )?(?:confident|good enough|experienced|sure of myself)',
  'too (?:shy|scared)|didn’t trust myself',
);

/** An ending that wasn't all good, owned: "I should have rung them", "which was fair enough". */
const OWNED = any(
  '(?:should|could)(?:’ve| have)|shouldn’t have|my (?:fault|mistake)|on me|fair enough|to be fair',
  'I (?:get|got|see|saw|could see|understood|understand) why|had a point|(?:was|were) right',
  '(?:don’t|didn’t|couldn’t|can’t) (?:really )?blame|wish I(?:’d| had)|bothered me|felt (?:bad|terrible|awful)',
);

/** Words in square brackets, at no word: "[a sum in the thousands of pounds]", "[your role]". */
const BRACKETED = /(?<![\p{L}\p{N}])\[[^\]\n]*\p{L}[^\]\n]*\]/gu;

/** The fewest words in a paragraph: one sentence for each part of a question is a form filled in. */
const FEWEST_IN_PARAGRAPH = 45;

/**
 * The answer's words, in the order it tells them: a story answers a question's parts as they come up,
 * so putting those in the question's order would tell it backwards. A part long enough stands as a
 * paragraph of its own where nothing later goes back to it, and a short one goes on with the next.
 * Bullet points, where the form asks for them, have a line each.
 */
export function wordsOf({ sentences }: Version, isBullets = false): string {
  if (isBullets) {
    return sentences
      .map(({ text }) => text.trim().replace(/^[-*•]\s*/u, ''))
      .filter((text) => text !== '')
      .map((text) => `- ${text}`)
      .join('\n');
  }
  const told = sentences
    .map(({ text, part = 1 }) => ({ text: text.trim(), part }))
    .filter(({ text }) => text !== '');
  const joined = (some: typeof told) => some.map(({ text }) => text).join(' ');
  const isLong = (some: typeof told) => wordsIn(joined(some)).length >= FEWEST_IN_PARAGRAPH;
  const starts = told.reduce<number[]>(
    (all, _, at) => {
      const [before, rest] = [told.slice(0, at), told.slice(at)];
      const isNextPart =
        Math.max(...before.map(({ part }) => part)) < Math.min(...rest.map(({ part }) => part));
      return isNextPart && isLong(told.slice(all.at(-1), at)) && isLong(rest) ? [...all, at] : all;
    },
    [0],
  );
  return starts.map((from, at) => joined(told.slice(from, starts[at + 1]))).join('\n\n');
}

/** The word that opens a German sentence, before its noun: "Der Regen", "Am Abend", "Mein Chef". */
const GERMAN_OPENS =
  /^(?:D(?:er|ie|as|en|em|es)|(?:Ein|Kein|Mein|Unser|Eur|Euer|Dies|Jed|Jen|Sein|Ihr|Viel|Wenig|All|Beid|Mehrer|Manch|Ander|Letzt|Nächst|Welch|Solch|Erst|Zweit|Neu|Gut|Groß|Klein)(?:e[mnrs]?|ige[mnrs]?)?|Zwei|Drei|Vier|Fünf|Sechs|Sieben|Acht|Neun|Zehn|Etwas|Um|Gegen|Trotz|Unter|Über|Durch|Seit|Während|Bis|Ab|Pro|Laut|Statt|Hinter|Neben|Zwischen|Innerhalb|Außerhalb|Wenn|Weil|Als|Dass|Ob|Da|Damit|Bevor|Nachdem|Obwohl|Sobald|Solange|Falls|Und|Aber|Oder|Denn|Doch|Nur|Auch|Sogar|Im|Ins|Am|Ans|In|An|Auf|Aus|Bei|Beim|Mit|Nach|Vor|Von|Vom|Zu|Zum|Zur|Für|Ohne|Wegen) /u;

/**
 * Whether they told it in another language than the answer's: its words are then none of theirs,
 * and only what a version says each sentence is from can say what it keeps.
 */
const isTranslated = ({ facts, language }: Telling): boolean =>
  isToldInAnother(facts.map(({ text }) => text).join('\n'), language);

/**
 * The facts a version leaves out: one no sentence says it's from, or that has next to none of its
 * words there; unless most of its words are in the answer, as an AI can count wrong.
 */
const leftOut = ({ sentences }: Version, words: string, telling: Telling): Fact[] =>
  telling.facts.filter(({ text, tells }, at) => {
    const cited = sentences.some(({ from }) => from.includes(at + 1));
    if (isTranslated(telling)) return !cited;
    const share = shareOf(text, words);
    // What they told at length is never all told again.
    if (tells === 'said') return share < 0.15;
    return cited ? share < 0.1 : share < 0.5;
  });

/** A version with nobody a he or a she that they never said was one. */
const withThey = ({ sentences }: Version, told: string): Version => ({
  sentences: sentences.map((sentence) => ({ ...sentence, text: asThey(sentence.text, told) })),
});

/** Being pleased with it, as they'd have to have said themselves. */
const PLEASED = '(?:proud|proudest|pleased|happy|happiest|glad|chuffed|thrilled)';
const PLEASING = '(?:nice|great|good|lovely|satisfying|rewarding)';
/** How much, and nothing that turns it round: "really", "so very", never "still not". */
const VERY = String.raw`(?:(?:really|very|so|pretty|quite|just|still|also|always|most|super|(?!(?:hard|bare|scarce|near|on)ly)\p{L}+ly) ){0,2}`;
const I_WAS = `I(?:’m| am| was) ${VERY}${PLEASED}`;
const WHICH = '(?:,? which|,? and (?:it|that)|^(?:it|that))';
/**
 * ... and put on the end, where whoever hires reads it as filler: "which I was really happy about",
 * "which still makes me happy", "which was the bit I was proudest of", "which is nice to see".
 */
const PLEASED_AT_THE_END = new RegExp(
  `(?:${[
    String.raw`(?:^|,? (?:and|which|so) )${I_WAS}(?: (?:about|of|with)(?: \p{L}+){0,4})?`,
    `${WHICH} (?:still )?(?:makes|made) me ${VERY}${PLEASED}`,
    `${WHICH} (?:is|was) (?:the (?:bit|part|thing)|what) ${I_WAS}(?: (?:about|of|with))?`,
    `${WHICH} (?:is|was|felt) ${VERY}${PLEASING}(?: to (?:see|hear))?`,
  ].join('|')})[.!]?$`,
  'iu',
);

/** A version that stops on what happened, with no pleasure in it that they never said. */
function endingThere({ sentences }: Version, told: string): Version {
  const last = sentences.at(-1);
  if (
    last === undefined ||
    new RegExp(`(?<!\\p{L})(?:${PLEASED}|${PLEASING})(?!\\p{L})`, 'iu').test(told)
  )
    return { sentences };
  const text = last.text.trim().replace(PLEASED_AT_THE_END, '');
  if (text === last.text.trim()) return { sentences };
  const before = sentences.slice(0, -1);
  // A sentence before it in the same text has its full stop already.
  const kept = text.replace(/[\s.!?]+$/u, '');
  if (kept !== '') return { sentences: [...before, { ...last, text: `${kept}.` }] };
  // The only thing said for its part of the question stays.
  return { sentences: before.some(({ part }) => part === last.part) ? before : sentences };
}

/** One version, held to what they gave and to how a person writes. */
export function judged(written: Version, telling: Telling): Judged {
  const { facts, parts, rules, language, question, examples, beside = [], job, resume } = telling;
  const { where, also = [], unsent } = telling;
  const told = facts.map(({ text }) => text).join('\n');
  const isEnglish = language === 'en';
  const isTheirs = !isTranslated(telling);
  const version = isEnglish && isTheirs ? endingThere(withThey(written, told), told) : written;
  const isBullets = rules.some(({ kind }) => kind === 'bullets');
  const words = wordsOf(version, isBullets);
  const known = [question, resume ?? '', job?.title ?? '', where ?? '', ...also].join('\n');
  const theirs = unsent?.theirs ?? told;
  const habits = habitsIn(words, { theirs: told, isEnglish });
  const left = parts.filter((_, at) => !version.sentences.some(({ part = 1 }) => part === at + 1));
  const refused: { why: Refused; words: string }[] = [
    ...madeUpIn(words, {
      told,
      asked: question,
      ...(resume === undefined ? {} : { resume }),
      known,
      // Their words and the answer's are held together only where they're one language's.
      isEnglish: isEnglish && isTheirs,
      ending: facts.find(({ tells }) => tells === 'ended')?.text ?? '',
      company: job?.company ?? '',
      sums: theirs,
    })
      // German writes every noun as a name is written, so only a name of two words is known for one.
      .filter(
        ({ what, words: said }) =>
          what !== 'a name' || language !== 'de' || said.replace(GERMAN_OPENS, '').includes(' '),
      )
      // "Two" of "deux" can't be told from one made up, so only a figure can.
      .filter(({ what, words: said }) => what !== 'a number' || isTheirs || /\d/u.test(said))
      .map(({ what, words: said }) => ({ why: what, words: said })),
    // Where it was is said in each answer about it.
    ...echoesIn(words, {
      examples,
      answers: where === undefined ? beside : beside.map((one) => one.replaceAll(where, '. ')),
      given: told,
      asked: question,
    }).map((said) => ({
      why: 'an echo' as const,
      words: said,
    })),
    ...leftOut(version, words, telling).map(({ text }) => ({
      why: 'a fact left out' as const,
      words: text,
    })),
    // One they've said nothing for is theirs to add; an answer to less than half of it is none.
    ...(left.length * 2 > parts.length ? left : []).map((part) => ({
      why: 'a part left out' as const,
      words: part,
    })),
    ...brokenBy(words, rules).map(({ why }) => ({ why: 'a rule broken' as const, words: why })),
    ...[...words.matchAll(BRACKETED)]
      .map(([gap]) => gap)
      .filter((gap) => !`${theirs}\n${question}`.includes(gap))
      .map((gap) => ({ why: 'a gap' as const, words: gap })),
    ...(isEnglish && unsent?.hasLeft === true ? sentencesOf(words) : [])
      .filter((sentence) => doesNow(sentence.words))
      .map((sentence) => ({ why: 'a job left, told as now' as const, words: sentence.words })),
  ];
  const turnDown = (why: Refused, said: string) => refused.push({ why, words: said });
  if (words === '') turnDown('nothing', '');
  if (opensStock(words)) turnDown('a letter', words);
  if (!isBullets && version.sentences.some(({ text }) => /^\s*[-*•]\s/mu.test(text)))
    turnDown('a list', words);
  if (readsAsMachine(habits)) {
    turnDown('an AI’s habits', habits.map(({ habit }) => habit).join(', '));
  }
  const against = habitsCost(habits) + 2 * left.length + costOf(version, words, telling);
  return { version, words, refused, left, against, cost: against - 6 * shareOf(told, words) };
}

/** The words of its own that one short thought brings to a story told in theirs. */
const WORDS_OF_A_THOUGHT = 3;

/** What counts against a version, beside its habits. */
function costOf({ sentences }: Version, words: string, telling: Telling): number {
  const { facts, length } = telling;
  const told = facts.map(({ text }) => text).join('\n');
  const known = [told, telling.question, telling.where ?? '', ...(telling.also ?? [])].join('\n');
  const last = sentences.at(-1);
  const count = wordsIn(words).length;
  const said = curled(words);
  const over = Math.max(0, count - length[1], length[0] - count);
  const isToldByThem = isTold(facts);
  return (
    2 * tellTalesIn(words, told, telling.question).flatMap(({ why }) => why).length +
    (opensLike(words, telling.unsent?.openings ?? []) ? 3 : 0) +
    (VAGUE.test(said) ? 1 : 0) +
    (endsBadly(facts) && !OWNED.test(said) ? 1.5 : 0) +
    (DOUBT.test(said) ? 3 : 0) +
    (SAYS_IT_BACK.test(said) ? 2 : 0) +
    // Where it was is what a reader can check.
    (telling.where === undefined || shareOf(telling.where, words) > 0.5 ? 0 : 1) +
    // Every answer of theirs that starts "At Kelpline," is one answer too many.
    (/^At \p{Lu}/u.test(words) ? 0.7 : 0) +
    // It stops on what happened, in a sentence as long as any other.
    (last?.from.length === 0 ? 3 : 0) +
    (wordsIn(last?.text ?? '').length <= 6 ? 1.5 : 0) +
    // Of three told from their own words, the one with the most that aren't is the one that has
    // something in it they never said, of a kind no list of words could have. Only English is
    // known well enough to say which words just join the others.
    (isToldByThem && telling.language === 'en' && !isTranslated(telling)
      ? 0.5 * Math.max(0, wordsBeyond(words, known) - WORDS_OF_A_THOUGHT)
      : 0) +
    0.1 * over
  );
}

/** The most that can count against one that's shown without waiting for another: one serious fault. */
const LITTLE = 3;

/**
 * Whether a version is one to show as it is: nothing in it turned down, every part of the question
 * answered, and little against it.
 */
export const isGoodAsIs = (version: Version, telling: Telling): boolean => {
  const { refused, left, against } = judged(version, telling);
  return refused.length === 0 && left.length === 0 && against <= LITTLE;
};

/** The version to show: the best of those not turned down, or none. */
export function chosen(
  versions: readonly Version[],
  telling: Telling,
): { best?: Judged; all: readonly Judged[] } {
  const all = versions.map((version) => judged(version, telling));
  const [best] = all
    .filter(({ refused }) => refused.length === 0)
    .sort((one, other) => one.cost - other.cost);
  return best === undefined ? { all } : { best, all };
}
