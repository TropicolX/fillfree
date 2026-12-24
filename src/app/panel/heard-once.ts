import type { Said } from '../../bank/entry';

type Hear = (words: string, told: readonly Said[]) => Promise<readonly string[]>;

/**
 * What a story card has heard, for the card's life: a story is sent to their AI once, whichever way
 * they go through the card, and again only where its words or who's in it have changed. What was
 * heard is there when they come back to it, with what they fixed.
 */
export function heardOnce() {
  let last:
    { of: string; facts: Promise<readonly string[]>; known?: readonly string[] } | undefined;
  const keyOf = (words: string, told: readonly Said[]) => JSON.stringify([words, told]);
  return {
    /** What's heard in the story: the hearing there's been of it, or a new one. */
    hear(words: string, told: readonly Said[], hear: Hear): Promise<readonly string[]> {
      const of = keyOf(words, told);
      if (last?.of === of) return last.facts;
      const mine: NonNullable<typeof last> = { of, facts: hear(words, told) };
      last = mine;
      mine.facts.then(
        (facts) => {
          mine.known = facts;
        },
        // One that failed is tried again.
        () => {
          if (last === mine) last = undefined;
        },
      );
      return mine.facts;
    },
    /** What was heard in the story, as they've since fixed it; undefined where it isn't yet. */
    known: (words: string, told: readonly Said[]): readonly string[] | undefined =>
      last?.of === keyOf(words, told) ? last.known : undefined,
    /** What was heard, fixed by them. */
    fix: (facts: readonly string[]): void => {
      if (last !== undefined) last.known = facts;
    },
  };
}
