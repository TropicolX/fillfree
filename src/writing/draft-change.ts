import { z } from 'zod';
import type { BankEntry } from '../bank/entry';
import { QUESTION_KINDS, type QuestionKind } from '../questions/kind-names';
import { kindFromWording } from '../questions/kinds';
import { themeOf } from '../questions/themes';
import type { Changed } from './write';

const id = z.string().min(1);

/** The kind of a cover letter's change: what they made of a letter fillfree wrote. */
export const LETTER_KIND = 'cover-letter';

/**
 * A draft their AI wrote that they changed before filling it in (DESIGN 6, "Their changes teach
 * it"; SPEC 4.14's "the before and after are saved"): the question and its kind, the draft as
 * written and what they filled in, with the entry it was written from and the profile in use. A
 * cover letter's is the letter as written and as they left it, under the job it's for.
 */
export const DraftChange = z.object({
  id,
  createdAt: z.number().int().nonnegative(),
  updatedAt: z.number().int().nonnegative(),
  profileId: id.nullable(),
  /**
   * The bank entry an answer's draft was written from, so one made private since is never sent;
   * none for a letter's.
   */
  entryId: id.nullable(),
  /** The stories a letter told, each kept out as its entry is. */
  told: z.array(id).max(50).optional(),
  /** The question answered; for a letter, the job it's for. */
  question: z.string().trim().min(1).max(1000),
  kind: z.enum([...QUESTION_KINDS, LETTER_KIND]),
  /** The question's theme, where it asks about a time and says which (`themeOf`). */
  theme: z.string().trim().min(1).max(60).nullable(),
  drafted: z.string().trim().min(1).max(10_000),
  filled: z.string().trim().min(1).max(10_000),
});
export type DraftChange = z.infer<typeof DraftChange>;

/** What keeping a change takes: everything but its ID and when. */
export type NewDraftChange = Omit<DraftChange, 'id' | 'createdAt' | 'updatedAt'>;

/** A question's kind, and its theme where it has one, as a change is matched to it. */
export interface KindOfQuestion {
  kind: QuestionKind;
  theme: string | null;
}

/**
 * Whether a change was made on the same kind of question (DESIGN 6): the same theme where the
 * question has one, else the same kind. A letter's is on no question's kind.
 */
export const onSameKind = (
  change: Pick<DraftChange, 'kind' | 'theme'>,
  question: KindOfQuestion,
): boolean =>
  question.theme === null ? change.kind === question.kind : change.theme === question.theme;

/** Whether what they filled in differs from the draft by more than spaces and line breaks. */
export const isChanged = (drafted: string, filled: string): boolean =>
  drafted.replace(/\s+/gu, ' ').trim() !== filled.replace(/\s+/gu, ' ').trim();

/**
 * A question's kind, with its theme where it asks about a time: as its wording says, or `kind`
 * where it was sorted otherwise, by their AI; none unsaid.
 */
export function kindOfQuestion(
  question: string,
  kind: QuestionKind | undefined = kindFromWording(question),
): KindOfQuestion | undefined {
  return kind === undefined ? undefined : { kind, theme: themeOf(question)?.id ?? null };
}

/** How many of their changes go with a request, as examples (DESIGN 6): the latest two. */
export const EXAMPLES = 2;

/**
 * The examples a request for a question carries (DESIGN 6, "Their changes teach it"): their
 * latest changes, newest first as they're kept, on the same kind of question, the two latest.
 */
export const examplesFor = (
  changes: readonly DraftChange[],
  question: string,
  sorted?: QuestionKind,
): Changed[] => {
  const kind = kindOfQuestion(question, sorted);
  return kind === undefined
    ? []
    : changes
        .filter((change) => onSameKind(change, kind))
        .slice(0, EXAMPLES)
        .map(({ drafted, filled }) => ({ drafted, filled }));
};

/**
 * Their changes, only those from entries still in the bank and not private now (SPEC 4.14): a
 * deleted or private entry's words are never sent, nor counted in how they write, and neither is
 * what was made of them. If the entry comes back with Undo, its changes count again. A letter's
 * is from every story it told.
 */
export function fromOpenEntries(
  changes: readonly DraftChange[],
  entries: readonly BankEntry[],
): DraftChange[] {
  const open = new Set(entries.flatMap(({ id, private: hidden }) => (hidden ? [] : [id])));
  return changes.filter(({ entryId, told = [] }) =>
    [...(entryId === null ? [] : [entryId]), ...told].every((one) => open.has(one)),
  );
}
