import type { QuestionKind } from '../questions/kind-names';
import type { ApplicationRecord } from '../tracker/record';
import { pageOf } from '../tracker/records-repository';
import { kindOfQuestion, onSameKind } from './draft-change';
import { alsoTripped, sentencesOf, type Tripped } from './tell-tales';

/*
 * Openings that vary across applications (SPEC 4.14: "their openings vary across applications"):
 * how an answer opens, how their answers to the same kind of
 * question opened at other applications, and a draft's first sentence marked where it opens as one
 * of those did. Earlier openings are checked in code and never sent to a model: an answer kept
 * from a form may tell a story they've since made private.
 */

/** How many words of its first sentence an answer's opening is. */
export const OPENING_WORDS = 4;

/** How many earlier openings a draft is held to: those of the latest applications. */
export const OPENINGS_HELD = 10;

/** Words as compared: one case, one kind of apostrophe, no punctuation round them. */
const plainWords = (text: string): string[] =>
  text
    .toLowerCase()
    .replace(/’/g, "'")
    .split(/\s+/)
    .map((word) => word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
    .filter((word) => word !== '');

/** An answer's opening, as compared: the first words of its first sentence, or none. */
export const openingOf = (answer: string): string =>
  plainWords(sentencesOf(answer)[0]?.words ?? '')
    .slice(0, OPENING_WORDS)
    .join(' ');

/** Whether an answer opens as one of the openings does. */
export function opensLike(answer: string, openings: readonly string[]): boolean {
  const opening = openingOf(answer);
  return opening !== '' && openings.includes(opening);
}

/**
 * How their answers to the same kind of question, or to the same words, opened at applications
 * other than the one at `address`: the latest applications first, each opening once, ten at most.
 * The question's kind is its wording's, or `sorted` where their AI sorted it.
 */
export function openingsFor(
  records: readonly Pick<ApplicationRecord, 'address' | 'updatedAt' | 'answers'>[],
  question: string,
  address: string,
  sorted?: QuestionKind,
): string[] {
  const here = pageOf(address);
  const words = plainWords(question).join(' ');
  const kind = kindOfQuestion(question, sorted);
  const same = (asked: string): boolean => {
    if (plainWords(asked).join(' ') === words) return true;
    const its = kindOfQuestion(asked);
    return kind !== undefined && its !== undefined && onSameKind(its, kind);
  };
  const openings = records
    .filter((record) => record.address !== here)
    .sort((one, other) => other.updatedAt - one.updatedAt)
    .flatMap(({ answers }) => answers.filter((answered) => same(answered.question)))
    .map(({ answer }) => openingOf(answer))
    .filter((opening) => opening !== '');
  return [...new Set(openings)].slice(0, OPENINGS_HELD);
}

/**
 * The sentences that tripped, with the draft's first marked as well where it opens as an earlier
 * answer did: an opening can't be mended in code, so only a rewrite changes it.
 */
export function withOpening(
  tripped: readonly Tripped[],
  draft: string,
  openings: readonly string[],
): Tripped[] {
  const [first] = sentencesOf(draft);
  const opened = first !== undefined && opensLike(first.words, openings) ? [first] : [];
  return alsoTripped(tripped, opened, 'an opening used before');
}
