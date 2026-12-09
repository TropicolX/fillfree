/*
 * A degree by what it means, not how it's written: a resume's "B.A." is the "Bachelor's" a
 * form's list offers. Only the level is read, so a list offering "Bachelor of Arts" and "Bachelor
 * of Science" both has no one choice for it, and the person picks.
 */

/** How far a degree goes. */
export type DegreeLevel = 'associate' | 'bachelor' | 'master' | 'doctorate';

/** Each level, as degrees are written at the start of their words, dots and case aside. */
const LEVELS: readonly (readonly [DegreeLevel, RegExp])[] = [
  ['associate', /^(associates?|aa|as|aas|aat)\b/],
  ['bachelor', /^(bachelors?|ba|bs|bsc|bba|bfa|beng|bed|bcom|ab|llb)\b/],
  ['master', /^(masters?|ma|ms|msc|mba|mfa|meng|med|mphil|mres|llm)\b/],
  ['doctorate', /^(doctors?|doctorates?|doctoral|phd|dphil|edd)\b/],
];

/** A degree's level by its words ("B.A. Design", "Master's degree", "Ph.D."), or none. */
export function degreeLevel(words: string): DegreeLevel | undefined {
  const written = words.replace(/[.’']/g, '').trim().toLowerCase();
  return LEVELS.find(([, pattern]) => pattern.test(written))?.[0];
}

/**
 * The one choice of a list that's the same level as a degree, where no choice says its words:
 * "Bachelor's" for "B.A.". Only in a list of degrees, two or more of its choices being one, so a
 * state's "MA" never becomes a "Master's"; and only where one choice alone is that level.
 */
export function sameDegree<T>(
  choices: readonly T[],
  words: (choice: T) => string,
  degree: string,
): T | undefined {
  const level = degreeLevel(degree);
  if (level === undefined) return undefined;
  const levels = choices.map((choice) => degreeLevel(words(choice)));
  if (levels.filter((each) => each !== undefined).length < 2) return undefined;
  const [first, ...more] = choices.filter((_, index) => levels[index] === level);
  return more.length === 0 ? first : undefined;
}
