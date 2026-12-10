import type { BankEntry } from '../../bank/entry';
import type { Kept } from '../../bank/kept';
import { isNeverGuessed } from '../../engine/classify';
import type { Answers, Step } from '../../engine/plan';
import type { QuestionKind } from '../../questions/kind-names';
import { kindFromWording } from '../../questions/kinds';
import type { Sorted } from '../../questions/sort';
import { captureFor, type Capture, type CaptureKind } from './capture';
import { cardsFor } from './cards';
import { applicationAt } from './drafts';
import type { Applying, PanelServices } from './seen';
import type { tapping } from './tapping';
import type { telling } from './telling';

/**
 * What they want next, in their own words, for an about-you draft: the why shelf's entry for
 * what they want next, offered under the profile in use (SPEC 4.14).
 */
function wantsOf(entries: readonly BankEntry[], read: Answers): string | undefined {
  const profileId = read.profile?.id ?? null;
  return entries.find(
    (entry) =>
      entry.shelf === 'why' &&
      entry.jobId === null &&
      !entry.private &&
      (entry.profileId === null || entry.profileId === profileId),
  )?.words;
}

/**
 * The capture card a look shows, story or tap, on the application's one capture question (SPEC
 * 4.14). It's chosen at the application's first look and kept for the panel's life by where it
 * is, so a later look never opens a second. While none is chosen, each question it could
 * be on whose wording doesn't say its kind is sorted by their AI, once (`sort`), and a look made
 * again once one comes back with a kind that has a card, for it to take (DESIGN 6, "A question
 * whose wording doesn't say its kind"). Not where its own card is on screen by then: the person
 * may be writing in it, and a card is never swapped under them. Its `kindsAt` gives each
 * question's kind at an application, the sort's where it was sorted, for its draft too.
 */
export function capturing(
  story: ReturnType<typeof telling>,
  tap: ReturnType<typeof tapping>,
  { stories, taps, sort }: Pick<PanelServices, 'stories' | 'taps' | 'sort'>,
  /** Looks at the page again. */
  again: () => void = () => undefined,
  /** The question whose card the panel shows now at an application, by its field's ID. */
  shown: (tabId: number, title: string) => string | undefined = () => undefined,
) {
  const captured = new Map<string, Capture>();
  // What their AI said of each question it was asked to sort, by where it was asked: none while
  // it's asked, and null where the request failed, so no question is asked twice.
  const sorted = new Map<string, Sorted | null | undefined>();
  const sortedAt = (tabId: number, title: string, question: string) =>
    JSON.stringify([tabId, title, question]);
  const canShow: readonly CaptureKind[] = [
    ...(stories === undefined ? [] : (['a-time-when'] as const)),
    ...(taps === undefined
      ? []
      : (['how-you-work', 'about-you', 'opinion', 'skill-check', 'why'] as const)),
  ];

  /**
   * The kind of each question at an application: its wording's, or where it doesn't say, their
   * AI's, where it sorted it there.
   */
  const kindsAt =
    ({ tabId, title }: { tabId: number; title: string }) =>
    (question: string): QuestionKind | undefined =>
      kindFromWording(question) ?? sorted.get(sortedAt(tabId, title, question))?.kind;

  function capturesOf(
    where: { tabId: number; title: string; address?: string | undefined },
    steps: readonly Step[],
    read: Answers,
    asking: Awaited<ReturnType<typeof story.asking>>,
    /** What each question isn't written from: the others' stories, and what doesn't answer it. */
    notFor: (question: string) => readonly string[] = () => [],
    /** The answers kept from earlier forms. */
    kept: readonly Kept[] = [],
  ): Pick<Applying, 'story' | 'tap'> {
    const cards = cardsFor(steps);
    // A question an earlier form asked has what they answered then offered on its own card, so it
    // never gets a capture card in its place: it has an answer of theirs already.
    const answered = new Set(
      cardsFor(steps, { kept })
        .filter(({ last }) => last !== undefined)
        .map(({ id }) => id),
    );
    const at = JSON.stringify([where.tabId, where.title]);
    // Only a question the form requires: a capture is work they do for an answer, and an
    // optional box ("Anything else we should know?") is theirs to leave, with its card's Skip. And
    // never one whose field fillfree never guesses (SPEC 2.4), whatever its wording reads as ("Give
    // an example of your salary expectations."): its own card asks it, and no model sorts it.
    const required = cards.filter(
      (card) =>
        !answered.has(card.id) &&
        steps.some(
          ({ field, topic }) => field.id === card.id && field.required && !isNeverGuessed(topic),
        ),
    );
    const chosen =
      captured.get(at) ??
      (asking === undefined
        ? undefined
        : captureFor(
            required,
            asking.entries,
            { profileId: read.profile?.id ?? null },
            asking.notAsked,
            canShow,
            notFor,
            kindsAt(where),
          ));
    if (chosen !== undefined) captured.set(at, chosen);
    // Where no card is chosen, the questions that could have one and whose wording doesn't say
    // their kind go to their AI, where it can be asked: never while it's held (SPEC 2.4).
    if (chosen === undefined && sort !== undefined && asking?.canHear === true) {
      for (const { id, question, ask } of required) {
        const key = sortedAt(where.tabId, where.title, question);
        if (ask.with !== 'words' || ask.lines !== 'several') continue;
        if (kindFromWording(question) !== undefined || sorted.has(key)) continue;
        sorted.set(key, undefined);
        void sort(question, applicationAt(where.address, where.title))
          .catch(() => undefined)
          .then((said) => {
            // A sort that comes while the question's own card is on screen is set aside.
            const onScreen = shown(where.tabId, where.title) === id;
            sorted.set(key, onScreen ? null : (said ?? null));
            const card = said !== undefined && (canShow as readonly string[]).includes(said.kind);
            if (card && !onScreen && !captured.has(at)) again();
          });
      }
    }
    const card = cards.find(({ question }) => question === chosen?.question);
    // Their AI's taps for it, where it sorted it: none where its wording says its kind.
    const said =
      chosen === undefined
        ? undefined
        : sorted.get(sortedAt(where.tabId, where.title, chosen.question));
    const taps = said?.asked === true ? said.taps : [];
    return {
      story:
        card !== undefined && chosen?.kind === 'a-time-when'
          ? story.storyOf(where, card, read, asking, taps)
          : null,
      tap:
        card !== undefined && chosen !== undefined && chosen.kind !== 'a-time-when'
          ? tap.tapOf(where, card, read, chosen.kind, {
              entries: asking?.entries ?? [],
              wants: wantsOf(asking?.entries ?? [], read),
              canWrite: asking?.canHear === true,
              taps,
            })
          : null,
    };
  }

  return Object.assign(capturesOf, { kindsAt });
}
