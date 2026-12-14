import { disagreementsIn, type Disagreement } from '../bank/disagreements';
import type { BankEntry, Fact, Shelf } from '../bank/entry';
import type { QuestionKind } from './kinds';

/**
 * The shelf whose entries answer each kind of question (SPEC 4.14). Opinions and skill checks have
 * none: each is asked as it comes.
 */
const SHELF_FOR: Partial<Readonly<Record<QuestionKind, Shelf>>> = {
  'a-time-when': 'stories',
  'how-you-work': 'how-i-work',
  why: 'why',
  'about-you': 'about-me',
};

/** The one piece an entry needs before a draft can use it, asked as one tap question. */
export type Missing =
  /** Where a story happened, from the resume's jobs: "Where was this?" */
  | { piece: 'where'; entry: BankEntry }
  /** A fact the person hasn't confirmed: "Is this right: led 4 people?" */
  | { piece: 'fact'; entry: BankEntry; fact: Fact }
  /**
   * Two of their entries that disagree: "Which is right: 4 people or 6?" (SPEC 4.14). `entry` is
   * the one of them the question would be answered from.
   */
  | { piece: 'which'; entry: BankEntry; disagreement: Disagreement };

/** What a question needs from the person before fillfree drafts its answer (SPEC 4.14). */
export type WhatToAsk =
  /** The bank covers it: a draft, shown for approval, with no card. */
  | { ask: 'nothing'; entries: BankEntry[] }
  /** One piece is missing: one tap question. */
  | { ask: 'one-tap'; missing: Missing }
  /** There's nothing for it: the capture card for its kind. */
  | { ask: 'capture'; kind: QuestionKind }
  /** Sensitive or factual: the form engine's, from the profile and saved answers (2.4). */
  | { ask: 'not-here' };

/** Who's asking: the profile in use, and the job the application is for, where it's known. */
export interface Asking {
  profileId: string | null;
  jobId?: string;
  /** The profile's track (`trackOf`), which picks between entries that fit a question as well. */
  track?: string;
}

/**
 * What to ask before drafting an answer to a question of this kind (SPEC 4.14, "Ask only what's
 * missing"): nothing where an entry on its shelf is ready to use; one tap question where the
 * entries there each need one more piece; the capture card where there's nothing. An entry is
 * used only under the profiles it's offered under, never where it's private (never sent to a
 * model), and, on the why shelf, only for this job or for what they want next. `fits` are the
 * entries that can answer the question (`fitting`), of `entries`; a figure is checked against
 * every one of `entries`, as one a story off the question's theme gives otherwise is still theirs
 * to settle.
 */
export function whatToAsk(
  kind: QuestionKind,
  entries: readonly BankEntry[],
  { profileId, jobId }: Asking,
  fits: readonly BankEntry[] = entries,
): WhatToAsk {
  if (kind === 'sensitive' || kind === 'factual') return { ask: 'not-here' };
  const shelf = SHELF_FOR[kind];
  if (shelf === undefined) return { ask: 'capture', kind };
  const usable = fits.filter(
    (entry) =>
      entry.shelf === shelf &&
      !entry.private &&
      (entry.profileId === null || entry.profileId === profileId) &&
      (entry.shelf !== 'why' || entry.jobId === null || entry.jobId === jobId) &&
      (entry.words !== '' || entry.taps.length > 0),
  );
  if (usable.length === 0) return { ask: 'capture', kind };
  const disagreements = disagreementsIn(entries);
  const needs = usable.map((entry) => ({ entry, missing: missingFrom(entry, disagreements) }));
  const ready = needs.filter(({ missing }) => missing === undefined).map(({ entry }) => entry);
  if (ready.length > 0) return { ask: 'nothing', entries: ready };
  const first = needs.find(({ missing }) => missing !== undefined)?.missing;
  return first === undefined ? { ask: 'capture', kind } : { ask: 'one-tap', missing: first };
}

/** The first piece an entry needs before a draft can use it, or nothing where it's ready. */
function missingFrom(
  entry: BankEntry,
  disagreements: readonly Disagreement[],
): Missing | undefined {
  // A figure two entries disagree on reaches no answer until they say which is right.
  const disagreement = disagreements.find(
    ({ first, second }) => first.entryId === entry.id || second.entryId === entry.id,
  );
  if (disagreement !== undefined) return { piece: 'which', entry, disagreement };
  if (entry.shelf === 'stories' && entry.where === null) return { piece: 'where', entry };
  // Only confirmed facts reach an answer: one with facts and none confirmed asks about one.
  const [fact] = entry.facts;
  if (fact !== undefined && !entry.facts.some(({ confirmed }) => confirmed)) {
    return { piece: 'fact', entry, fact };
  }
  return undefined;
}
