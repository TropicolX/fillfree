/*
 * Building blocks for how a form words a question in the languages fillfree writes in
 * (`engine/never-guessed-languages.ts`, `heard-languages.ts`). Every one reads lower case.
 */

/** A letter or a digit, in any language. */
export const LETTER = String.raw`[\p{L}\p{N}]`;

/** Words read whole, with no letter or digit beside them: `\b` knows only ASCII ("âge"). */
export const word = (source: string) => new RegExp(`(?<!${LETTER})(?:${source})(?!${LETTER})`, 'u');

/** Letters read anywhere, inside a longer word too, as German joins its words ("Gehaltswunsch"). */
export const part = (source: string) => new RegExp(source, 'u');

/** Every one of some wordings, in any order. */
export const all = (...wordings: readonly RegExp[]) =>
  new RegExp(`^${wordings.map(({ source }) => `(?=[\\s\\S]*(?:${source}))`).join('')}`, 'u');
