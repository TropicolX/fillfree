import { answerWords, type Standing } from '../bank/standing';
import type { Field } from '../page/snapshot/fields';
import type { NeverGuessed } from './classify';
import { askedIn, fit, fitYesNo, OPTION_KINDS, optionSaying, plain, type Fit } from './fit';

/*
 * The self-ID questions a form asks, answered from what the person saved on "answer once" and
 * fitted to the form's own options by code alone (SPEC 2.3, 2.4).
 */

/** The self-ID questions a saved answer can answer. */
const ANSWERED = new Set<NeverGuessed>([
  'gender',
  'transgender',
  'ethnicity',
  'disability',
  'veteran-status',
]);

/** Whether a saved answer can answer a never-guessed question about who the person is. */
export const isSelfIdAnswered = (topic: NeverGuessed): boolean => ANSWERED.has(topic);

/** Declining to answer, as forms word it, in compared text ("don't" is "don t"). */
const DECLINE =
  /\b(prefer not|decline|don t (wish|want)|do not (wish|want)|choose not|rather not|not to (say|answer|disclose|specify|self identify))\b/;

/**
 * How each self-ID answer reads among a form's options: exactly, as the whole label, or within a
 * longer one. "Prefer not to say" is any way of declining.
 */
const SELF_ID: Readonly<Record<string, { exact: RegExp; within: RegExp }>> = {
  woman: { exact: /^(woman|female|f)$/, within: /\b(woman|female)\b/ },
  man: { exact: /^(man|male|m)$/, within: /\b(man|male)\b/ },
  'non-binary': { exact: /^non binary$/, within: /\bnon binary\b/ },
  'not-say': { exact: DECLINE, within: DECLINE },
};

/** Disability and veteran status, when the options don't start with "yes" or "no". */
const STATUS: Readonly<Record<string, Readonly<Record<string, RegExp>>>> = {
  disability: {
    yes: /\bi (have|had) a disability\b/,
    no: /\bi (do not|don t) have a disability\b/,
  },
  // A veteran, as "answer once" asks it; never a protected veteran, which is narrower. Not a
  // veteran is not one of any kind, but "I am a veteran, but not a protected one"
  // is someone else's answer.
  veteran: {
    yes: /^(?!.*\bnot\b).*\bi am a veteran\b/,
    no: /^(?!.*\bi am a veteran\b).*\bnot a (protected )?veteran\b/,
  },
};

/**
 * Whether a field asks if a veteran is a protected one, in its question or its choices. Being a
 * veteran doesn't say: a form asking that asks them, in a list or a text field alike.
 */
const asksProtected = (field: Field) =>
  [askedIn(field), ...field.options.map((option) => option.label)].some((text) =>
    /\bprotected\b/.test(plain(text)),
  );

/**
 * A self-ID answer fitted: its words in a text field, or its option in a list. A disability or
 * veteran status of yes or no is an option starting with the word, or one saying it.
 */
function selfId(
  field: Field,
  answer: Standing,
  status?: 'disability' | 'veteran',
): Fit | undefined {
  if (field.locked) return undefined;
  const choice = answer.choice;
  if (status === 'veteran' && choice === 'yes' && asksProtected(field)) return undefined;
  if (!OPTION_KINDS.has(field.kind)) return fit(field, answerWords(answer));
  if (status !== undefined && (choice === 'yes' || choice === 'no')) {
    const byWord = fitYesNo(field, choice === 'yes');
    if (byWord !== undefined) return byWord;
    const pattern = STATUS[status]?.[choice];
    const option = pattern === undefined ? undefined : optionSaying(field, pattern, pattern);
    return option === undefined ? undefined : { kind: 'option', option, sure: true };
  }
  const reads = SELF_ID[choice];
  const option = reads === undefined ? undefined : optionSaying(field, reads.exact, reads.within);
  return option === undefined ? undefined : { kind: 'option', option, sure: true };
}

/** Which saved answer a self-ID question is answered by. */
const topicOf: Partial<Record<NeverGuessed, Standing['topic']>> = {
  gender: 'gender',
  ethnicity: 'ethnicity',
  disability: 'disability',
  'veteran-status': 'veteran',
};

/**
 * The saved answer a self-ID question is answered by, where one is. Whether they're transgender
 * has none of its own yet: "prefer not to say" to their gender declines it too, as it did while
 * it was read as a gender question, but their gender itself says nothing about it.
 */
function savedFor(topic: NeverGuessed, saved: readonly Standing[]): Standing | undefined {
  if (topic === 'transgender') {
    const gender = saved.find((each) => each.topic === 'gender');
    return gender?.choice === 'not-say' ? gender : undefined;
  }
  return saved.find((each) => each.topic === topicOf[topic]);
}

/** A self-ID question's saved answer, in words, for the person to see before a list opens. */
export function selfIdWords(topic: NeverGuessed, saved: readonly Standing[]): string | undefined {
  const answer = savedFor(topic, saved);
  return answer === undefined ? undefined : answerWords(answer);
}

/**
 * Whether one of a list's choices could say a self-ID question's saved answer: one is saved, and
 * it's not a veteran's for a question about a protected veteran.
 */
export function selfIdCouldTake(
  field: Field,
  topic: NeverGuessed,
  saved: readonly Standing[],
): boolean {
  const answer = savedFor(topic, saved);
  if (answer === undefined) return false;
  if (answer.topic === 'veteran') return answer.choice !== 'yes' || !asksProtected(field);
  return true;
}

/**
 * A self-ID question answered from what the person saved, as they chose to say it: their gender,
 * ethnicity, disability and veteran status. Nothing when none is saved or no one option says it.
 */
export function selfIdFit(
  field: Field,
  topic: NeverGuessed,
  saved: readonly Standing[],
): Fit | undefined {
  const answer = savedFor(topic, saved);
  if (answer === undefined) return undefined;
  const status =
    answer.topic === 'disability' || answer.topic === 'veteran' ? answer.topic : undefined;
  return selfId(field, answer, status);
}
