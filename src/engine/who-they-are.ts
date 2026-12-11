import { word } from '../questions/wording';
import { NEVER_GUESSED_ASKED, NEVER_GUESSED_ELSEWHERE } from './classify';
import { isSelfIdAnswered } from './self-id';

/*
 * Whether a closed question asks who the person is (their gender, being transgender, ethnicity or
 * race, sexual orientation, religion, pronouns, disability or veteran status), read from its words
 * and its choices whatever the classifier made of it, so code can keep it out of a request to a
 * model however the form words it.
 */

/** How forms ask each of those, in English and in the other languages fillfree writes in. */
const ASKED = [...NEVER_GUESSED_ASKED, ...NEVER_GUESSED_ELSEWHERE]
  .filter(([topic]) => isSelfIdAnswered(topic))
  .flatMap(([, wordings]) => wordings);

/** Choices that say who someone is, under a question that may not: "Woman", "She/her", "Sikh". */
const SAYS_WHO = word(
  [
    'male|female|man|woman|men|women|non-?binary|genderqueer|agender|cis(gender)?',
    'she/her|he/him|they/them',
    'gay|lesbian|bisexual|heterosexual|asexual|pansexual|queer',
    'christian|muslim|jewish|hindu|buddhist|sikh|atheist|agnostic',
  ].join('|'),
);

const asks = (words: string) => {
  const lower = words.toLowerCase();
  return ASKED.some((wording) => wording.test(lower));
};

/** Whether a question, by its words or any of its choices, asks who the person is. */
export function asksWhoTheyAre(question: string, choices: readonly string[]): boolean {
  return (
    asks(question) || choices.some((choice) => asks(choice) || SAYS_WHO.test(choice.toLowerCase()))
  );
}
