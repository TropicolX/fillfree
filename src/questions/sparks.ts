import { themeOf } from './themes';

/*
 * The story card's sparks (SPEC 4.14): three concrete prompts tuned to the question, never just
 * the question again, so the person thinks of a moment rather than a topic: its theme's
 * (`STORY_THEMES`), in fillfree's own words. For a question on none, the taps their AI suggested
 * for it where it sorted it (`sortQuestion`), or else prompts that fit most stories. The card adds
 * "Something else" after them.
 */

/** Prompts that fit most stories, for a question on no theme. */
const ANY: readonly [string, string, string] = [
  'Someone was stuck and you stepped in',
  'Something went wrong, and you handled it',
  'You changed someone’s mind',
];

/**
 * The three sparks for a question: by its theme (`themeOf`), or on none, the first three of the
 * taps their AI suggested for it, where it gave some.
 */
export function sparksFor(question: string, taps: readonly string[] = []): readonly string[] {
  return themeOf(question)?.sparks ?? (taps.length > 0 ? taps.slice(0, 3) : ANY);
}
