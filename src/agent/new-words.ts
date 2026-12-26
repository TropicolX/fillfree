import type { AgentElement } from './action';
import type { NewAnswer, Outcome } from './loop';

/** Words as their letters and figures alone: a page may space what it was given its own way. */
const bare = (words = '') => words.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/** One put in: its field and question, and what came of it, once that's known. */
interface Put {
  id: string;
  label: string;
  outcome: Outcome | undefined;
}

/**
 * Whether an application has held an answer the person hasn't approved, kept for its runs
 * (`Remembered.newWords`), so auto-submit never sends one (SPEC 2.4). The page says which of its
 * answers are new (`AgentElement.newWords`), but only as it's read, and a run may be over before
 * that, or its page gone on to the next step as the answer went in. So one is new from the moment
 * it's on its way in, whatever comes of it, until the page is read with it there.
 */
export function newWordsIn(remembered: { newWords: boolean }) {
  /** Those put in since the page was last read, in order: a field can be given two. */
  let put: Put[] = [];
  let before = remembered.newWords;
  const putting: NewAnswer = ({ id, label }, outcome) => {
    if (put.length === 0) before = remembered.newWords;
    const open = put.findLast((each) => each.id === id && each.outcome === undefined);
    if (open !== undefined && outcome !== undefined) open.outcome = outcome;
    else put.push({ id, label, outcome });
    remembered.newWords = true;
  };
  return {
    putting,
    /** Whether any went in, or may have, that the page hasn't been read with. */
    unread: () => put.length > 0,
    /**
     * The page as it is now: what it says of the answers put in is what they are. One that never
     * went in is let go. So is one the page turned down, where its field is still there with what's
     * left of it: gone, the form may have taken it and gone on. One it took is let go only where
     * its question holds it, by its words: each page's IDs start again, so the same ID and words
     * can be the next step's. One the page moved on from, or never said what came of, never is.
     * One written over is what the last in its field is.
     */
    read: (elements: readonly AgentElement[]) => {
      const isTold = ({ id, label, outcome }: Put) => {
        if (outcome === undefined) return false;
        const asked = elements.filter((each) => each.label === label);
        if (outcome.done) {
          const held = bare(outcome.value);
          return held !== '' && asked.some(({ value }) => bare(value) === held);
        }
        if (outcome.refused === true) return asked.some((each) => each.id === id);
        return outcome.movedOn !== true;
      };
      const isOver = (each: Put, at: number) =>
        each.outcome?.done === true &&
        put.some(
          (later, after) =>
            after > at && later.id === each.id && later.outcome?.done === true && isTold(later),
        );
      if (put.length > 0 && put.every((each, at) => isTold(each) || isOver(each, at)))
        remembered.newWords = before;
      put = [];
      if (elements.some(({ newWords }) => newWords === true)) remembered.newWords = true;
    },
    /** Another application's page: nothing put in the one before counts there. */
    forget: () => {
      put = [];
      remembered.newWords = false;
    },
  };
}
