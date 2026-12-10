import type { BankEntry } from '../../bank/entry';
import type { Settled } from '../../bank/settle';
import { isNeverGuessed } from '../../engine/classify';
import type { Step } from '../../engine/plan';
import type { Profile } from '../../profiles/profile';
import { whatToAsk, type Asking, type Missing } from '../../questions/missing';
import { fitting } from '../../questions/themes';
import { nameOf } from '../stories/story-rows';
import { forThisJob } from './capture';
import { cardsFor, type Card } from './cards';
import type { Desk } from './desk';
import { entriesFor, placeOf, type KindOf } from './drafts';
import type { drafting } from './drafting';
import type { OneTap, OneTapAnswer, PanelServices } from './seen';
import { wheresFrom } from './story';

/*
 * One thing first (SPEC 4.14, "If one piece is missing, it asks one tap question"; DESIGN 6): an
 * open question an entry of theirs would answer but for one piece asks it in its box's place, and
 * once that's kept on the entry, the question's draft follows there.
 */

/** A question's one tap question: its card, and the piece it asks of which entry. */
interface Asked {
  card: Card;
  missing: Missing;
}

/**
 * The piece each open question asks, where an entry of theirs would answer it but for one
 * (`whatToAsk`), of the entries that fit it and aren't `notFor` it: never a story another question
 * here is written from, nor one their AI said doesn't answer it.
 */
export function missingIn(
  cards: readonly Card[],
  entries: readonly BankEntry[],
  asking: Asking,
  notFor: (question: string) => readonly string[],
  kindOf: KindOf,
): Asked[] {
  const theirs = forThisJob(entries, asking);
  return cards.flatMap((card): Asked[] => {
    const kind = kindOf(card.question);
    if (card.ask.with !== 'words' || card.ask.lines !== 'several' || kind === undefined) return [];
    const not = notFor(card.question);
    const fits = fitting(card.question, theirs).filter(({ id }) => !not.includes(id));
    const what = whatToAsk(kind, theirs, asking, fits);
    return what.ask === 'one-tap' ? [{ card, missing: what.missing }] : [];
  });
}

/** The entries a piece is about: the one asked about, and for two that disagree, both. */
const aboutOf = (missing: Missing): string[] =>
  missing.piece === 'which'
    ? [missing.disagreement.first.entryId, missing.disagreement.second.entryId]
    : [missing.entry.id];

/**
 * A piece as a one tap question shows it, under `id`: none where its entry has no shelf to answer
 * from. The places to pick from are the profile's jobs and the rest (`wheresFrom`).
 */
export function oneTapOf(
  id: string,
  missing: Missing,
  profile: Profile | undefined,
  failed: boolean,
): OneTap | undefined {
  const { entry } = missing;
  if (entry.shelf === 'answers') return undefined;
  const from = { id: entry.id, name: nameOf(entry), shelf: entry.shelf };
  return { id, from, ask: askOf(missing, profile), failed };
}

/** A question's one tap question as its card shows it. */
const shownAs = ({ card, missing }: Asked, profile: Profile | undefined, failed: boolean) =>
  oneTapOf(card.id, missing, profile, failed);

/** The one piece a one tap question asks, with its choices. */
function askOf(missing: Missing, profile: Profile | undefined): OneTap['ask'] {
  switch (missing.piece) {
    case 'where':
      return { piece: 'where', choices: wheresFrom(profile).choices };
    case 'fact':
      return { piece: 'fact', fact: missing.fact.text };
    case 'which': {
      const { first, second } = missing.disagreement;
      return { piece: 'which', figures: [first.fact.text, second.fact.text] };
    }
  }
}

/**
 * What an answer keeps, on which entry: the place it names, the fact asked about confirmed or
 * taken off, or the figure picked in the place of the other entry's. None for an answer to
 * another piece, or a place that isn't one of the choices.
 */
export function settledBy(
  missing: Missing,
  answer: OneTapAnswer,
  profile: Profile | undefined,
): { entryId: string; settled: Settled } | undefined {
  if (missing.piece === 'where' && answer.piece === 'where') {
    const where = wheresFrom(profile).whereOf(answer.choice);
    return where === undefined ? undefined : { entryId: missing.entry.id, settled: { where } };
  }
  if (missing.piece === 'fact' && answer.piece === 'fact') {
    return { entryId: missing.entry.id, settled: { fact: missing.fact.id, right: answer.right } };
  }
  if (missing.piece === 'which' && answer.piece === 'which') {
    const { first, second } = missing.disagreement;
    const [right, wrong] = answer.picked === 0 ? [first, second] : [second, first];
    return { entryId: wrong.entryId, settled: { fact: wrong.fact.id, text: right.fact.text } };
  }
  return undefined;
}

/**
 * The questions' one tap questions in the side panel, and keeping what they're told (`settle`):
 * each kept on its entry at a tap, and then the question's draft from it (`follow`), or the
 * entry's next missing piece. What's asked is by where it was asked, for the panel's life.
 */
