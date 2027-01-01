import { isNamed } from '../../bank/entry';
import { given, stepsOf } from '../../bank/steps';
import { numbersIn } from '../../questions/facts';
import { partsOfStory } from '../../questions/parts-story';
import { brokenBy } from '../../questions/rules';
import { storyKindOf } from '../../questions/themes';
import type { Checked } from '../checked';
import { EXAMPLES } from '../examples';
import { hasGeneralSums, hasUnconfirmed, SUMS_WORDS, UNCONFIRMED_WORDS } from '../figures';
import { isFromResume } from '../from-resume';
import { isFromTaps } from '../from-taps';
import { shareOf } from '../kept';
import type { Ask } from '../rewrite';
import { timingOf } from '../tense';
import {
  askedOf,
  asksFit,
  confirmedIn,
  FOUND_WORDS,
  sayingElse,
  sayingOf,
  theirWords,
  TIMING_WORDS,
  whenWords,
  type Answering,
} from '../write';
import { chosen, isGoodAsIs, type Judged, type Refused } from './choose';
import { lengthFor } from './length';
import { nextShape } from './shapes';
import { isTold, tellTask, type Fact, type Telling, type Version, type Versions } from './telling';

/*
 * A story they've told, written as an answer (SPEC 4.14, "Answers that sound like a person wrote
 * them"): what's known is made ready for the request that tells it three ways, and what comes back
 * is held to what they gave. Where none of the three can be taken it's asked for once more, saying
 * what was wrong; and then no more, as a free AI has few requests a day.
 */

/** The most of their other stories shown, and of the answers already on the form. */
const MOST_STORIES = 2;
const MOST_BESIDE = 4;
/** How many times it's asked for: a free AI has few requests a day. */
const MOST_TRIES = 2;
/** The most of what was wrong with the last three that's said. */
const MOST_WRONG = 8;
/** How much of a fact their words have where they've said it already, so it isn't given twice. */
const SAID_ALREADY = 0.75;

/**
 * Whether an answer is told from a story: not one said again in a tone, nor one with parts of the
 * question kept apart, nor a line of their resume or a few taps.
 */
export const tellsStory = (answering: Answering): boolean => {
  const { entry, tone, theirParts = [], leftToThem = [] } = answering;
  return (
    entry.shelf === 'stories' &&
    tone === undefined &&
    theirParts.length === 0 &&
    leftToThem.length === 0 &&
    !isFromResume(entry) &&
    !isFromTaps(entry)
  );
};

/** An ending as it happened: what came of it for them is theirs to say, and no part of a story. */
const asItEnded = (tap: string): string => tap.replace(/,? and I learned something$/u, '');

/** Whether their words say a fact already: most of its own words, and every number in it. */
function isSaid(fact: string, words: string): boolean {
  const said = numbersIn(words);
  return shareOf(fact, words) >= SAID_ALREADY && [...numbersIn(fact)].every((one) => said.has(one));
}

/**
 * A story's facts: their words, or each step they tapped, what they confirmed that those don't say,
 * and how it ended.
 */
function factsOf(answering: Answering): Fact[] {
  const { entry } = answering;
  const { facts, taps } = entry;
  const theirs = sayingOf(answering);
  const told = confirmedIn(answering);
  const words = theirs(told);
  const steps = stepsOf(entry);
  // Told apart as they gave them: a sum said by how big it is has no number left to tell it by.
  const details = facts
    .filter(({ confirmed, text }) => confirmed && !isSaid(text, told))
    .map(({ text }) => theirs(text));
  return [
    ...(steps === undefined
      ? words === ''
        ? []
        : [{ tells: 'said' as const, text: words }]
      : given(steps).map(({ step, words: one, by }) => ({
          tells: step,
          text: theirs(confirmedIn({ ...answering, entry: { ...entry, words: one } })),
          ...(by === 'them' ? { isTheirs: true } : {}),
        }))),
    ...details.map((text) => ({ tells: 'detail' as const, text })),
    ...taps.map((tap) => ({ tells: 'ended' as const, text: asItEnded(tap) })),
  ];
}

