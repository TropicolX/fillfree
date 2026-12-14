import { sameAsked, type Kept } from '../../bank/kept';
import type { CompanyHere } from '../../companies/here';
import type { Topic } from '../../engine/classify';
import { fitWords } from '../../engine/fit';
import type { Step } from '../../engine/plan';
import type { Answered } from '../../tracker/record';
import { keptUnder } from './cards';

/*
 * The answers a person typed on a form's own page to questions fillfree left them, offered to
 * keep once they've sent it themselves (SPEC 4.2; DESIGN 7, "Answers typed on the page"). A
 * card's answer is kept as it goes in, as the card says before it's answered; one typed on the
 * page never had that line, so it's offered, and kept only at the person's press.
 */

/** A question fillfree left to the person, by the words a card's answer to it is kept under. */
export interface Theirs {
  question: string;
  topic: Topic;
  /**
   * What "Fill it" puts in from an answer they kept from an earlier form, where one fills it: the
   * kept words, with this company's name in place of the one they named.
   */
  put?: string;
}

/**
 * An answer typed on the page, offered to keep: under its question's words, in the words the
 * form held, with what's kept under that question now (`last`) where that says otherwise.
 */
export interface TypedAnswer extends Theirs {
  words: string;
  last?: string;
}

/**
 * The questions on a form that are the person's, as the panel's cards are: one fillfree never
 * guesses, one their profile doesn't hold or doesn't fit, or an open question, whether or not an
 * answer they kept from an earlier form fills it. Never an
 * assessment, a file, or one whose answer a card wouldn't keep (`keptUnder`: a tick, a part of a
 * past job or school, or words another question on the form shares).
 */
export function theirsIn(steps: readonly Step[]): Theirs[] {
  return steps.flatMap((step) => {
    // One a kept answer fills is still theirs: changed on the page, it's offered in its place.
    const theirs =
      step.by === 'model' ||
      (step.by === 'person' && step.why !== 'assessment') ||
      (step.by === 'code' && step.kept !== undefined);
    if (!theirs || step.field.kind === 'file') return [];
    const question = keptUnder(step, steps);
    if (question === undefined) return [];
    const { topic } = step;
    return [
      step.by === 'code' ? { question, topic, put: fitWords(step.fit) } : { question, topic },
    ];
  });
}

/**
 * What's offered of an application sent by hand: each answer it held to a question of theirs, in
 * the form's order, once a question. Not one kept already in the same words, case, accents and
 * punctuation aside, as a card's answer is as it goes in, nor one that's what a kept answer put
 * in here, this company's name and all.
 */
export function typedIn(
  theirs: readonly Theirs[],
  sent: readonly Answered[],
  kept: readonly Kept[],
): TypedAnswer[] {
  const offered: TypedAnswer[] = [];
  for (const { question, answer } of sent) {
    const words = answer.trim();
    const asked = theirs.find((each) => sameAsked(each.question, question));
    if (asked === undefined || words === '') continue;
    if (offered.some((each) => each.question === asked.question)) continue;
    if (asked.put !== undefined && sameAsked(asked.put, words)) continue;
    const last = kept.find((each) => sameAsked(each.question, asked.question))?.words;
    if (last !== undefined && sameAsked(last, words)) continue;
    const { question: under, topic } = asked;
    offered.push({ question: under, topic, words, ...(last === undefined ? {} : { last }) });
  }
  return offered;
}

/** The questions left to the person on the form a tab last showed, and the company it's for. */
export interface LeftOn {
  /** The form, by its address, else its title. */
  form: string;
  theirs: readonly Theirs[];
  company?: CompanyHere;
}

/**
 * What the panel found was the person's on each tab's form, for the pages after it: a send's
 * confirmation has no form to read. Each look at the same form adds what it finds, as an answer
 * can bring up a question that wasn't there; a look at another form starts afresh.
 */
export function leftOnTabs() {
  const byTab = new Map<number, LeftOn>();
  return {
    note: (tabId: number, left: LeftOn): void => {
      const was = byTab.get(tabId);
      const before = was?.form === left.form ? was.theirs : [];
      const added = left.theirs.filter(
        (each) => !before.some((had) => had.question === each.question),
      );
      byTab.set(tabId, { ...left, theirs: [...before, ...added] });
    },
    on: (tabId: number): LeftOn | undefined => byTab.get(tabId),
  };
}
