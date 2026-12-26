import { isEmpty, type AgentElement } from './action';

/**
 * Whether an application has held an answer the person hasn't approved, kept for its runs
 * (`Remembered.newWords`), so auto-submit never sends one (SPEC 2.4). The page says which of its
 * answers are new (`AgentElement.newWords`), but only as it's read, and a run may be over before
 * that, or its page gone on to the next step as the answer went in. So one is new from the moment
 * it's on its way in, whatever comes of it, until the page is read with it there.
 */
export function newWordsIn(remembered: { newWords: boolean }) {
  let put: Pick<AgentElement, 'id' | 'label'>[] = [];
  let before = remembered.newWords;
  return {
    /** A model's words are on their way into a field. */
    putting: (field: Pick<AgentElement, 'id' | 'label'>) => {
      if (put.length === 0) before = remembered.newWords;
      put.push(field);
      remembered.newWords = true;
    },
    /** Answers picked from the resume, or written from a story, went in: they're always new. */
    wrote: () => {
      remembered.newWords = true;
    },
    /** The page as it is now: what it shows of the answers put in is what they are. */
    read: (elements: readonly AgentElement[]) => {
      const isThere = ({ id, label }: Pick<AgentElement, 'id' | 'label'>) =>
        elements.some((each) => each.label === label && (each.id === id || !isEmpty(each)));
      if (put.length > 0 && put.every(isThere)) remembered.newWords = before;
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
