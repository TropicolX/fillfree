import { isNeverGuessed } from '../../engine/classify';
import type { Answers, Step } from '../../engine/plan';
import type { QuestionKind } from '../../questions/kind-names';
import { kindFromWording } from '../../questions/kinds';
import type { Sorted } from '../../questions/sort';
import type { Why } from '../../tracker/record';
import { capturable, captureFor, type Capture, type CaptureKind } from './capture';
import { cardsFor, type Card, type KeptOffer } from './cards';
import { applicationAt } from './drafts';
import type { Applying, PanelServices } from './seen';
import { wantsOf } from './tap-facts';
import type { tapping } from './tapping';
import type { telling } from './telling';

/**
 * The application a capture card is for: its tab and title, where its posting is read from, and
 * what drew them to the job, where they said as they saved it.
 */
interface Where {
  tabId: number;
  title: string;
  address?: string | undefined;
  why?: Why | undefined;
}

/**
 * The capture card a look shows, story or tap, on the application's one capture question (SPEC
 * 4.14). It's chosen at the application's first look and kept for the panel's life by where it
 * is, so a later look never opens a second. While none is chosen, each question it could
 * be on whose wording doesn't say its kind is sorted by their AI, once (`sort`), and its cards dealt
 * again once one comes back with a kind that has a card, for it to take (DESIGN 6, "A question
 * whose wording doesn't say its kind"). Not where its own card is on screen by then: the person
 * may be writing in it, and a card is never swapped under them. Its `kindsAt` gives each
 * question's kind at an application, the sort's where it was sorted, for its draft too, and its
 * `tell` the capture card the person asks for on a question's own card.
 */
export function capturing(
  story: ReturnType<typeof telling>,
  tap: ReturnType<typeof tapping>,
  { stories, taps, sort }: Pick<PanelServices, 'stories' | 'taps' | 'sort'>,
  /** Their AI has sorted a question at a form, which a capture card may take. */
  again: (where: { tabId: number; title: string }) => void = () => undefined,
  /** The question whose card the panel shows now at an application, by its field's ID. */
  shown: (tabId: number, title: string) => string | undefined = () => undefined,
) {
  const captured = new Map<string, Capture>();
  // What the last look at each application read, for a card the person asks for to be shown at
  // once from it (`tell`), with no new look to set aside what they've done on the panel since.
  const looked = new Map<
    string,
    {
      where: Where;
      steps: readonly Step[];
      read: Answers;
      asking: Awaited<ReturnType<typeof story.asking>>;
    }
  >();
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

  /**
   * Each question whose capture card the person may ask for on its own card (DESIGN 6, "Other
   * ways to answer"): any open question of a kind whose card can be shown, optional ones too, but
   * never one whose field fillfree never guesses (SPEC 2.4), which its own card asks.
   */
  const tellableIn = (where: { tabId: number; title: string }, steps: readonly Step[]) => {
    const kindOf = kindsAt(where);
    return cardsFor(steps).flatMap((card): Capture[] => {
      const step = steps.find(({ field }) => field.id === card.id);
      if (step !== undefined && isNeverGuessed(step.topic)) return [];
      const capture = capturable(card, kindOf(card.question), canShow);
      return capture === undefined ? [] : [capture];
    });
  };

  /** The card a capture shows: the story card, or a tap card, with what it offers. */
  function cardOf(
    where: Where,
    card: Card | undefined,
    chosen: Capture | undefined,
    read: Answers,
    asking: Awaited<ReturnType<typeof story.asking>>,
  ): Pick<Applying, 'story' | 'tap'> {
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
              wants: wantsOf(asking?.entries ?? [], read.profile),
              canWrite: asking?.canHear === true,
              taps,
            })
          : null,
    };
  }

  function capturesOf(
    where: Where,
    steps: readonly Step[],
    read: Answers,
    asking: Awaited<ReturnType<typeof story.asking>>,
    /** What each question isn't written from: the others' stories, and what doesn't answer it. */
    notFor: (question: string) => readonly string[] = () => [],
    /** The answers kept from earlier forms, and those their AI matched to questions here. */
    kept: readonly KeptOffer[] = [],
    /**
     * The questions their AI is still matching to answers kept before, or whose card was on screen
     * as the match came, by their cards' IDs.
     */
    held: readonly string[] = [],
  ): Pick<Applying, 'story' | 'tap' | 'tellable'> {
    const cards = cardsFor(steps);
    // A question an earlier form asked has what they answered then offered on its own card, so it
    // never gets a capture card in its place: it has an answer of theirs already. Nor does one
    // that may have, until their AI says, nor one whose own card was on screen as it said.
    const answered = new Set([
      ...cardsFor(steps, { kept })
        .filter(({ last }) => last !== undefined)
        .map(({ id }) => id),
      ...held,
    ]);
    const at = JSON.stringify([where.tabId, where.title]);
    looked.set(at, { where, steps, read, asking });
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
            if (card && !onScreen && !captured.has(at)) again(where);
          });
      }
    }
    const card = cards.find(({ question }) => question === chosen?.question);
    return {
      ...cardOf(where, card, chosen, read, asking),
      tellable: Object.fromEntries(
        tellableIn(where, steps).map(({ id, kind }) => [
          id,
          kind === 'a-time-when' ? 'story' : 'taps',
        ]),
      ),
    };
  }

  /**
   * The capture card the person asks for on a question's own card ("Tell a story", "Ask me a few
   * questions"; DESIGN 6, "Other ways to answer"), from what the last look there read. It takes
   * the application's one capture (SPEC 4.14), so fillfree opens none of its own after it, and it
   * starts afresh: a new story, or the tap card open again. None where the question can't have
   * one, or the application hasn't been looked at.
   */
  function tell(
    tabId: number,
    title: string,
    id: string,
  ): Pick<Applying, 'story' | 'tap'> | undefined {
    const at = JSON.stringify([tabId, title]);
    const last = looked.get(at);
    if (last === undefined) return undefined;
    const capture = tellableIn(last.where, last.steps).find((one) => one.id === id);
    if (capture === undefined) return undefined;
    captured.set(at, capture);
    if (capture.kind === 'a-time-when') story.restart(tabId, title, capture.question);
    else tap.reopen(tabId, title, capture.question);
    const card = cardsFor(last.steps).find((one) => one.id === id);
    return cardOf(last.where, card, capture, last.read, last.asking);
  }

  return Object.assign(capturesOf, { kindsAt, tell });
}