/** What a story is told from: all of it fit to send, but what `unsent` keeps for code. */
export function tellingOf(answering: Answering): Telling {
  const {
    question,
    entry,
    shown = {},
    voice = [],
    changes = [],
    jobs,
    found,
    openings,
  } = answering;
  // Never sent to any model (SPEC 4.14), whatever picked it.
  if (entry.private) throw new Error('A private entry is never sent to a model.');
  const { parts, rules, language } = askedOf(answering);
  const facts = factsOf(answering);
  // A story may keep its sums as told. What isn't that story never does.
  const theirs = sayingElse(answering);
  const when = whenWords(entry.when);
  const timing = timingOf(entry, jobs);
  const stories = (shown.stories ?? [])
    .filter((story) => !story.private && story.id !== entry.id && story.words !== '')
    .slice(0, MOST_STORIES)
    .map((story) => sayingOf(answering, story)(confirmedIn({ question, entry: story })));
  const said = facts.map(({ text }) => text).join('\n');
  const where = entry.where ?? undefined;
  const isPlace = where !== undefined && isNamed(where);
  const also = [
    // "Outside work" says what it was and names nowhere, so no answer has to say it.
    where === undefined || isPlace ? undefined : `Where it happened: ${where.name}.`,
    when === undefined ? undefined : `When: ${when}.`,
    timing === undefined ? undefined : TENSE_WORDS[timing],
    found === undefined ? undefined : FOUND_WORDS[found],
    hasGeneralSums(said) ? SUMS_WORDS : undefined,
    hasUnconfirmed(said) ? UNCONFIRMED_WORDS : undefined,
  ].filter((line) => line !== undefined);
  return {
    question,
    parts: partsOfStory(parts, language),
    rules,
    language,
    facts,
    shape: nextShape(storyKindOf(question), shown.used ?? [], entry.id),
    length: lengthFor(
      facts.map(({ text }) => text),
      rules,
      isTold(facts),
    ),
    examples: EXAMPLES,
    ...(shown.job === undefined ? {} : { job: shown.job }),
    ...(answering.resume === undefined
      ? {}
      : { resume: sayingElse(answering, answering.resume)(answering.resume) }),
    stories,
    beside: (shown.beside ?? []).slice(-MOST_BESIDE).map(theirs),
    voice: voice.map(theirs),
    changes: changes.map(({ drafted, filled }) => ({
      drafted: theirs(drafted),
      filled: theirs(filled),
    })),
    ...(isPlace ? { where: where.name } : {}),
    also,
    isClose: answering.polish === 'close',
    asksFit: asksFit(answering),
    unsent: {
      theirs: [theirWords(answering), ...entry.facts.map(({ text }) => text)].join('\n'),
      openings: openings ?? [],
      hasLeft: timing === 'left',
    },
  };
}

/**
 * The tense a story's told in: what happened is over, wherever they work now. "We spend a week
 * mapping every message", of a week that's long gone, is nobody's way of telling it.
 */
const TENSE_WORDS: typeof TIMING_WORDS = {
  ...TIMING_WORDS,
  'their job now':
    'It was in the job they have now. Tell what happened in the past tense, and only what’s still so today in the present.',
  'going on':
    'It’s still going on. Tell what has happened in the past tense, and only what’s still so today in the present.',
};

/** What was wrong with a version, as the next request says it. */
const WRONG: Readonly<Record<Refused, (words: string) => string>> = {
  'a number': (words) => `“${words}”: they gave no such number`,
  'a name': (words) => `“${words}”: they named no such person or place`,
  'a person': (words) => `“${words}”: nobody like that was in it`,
  'he or she': (words) => `“${words}”: they never said, so it’s “they”`,
  'something done': (words) => `“${words}”: they didn’t say that happened`,
  'a length of time': (words) => `“${words}”: they didn’t say how long it took`,
  'a result': (words) => `“${words}”: they didn’t say that came of it`,
  'a bigger part': (words) => `“${words}”: they didn’t say they did that much`,
  'a better ending': () => 'an ending better than the one they gave',
  'their product': (words) => `“${words}”: they never said they use what the company makes`,
  'an echo': (words) => `“${words}”: somebody else’s words`,
  'an AI’s habits': (words) => `it read as a machine’s: ${words}`,
  'a fact left out': (words) => `it left this out: ${words}`,
  'a part left out': () => 'a part of the question had no answer',
  'a rule broken': (words) => `it broke what the form asks: ${words}`,
  'a gap': (words) => `“${words}”: words in brackets`,
  'a job left, told as now': () => 'it’s a job they’ve left, told as theirs now',
  'a letter': () => 'it opened as a letter does',
  'a list': () => 'it was a list',
  nothing: () => 'it was empty',
};

/** What was wrong with all of them, each thing once. */
const wrongWith = (all: readonly Judged[]): string[] =>
  [
    ...new Set(all.flatMap(({ refused }) => refused.map(({ why, words }) => WRONG[why](words)))),
  ].slice(0, MOST_WRONG);

/**
 * A story as an answer, from the person's AI (`ask` runs each request): the first of three that's
 * good as it is, which is all anybody waits for, or the best of them where none is, or of
 * three more. Where every one still breaks a rule of the question's and nothing else, the best of
 * those, with the rule for the card to say. Nothing where the first request fails, and the card
 * then offers their own words.
 */
export async function tellStory(answering: Answering, ask: Ask): Promise<Checked | undefined> {
  const first = tellingOf(answering);
  const shape = first.shape.id;
  const isEnough = (version: Version) => isGoodAsIs(version, first);
  const turnedDown: Judged[] = [];
  let telling = first;
  for (let tried = 1; tried <= MOST_TRIES; tried += 1) {
    let answer: Versions;
    try {
      answer = await ask(tellTask(telling, isEnough));
    } catch {
      if (tried === 1) return undefined;
      break;
    }
    if (answer.fits === false) return { ok: false, why: 'not an answer to it' };
    const { best, all } = chosen(answer.versions, telling);
    if (best !== undefined)
      return { ok: true, words: best.words, broken: [], shape, left: best.left };
    turnedDown.push(...all);
    telling = { ...first, asksFit: false, wrong: wrongWith(all) };
  }
  const [over] = turnedDown
    .filter(({ refused }) => refused.every(({ why }) => why === 'a rule broken'))
    .sort((one, other) => one.cost - other.cost);
  return over === undefined
    ? { ok: false, why: 'none good enough' }
    : {
        ok: true,
        words: over.words,
        broken: brokenBy(over.words, first.rules),
        shape,
        left: over.left,
      };
}
