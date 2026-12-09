/**
 * What an open question asks for (SPEC 4.14, "Sorting each question"), which decides how it's
 * answered: a story for "a time when", what they told fillfree before for the others, and never a
 * guess for a sensitive one (2.4).
 */
export const QUESTION_KINDS = [
  'a-time-when',
  'how-you-work',
  'why',
  'opinion',
  'skill-check',
  'about-you',
  'sensitive',
  'factual',
] as const;

export type QuestionKind = (typeof QUESTION_KINDS)[number];
