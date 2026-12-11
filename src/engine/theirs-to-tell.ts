import { word } from '../questions/wording';
import { NEVER_GUESSED_ASKED, NEVER_GUESSED_ELSEWHERE } from './classify';

/*
 * Whether a closed question asks what only the person tells: any question fillfree never
 * guesses (who they are, their age, a criminal record, their health or what they care for, what
 * they'd need at an interview, work rights, sponsorship, salary and the rest). Read from its words
 * and its choices whatever the classifier made of it, so code can keep it out of a request to a
 * model however the form words it.
 */

/** How forms ask each of those, in English and in the other languages fillfree writes in. */
const ASKED = [...NEVER_GUESSED_ASKED, ...NEVER_GUESSED_ELSEWHERE].flatMap(
  ([, wordings]) => wordings,
);

/**
 * Choices that say who someone is, under a question that may not: "Woman", "She/her", "Sikh",
 * "Asian".
 */
const SAYS_WHO = word(
  [
    'male|female|man|woman|men|women|non-?binary|genderqueer|agender|cis(gender)?',
    'she/her|he/him|they/them',
    'gay|lesbian|bisexual|heterosexual|asexual|pansexual|queer',
    'christian|muslim|jewish|hindu|buddhist|sikh|atheist|agnostic',
    'white|black|asian|african( american)?|caucasian|indigenous|aboriginal|native american',
    'pacific islander|alaska native|first nations|m[eé]tis|inuit|multiracial|mixed race',
    'two or more races',
  ].join('|'),
);

const asks = (words: string) => {
  const lower = words.toLowerCase();
  return ASKED.some((wording) => wording.test(lower));
};

/** Whether a question, by its words or any of its choices, asks what only the person tells. */
export function isTheirsToTell(question: string, choices: readonly string[]): boolean {
  return (
    asks(question) || choices.some((choice) => asks(choice) || SAYS_WHO.test(choice.toLowerCase()))
  );
}
