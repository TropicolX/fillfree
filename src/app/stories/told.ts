import type { Fact, StoryFields } from '../../bank/entry';
import { labelOf } from '../../bank/label';
import { kindsFor } from '../../questions/themes';

/** The chips kept on a way in's check, as a story's facts, each confirmed by keeping it. */
export const heardFacts = (facts: readonly string[]): Fact[] =>
  facts.map((text, at) => ({ id: `heard-${String(at + 1)}`, text, confirmed: true }));

/**
 * A story named by the first chip kept, as passive capture's are, where what it was told for
 * isn't what happened. A name it needs: the side panel's skill check offers stories by theirs.
 */
const namedByFirst = (words: string, facts: readonly string[]): StoryFields => {
  const [first = ''] = facts;
  return {
    label: labelOf(first),
    words: words.trim(),
    where: null,
    taps: [],
    facts: heardFacts(facts),
    questionKinds: ['a-time-when'],
  };
};

/**
 * A story told in interview practice: their words and the chips they kept, named by the first,
 * and on the question's theme (`kindsFor`), so it counts towards the Stories page's coverage.
 */
export const storyPractised = (
  question: string,
  words: string,
  facts: readonly string[],
): StoryFields => ({ ...namedByFirst(words, facts), questionKinds: kindsFor(question) });

/**
 * A story found in something they pasted: the passage as they left it, and the chips they kept,
 * named by the first. Marked as brought in, not typed. On no theme: what it was written for
 * isn't known.
 */
export const storyPasted = (words: string, facts: readonly string[]): StoryFields => ({
  ...namedByFirst(words, facts),
  source: 'imported',
});