export function oneTapping(
  desk: Pick<Desk, 'seen' | 'show' | 'held'>,
  stories: PanelServices['stories'],
  draft: Pick<ReturnType<typeof drafting>, 'follow'>,
) {
  const settle = stories?.settle;
  // What each question's one tap question asks, as the last look found it, by its card's place,
  // with what that look asked as.
  const asked = new Map<string, Asked & { asking: Asking; kindOf: KindOf }>();
  // The questions they'd rather type themselves, those whose last answer couldn't be kept, and
  // those whose answer is being kept now, by where they were asked.
  const typing = new Set<string>();
  const failed = new Set<string>();
  const keeping = new Set<string>();

  /**
   * The one tap questions of the application at `where` with one changed, dropped or shown as
   * `now` has it, and those asking of the entries `besides` dropped.
   */
  const showWith = (
    where: { tabId: number; title: string },
    id: string,
    now: OneTap | undefined,
    besides: readonly string[] = [],
  ) => {
    const seen = desk.seen();
    if (seen.is !== 'application' || seen.tabId !== where.tabId || seen.title !== where.title) {
      return;
    }
    desk.show({
      ...seen,
      oneTaps: seen.oneTaps.flatMap((one) => {
        if (one.id === id) return now === undefined ? [] : [now];
        const other = asked.get(placeOf(seen.tabId, seen.title, one.id));
        const stale =
          other !== undefined && aboutOf(other.missing).some((about) => besides.includes(about));
        return stale ? [] : [one];
      }),
    });
  };

  return {
    /**
     * The one tap questions a look shows: one for each open question an entry would answer but
     * for one piece, never on a card in `besides` (one with a draft, a capture card or an earlier
     * form's answer), one whose field fillfree never guesses (SPEC 2.4), or one they'd rather
     * type. None where nothing can be kept.
     */
    of: (
      where: { tabId: number; title: string },
      steps: readonly Step[],
      entries: readonly BankEntry[],
      asking: Asking,
      notFor: (question: string) => readonly string[],
      kindOf: KindOf,
      besides: readonly string[],
    ): OneTap[] => {
      if (settle === undefined) return [];
      const cards = cardsFor(steps).filter(({ id, question }) => {
        const step = steps.find(({ field }) => field.id === id);
        return (
          !besides.includes(id) &&
          step !== undefined &&
          !isNeverGuessed(step.topic) &&
          !typing.has(placeOf(where.tabId, where.title, question))
        );
      });
      return missingIn(cards, entries, asking, notFor, kindOf).flatMap((one) => {
        asked.set(placeOf(where.tabId, where.title, one.card.id), { ...one, asking, kindOf });
        const at = placeOf(where.tabId, where.title, one.card.question);
        return shownAs(one, desk.held?.profile, failed.has(at)) ?? [];
      });
    },

    /**
     * A tap on a question's one tap question: kept on its entry, and then the question's draft
     * from the entry as the bank has it now, or the entry's next missing piece. The other
     * questions here asking of the same entries ask nothing more: it's this question's now.
     * Where it can't be kept, the question says so and asks again.
     */
    answer: async (id: string, answer: OneTapAnswer): Promise<void> => {
      const seen = desk.seen();
      if (seen.is !== 'application' || settle === undefined || stories === undefined) return;
      const { tabId, title } = seen;
      const one = asked.get(placeOf(tabId, title, id));
      if (one === undefined || !seen.oneTaps.some((each) => each.id === id)) return;
      const at = placeOf(tabId, title, one.card.question);
      const kept = settledBy(one.missing, answer, desk.held?.profile);
      if (kept === undefined || keeping.has(at)) return;
      keeping.add(at);
      try {
        await settle(kept.entryId, kept.settled);
        failed.delete(at);
      } catch {
        failed.add(at);
        showWith(seen, id, shownAs(one, desk.held?.profile, true));
        return;
      } finally {
        keeping.delete(at);
      }
      const now = await stories.asking().catch(() => undefined);
      const entry = now?.entries.find(({ id: entryId }) => entryId === one.missing.entry.id);
      const kind = one.kindOf(one.card.question);
      const theirs = forThisJob(now?.entries ?? [], one.asking);
      const what =
        entry === undefined || kind === undefined
          ? undefined
          : whatToAsk(kind, theirs, one.asking, [entry]);
      const about = aboutOf(one.missing);
      if (what?.ask === 'one-tap') {
        const next = { card: one.card, missing: what.missing };
        asked.set(placeOf(tabId, title, id), { ...one, ...next });
        showWith(seen, id, shownAs(next, desk.held?.profile, false), about);
        return;
      }
      const after = desk.seen();
      const here = after.is === 'application' && after.tabId === tabId && after.title === title;
      if (here && what?.ask === 'nothing' && entry !== undefined && entry.shelf !== 'answers') {
        const fit = entriesFor(one.card.question, now?.entries ?? [], one.asking, kind);
        draft.follow(one.card, kind, entry, fit);
      }
      // Where it was made private or deleted since, there's nothing to write it from: the box.
      showWith(seen, id, undefined, about);
    },

    /**
     * "I'll type it myself" on a question's one tap question: the empty box in its place, for the
     * panel's life at this application.
     */
    type: (id: string): void => {
      const seen = desk.seen();
      if (seen.is !== 'application') return;
      const one = asked.get(placeOf(seen.tabId, seen.title, id));
      if (one === undefined || !seen.oneTaps.some((each) => each.id === id)) return;
      typing.add(placeOf(seen.tabId, seen.title, one.card.question));
      showWith(seen, id, undefined);
    },
  };
}
