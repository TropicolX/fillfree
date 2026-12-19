import type { BankEntry } from '../../bank/entry';
import { questionOn } from '../../questions/practice';
import { coverage, STORY_THEMES, type StoryTheme } from '../../questions/themes';

type Told = Pick<BankEntry, 'questionKinds' | 'private'>;

/** The common questions with a story fillfree may use, in the list's order. */
export const coveredOnes = (kept: readonly Told[]): StoryTheme[] =>
  coverage(kept)
    .filter(({ stories }) => stories > 0)
    .map(({ theme }) => theme);

/** How many of the common questions have a story fillfree may use. */
export const coveredCount = (kept: readonly Told[]): number => coveredOnes(kept).length;

/**
 * The common question to tell a story for next: the first, in the list's order, with no story
 * fillfree may use on it and a question practice can ask. The head's pill tells it, and its card
 * is marked "Next".
 */
export function nextToTell(kept: readonly Told[]): (typeof STORY_THEMES)[number] | undefined {
  const themes = coverage(kept);
  return STORY_THEMES.find(
    ({ id }) =>
      themes.some(({ theme, stories }) => theme === id && stories === 0) &&
      questionOn(id) !== undefined,
  );
}
