import { answerLanguage } from '../../questions/language';
import { rulesOf, type Rule } from '../../questions/rules';
import type { Checked } from '../checked';
import { EXAMPLES } from '../examples';
import type { Rewritten } from '../not-quite';
import type { Ask } from '../rewrite';
import { withinRules, type Length } from '../telling/length';
import { fitOf, isGoodAsIs, type Fit } from './fit';
import { orderFor, tappedTask, type ModelAnswers, type Tapped, type TappedStep } from './tapped';

/*
 * An answer from what somebody tapped on a question's card (SPEC 4.14): what's known is made ready
 * for the request, and what comes back is held to it. Where neither answer can be shown it's asked
 * for once more, saying what was wrong, and then no more, as a free AI has few requests a day.
 */

/** What an answer is written from, as the panel has it. */
export interface AnswerFrom {
  question: string;
  /** The most characters the field takes, where it says. */
  maxLength?: number;
  /** What the form says under the question, whose rules the answer keeps too. */
  hint?: string;
  steps: readonly TappedStep[];
  job?: { title: string; company: string; posting: string };
  resume?: string;
  /** What they gave and their resume with every sum as told, which code alone reads. */
  sums?: string;
  beside?: readonly string[];
  voice?: readonly string[];
  /** How many of the form's answers are written already: each is told in another order. */
  at?: number;
  /** What they found wrong with the last one, where "Not quite me" has it written again. */
  found?: Rewritten;
}

const MOST_TRIES = 2;
/** How much of its length an answer they found too long has the next time. */
const SHORTER = 0.65;
/** The most of what was wrong that's said. */
const MOST_WRONG = 8;

/** How long an answer runs: told at some length, where it's only which or whether, or briefly. */
const FULL: Length = [70, 120];
const WHICH: Length = [50, 90];
const BRIEF: Length = [30, 60];

/** "Which … have you used?", "Have you worked with …?": a yes, a no or a name, and its context. */
const ONLY_WHICH =
  /^(?:which|have you|do you|did you|are you|what (?:tools|systems|software|languages|frameworks))\b/i;
/** Words on the answer itself: "at short notice", "a line of cooks" and "brief a team" are about the work. */
const ASKS_FOR_SHORT = new RegExp(
  String.raw`\b(?:${[
    'briefly|concisely|in a few words',
    String.raw`in brief(?! (?:an?|the|my|our|your)\b)|in short(?=,|[.?]?$)`,
    '(?:brief|short|concise) (?:answer|summary|description|details|paragraph|explanation|overview|example|note)',
    String.raw`(?:one|two|[12](?:\s?[–-]\s?[23])?|a few|a couple of)(?: short)? (?:lines?|sentences?)\b(?! of\b)`,
    String.raw`(?:in|write|give us|add) a (?:short )?(?:line|sentence)\b(?! of\b)`,
  ].join('|')})`,
  'i',
);

/**
 * The length for an answer, from what its question asks and its box takes, and shorter than that
 * where they found the last one too long.
 */
export function lengthOf(question: string, rules: readonly Rule[], found?: Rewritten): Length {
  const asked = question.trim();
  const length = ASKS_FOR_SHORT.test(asked) ? BRIEF : ONLY_WHICH.test(asked) ? WHICH : FULL;
  const within = withinRules(length, rules);
  if (found !== 'long') return within;
  // Shorter than the last one was asked to be, which a small box had cut already.
  const [least, most] = within;
  return withinRules([Math.round(least * SHORTER), Math.round(most * SHORTER)], rules);
}

/** What the request is made from, with what code decides: its length, its order, its rules. */
export function tappedOf(from: AnswerFrom): Tapped {
  const { question, maxLength, hint = '', steps, at = 0, found } = from;
  const { job, resume, sums, beside, voice } = from;
  const limits = maxLength === undefined ? {} : { maxLength };
  const rules = [...rulesOf(question, limits), ...(hint === '' ? [] : rulesOf(hint))];
  return {
    question,
    rules,
    language: answerLanguage(question, job?.posting),
    steps,
    length: lengthOf(question, rules, found),
    order: orderFor(question, at),
    examples: EXAMPLES,
    ...(job === undefined ? {} : { job }),
    ...(resume === undefined ? {} : { resume }),
    ...(sums === undefined ? {} : { sums }),
    ...(beside === undefined ? {} : { beside }),
    ...(voice === undefined ? {} : { voice }),
    ...(found === undefined ? {} : { found }),
  };
}

/**
 * The answer, from the person's AI (`ask` runs each request): the first that's good as it is, which
 * is all anybody waits for, or the better of the two, or of two more where neither could be shown.
 * Nothing where the first request fails, and the card then offers what they gave it.
 */
export async function answerTapped(from: AnswerFrom, ask: Ask): Promise<Checked | undefined> {
  const first = tappedOf(from);
  let tapped = first;
  for (let tried = 1; tried <= MOST_TRIES; tried += 1) {
    let answers: ModelAnswers;
    try {
      answers = await ask(tappedTask(tapped, (answer) => isGoodAsIs(answer, first)));
    } catch {
      return tried === 1 ? undefined : { ok: false, why: 'none good enough' };
    }
    const fits = answers.versions.map(({ answer }) => fitOf(answer, first));
    const best = bestOf(fits);
    // One that breaks a rule of the form's is never the best: it can't be shown.
    if (best !== undefined) return { ok: true, words: best.words, broken: [] };
    tapped = {
      ...first,
      wrong: [...new Set(fits.flatMap(({ refused }) => refused))].slice(0, MOST_WRONG),
    };
  }
  return { ok: false, why: 'none good enough' };
}

/** The best of those that can be shown. */
const bestOf = (fits: readonly Fit[]): Fit | undefined =>
  fits
    .filter(({ refused }) => refused.length === 0)
    .toSorted((one, other) => one.against - other.against)[0];
