import {
  type DraftChange,
  EXAMPLES,
  isChanged,
  LETTER_KIND,
  type NewDraftChange,
} from '../writing/draft-change';
import type { Changed } from '../writing/write';
import type { KeptLetter } from './kept-letters';

/*
 * What they make of a letter fillfree wrote, kept as a change of its own kind (SPEC 4.14), so the
 * next letter is sent their last two and how they write counts their words in it.
 */

/** What goes between a letter's paragraphs where it's one text. */
const BETWEEN = '\n\n';

/** The most a change holds of each side (`DraftChange`): a letter longer is kept as no change. */
const MOST = 10_000;

/**
 * A letter as a change: as fillfree wrote it and as they left it, under the job it's for and the
 * stories it told. None where nothing in it was written by fillfree, where it's as written, where
 * they've left nothing, or where it's longer than a change holds.
 */
export function letterChange({
  job,
  profileId,
  paragraphs,
}: KeptLetter): NewDraftChange | undefined {
  const drafted = paragraphs.flatMap(({ written }) => (written === undefined ? [] : [written]));
  const filled = paragraphs.flatMap(({ words }) => (words.trim() === '' ? [] : [words.trim()]));
  const before = drafted.join(BETWEEN);
  const after = filled.join(BETWEEN);
  if (before === '' || after === '' || !isChanged(before, after)) return undefined;
  if (before.length > MOST || after.length > MOST) return undefined;
  const told = paragraphs.flatMap(({ from }) => (from?.part === 'story' ? [from.entry] : []));
  return {
    profileId,
    entryId: null,
    told: [...new Set(told)],
    // A title and a company are each kept to 500 characters, so both may be more than a question.
    question: (job.company === '' ? job.title : `${job.title} at ${job.company}`).slice(0, 1_000),
    kind: LETTER_KIND,
    theme: null,
    drafted: before,
    filled: after,
  };
}

/** Their last letters, as fillfree wrote each and as they left it, newest first as kept. */
export const lettersIn = (changes: readonly DraftChange[]): Changed[] =>
  changes
    .filter(({ kind }) => kind === LETTER_KIND)
    .slice(0, EXAMPLES)
    .map(({ drafted, filled }) => ({ drafted, filled }));
