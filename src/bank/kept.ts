import { isNeverGuessed, type Topic } from '../engine/classify';
import { plain } from '../engine/fit';
import type { AnswerCategory, BankEntry } from './entry';

/*
 * Answers the person gave on a form, kept under the question as the form worded it (SPEC 4.2:
 * what they answer where the profile didn't is used, shown for review, the next time a matching
 * question comes up). They sit on the answers shelf beside the standing answers from "answer
 * once", which are kept by what they're about and not by any form's words.
 */

/** An answer kept from a form: the question as it was worded, and what they answered. */
export interface Kept {
  question: string;
  words: string;
  /**
   * The company their words name as the one they were for, as they write it, to swap on reuse
   * (SPEC 4.14's company names); left out where they name none.
   */
  company?: string;
  /**
   * The bank entry that keeps it, where it's one of the bank's: so the entry can name each
   * application its words go into (SPEC 4.14). An answer given for one application alone has none.
   */
  entryId?: string;
}

/**
 * Whether two questions are the same one, as forms word them: the same words, whatever their
 * case, accents and punctuation. "Pronouns" and "Pronouns:" are; "Pronouns" and "Your pronouns"
 * aren't, and each keeps its own answer. A question with no words is the same as none.
 */
export const sameAsked = (one: string, other: string): boolean =>
  plain(one) !== '' && plain(one) === plain(other);

const CATEGORY: Partial<Record<Topic, AnswerCategory>> = {
  'work-authorization': 'work-authorization',
  'visa-sponsorship': 'visa-sponsorship',
  salary: 'salary',
  relocation: 'relocation',
  'start-date': 'start-date',
  gender: 'demographics',
  transgender: 'demographics',
  ethnicity: 'demographics',
  'sexual-orientation': 'demographics',
  lgbtq: 'demographics',
  religion: 'demographics',
  pronouns: 'demographics',
  age: 'demographics',
  disability: 'disability',
  'veteran-status': 'veteran-status',
};

/**
 * Where a kept answer sits among the shelf's categories, by what its question is about: the kinds
 * the shelf names, "never-guessed" for the rest of what fillfree never guesses (SPEC 2.4's wider
 * list: a criminal record, a gap in employment), and "general" for everything else.
 */
export const categoryOf = (topic: Topic): AnswerCategory =>
  CATEGORY[topic] ?? (isNeverGuessed(topic) ? 'never-guessed' : 'general');

/** An entry that is an answer kept from a form: on the answers shelf, and not a standing one. */
const isKept = (entry: BankEntry): entry is Extract<BankEntry, { shelf: 'answers' }> =>
  entry.shelf === 'answers' && (entry.standing ?? null) === null;

/** The answers kept from forms among the bank's entries, as they come. */
export const keptAmong = (entries: readonly BankEntry[]): Kept[] =>
  entries.filter(isKept).map(({ id, question, words, company }) => {
    // As the store holds it, which isn't parsed on reading (version 16 gave older ones null).
    const mark = company ?? null;
    return mark === null
      ? { question, words, entryId: id }
      : { question, words, company: mark, entryId: id };
  });

/** The entry that keeps an answer to this question, as a form words it, if one does. */
export const keptEntryFor = (question: string, entries: readonly BankEntry[]) =>
  entries.filter(isKept).find((entry) => sameAsked(entry.question, question));

/** The answer kept for a question as a form words it, if there is one. */
export const keptFor = <K extends Kept>(question: string, kept: readonly K[]): K | undefined =>
  kept.find((each) => sameAsked(each.question, question));
