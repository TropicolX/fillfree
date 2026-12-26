import type { AgentElement } from './action';
import type { NewAnswer, Outcome } from './loop';

/** Words as their letters and figures alone: a page may space what it was given its own way. */
const bare = (words = '') => words.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/**
 * Whether an application has held an answer the person hasn't approved, kept for its runs
 * (`Remembered.newWords`), so auto-submit never sends one (SPEC 2.4). The page says which of its
 * answers are new (`AgentElement.newWords`), but only as it's read, and a run may be over before
 * that, or its page gone on to the next step as the answer went in. So one is new from the moment
 * it's on its way in, whatever comes of it, until the page is read with it there.
 */
export function newWordsIn(remembered: { newWords: boolean }) {
  /** Those put in since the page was last read, by their fields' IDs. */
  const put = new Map<string, { label: string; outcome: Outcome | undefined }>();
  let before = remembered.newWords;
  const putting: NewAnswer = ({ id, label }, outcome) => {
    if (put.size === 0) before = remembered.newWords;
    put.set(id, { label, outcome });
    remembered.newWords = true;
  };
  return {
    putting,
    /** Whether any went in, or may have, that the page hasn't been read with. */
    unread: () => put.size > 0,
    /**
     * The page as it is now: what it says of the answers put in is what they are. One it turned
     * down is let go, as what's left of it is there to be read. One it took is let go only where
     * its question holds it, by its words: each page's IDs start again, so the same ID and words
     * can be the next step's. One the page moved on from, or never said what came of, never is.
     */
    read: (elements: readonly AgentElement[]) => {
      const isTold = ({ label, outcome }: { label: string; outcome: Outcome | undefined }) => {
        if (outcome === undefined) return false;
        if (!outcome.done) return outcome.movedOn !== true;
        const held = bare(outcome.value);
        return (
          held !== '' && elements.some((each) => each.label === label && bare(each.value) === held)
        );
      };
      if (put.size > 0 && [...put.values()].every(isTold)) remembered.newWords = before;
      put.clear();
      if (elements.some(({ newWords }) => newWords === true)) remembered.newWords = true;
    },
    /** Another application's page: nothing put in the one before counts there. */
    forget: () => {
      put.clear();
      remembered.newWords = false;
    },
  };
}
