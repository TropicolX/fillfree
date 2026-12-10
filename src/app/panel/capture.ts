import type { BankEntry } from '../../bank/entry';
import { asksFor } from '../../questions/asks';
import type { QuestionKind } from '../../questions/kind-names';
import { kindFromWording } from '../../questions/kinds';
import { levelAsked } from '../../questions/level';
import type { Asking } from '../../questions/missing';
import { fitting } from '../../questions/themes';
import type { Card } from './cards';

/**
 * The kinds of question whose capture card is built (DESIGN 6): the story card for "a time when",
 * the tap card for how you work, about you, an opinion, a skill check and why.
 */
export const CAPTURE_KINDS = [
  'a-time-when',
  'how-you-work',
  'about-you',
  'opinion',
  'skill-check',
  'why',
] as const;
export type CaptureKind = (typeof CAPTURE_KINDS)[number];

const built = (kind: QuestionKind | undefined): kind is CaptureKind =>
  (CAPTURE_KINDS as readonly (QuestionKind | undefined)[]).includes(kind);

/** The question an application's capture card asks, by its field's ID and in the form's words. */
export interface Capture {
  id: string;
  question: string;
  kind: CaptureKind;
}

/**
 * The entries that can answer a question on this application. Why, at the question, asks what drew
 * them to this job (SPEC 4.14: "again at the question if they skipped it"). What they want next,
 * from onboarding, doesn't answer it, so only a why kept for this very job counts.
 */
export const forThisJob = (entries: readonly BankEntry[], asking: Asking): BankEntry[] =>
  entries.filter(
    (entry) =>
      entry.shelf !== 'why' || (asking.jobId !== undefined && entry.jobId === asking.jobId),
  );

/**
 * The capture a question can have, and so which card: only an open question (a box of several
 * lines) of a kind whose card the page can show, and a skill check only for their level with a
 * skill it can name: a knowledge test ("How would you design a rate limiter?") is an assessment,
 * and theirs (SPEC 2.4). None where it can't have one.
 */
export function capturable(
  card: Card,
  kind: QuestionKind | undefined,
  kinds: readonly CaptureKind[] = CAPTURE_KINDS,
): Capture | undefined {
  if (card.ask.with !== 'words' || card.ask.lines !== 'several') return undefined;
  if (kind === 'skill-check' && levelAsked(card.question) === undefined) return undefined;
  return built(kind) && kinds.includes(kind)
    ? { id: card.id, question: card.question, kind }
    : undefined;
}

/**
 * Which of a form's questions gets the application's one capture card (SPEC 4.14), and so which
 * card: the first open question (a box of several lines) of a kind whose card is built that the
 * bank has nothing for, where the person didn't turn the kind off (`asksFor`). Nothing for it is
 * nothing that fits it: a question on a theme no story is kept on is asked, whatever else the bank
 * holds (`fitting`), and so is one whose stories the application's other questions have
 * (`taken`, as no story is used twice there). Only the built kinds take part, so a question
 * waiting for its card never takes another's place.
 */
export function captureFor(
  cards: readonly Card[],
  entries: readonly BankEntry[],
  asking: Asking,
  notAsked: readonly QuestionKind[],
  /** The kinds whose card this page can show: the built ones, unless it has fewer. */
  kinds: readonly CaptureKind[] = CAPTURE_KINDS,
  /**
   * What a question isn't written from: the stories its application's other questions have, and
   * the stories and notes their AI said don't answer it.
   */
  taken: (question: string) => readonly string[] = () => [],
  /** A question's kind: from its wording, or where it doesn't say, from their AI's sort. */
  kindOf: (question: string) => QuestionKind | undefined = kindFromWording,
): Capture | undefined {
  const open = cards.flatMap((card): Capture[] => {
    const capture = capturable(card, kindOf(card.question), kinds);
    return capture === undefined ? [] : [capture];
  });
  const theirs = forThisJob(entries, asking);
  const asks = asksFor(
    open.map(({ kind, question }) => ({
      kind,
      fits: fitting(question, theirs).filter(({ id }) => !taken(question).includes(id)),
    })),
    theirs,
    asking,
    notAsked,
  );
  return open.find((_, at) => asks[at]?.ask === 'capture');
}
