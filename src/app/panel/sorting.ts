import { compared, flat, within } from '../../ai/backed';
import { isNeverGuessed } from '../../engine/classify';
import type { Step } from '../../engine/plan';
import type { QuestionKind } from '../../questions/kind-names';
import { kindFromWording } from '../../questions/kinds';
import { isOwnCardKind, isSorted, type Sorted } from '../../questions/sort';
import type { Card } from './cards';
import { applicationAt } from './drafts';
import type { OwnTaps, PanelServices } from './seen';

/** The application a question is on: its tab and title, and where its posting is read from. */
interface Where {
  tabId: number;
  title: string;
  address?: string | undefined;
}

/** What their AI said of a question: none where the request failed. */
interface Heard {
  said: Sorted | undefined;
  /** Whether the question's own card was on screen as it came: that card is never swapped. */
  aside: boolean;
}

/**
 * The open questions of a form that their AI reads, and what it said of each (SPEC 4.14's sort;
 * DESIGN 6, "A question whose wording doesn't say its kind" and "Taps on a question's own card").
 * Each question is sent once for the panel's life, by where it was asked. One the form requires is
 * read as the application is looked at, so its taps are there when its card is; an optional one as
 * its card shows (`readCard`). None is read while their AI is held (SPEC 2.4), nor one whose field
 * fillfree never guesses.
 */
export function sorting(
  sort: PanelServices['sort'],
  /** Their AI has said of a question at a form, whose cards may be dealt again with it. */
  again: (where: { tabId: number; title: string }) => void,
  /** The question whose card the panel shows now at an application, by its field's ID. */
  shown: (tabId: number, title: string) => string | undefined,
) {
  // By application, then by question: none while it's asked.
  const heard = new Map<string, Map<string, Heard | undefined>>();
  const atOf = ({ tabId, title }: { tabId: number; title: string }) =>
    JSON.stringify([tabId, title]);
  const hereOf = (where: { tabId: number; title: string }) => {
    const at = atOf(where);
    const here = heard.get(at) ?? new Map<string, Heard | undefined>();
    heard.set(at, here);
    return here;
  };
  // The questions the last look at each application left to be read as their cards show, by their
  // fields' IDs.
  const waiting = new Map<string, Map<string, () => void>>();

  function read(where: Where, { id, question }: Card): void {
    const here = hereOf(where);
    if (sort === undefined || here.has(question)) return;
    here.set(question, undefined);
    void sort(question, applicationAt(where.address, where.title))
      .catch(() => undefined)
      .then((said) => {
        // Held as it was asked, it never went to their AI: it's read once they let it.
        if (said === 'held') {
          here.delete(question);
          return;
        }
        here.set(question, { said, aside: shown(where.tabId, where.title) === id });
        again(where);
      });
  }

  return {
    /**
     * The kind of each question at an application, for its capture card and its draft: its
     * wording's, or where it doesn't say, their AI's. Not one that came with the question's own
     * card on screen: the person may be writing in it, and it's never swapped under them.
     */
    kindsAt:
      (where: { tabId: number; title: string }) =>
      (question: string): QuestionKind | undefined => {
        const kind = kindFromWording(question);
        if (kind !== undefined) return kind;
        const here = hereOf(where).get(question);
        return here?.aside === true ? undefined : here?.said?.kind;
      },

    /** The kind a question's own card can offer a way in for: their AI's, else its wording's. */
    kindOnCard: (
      where: { tabId: number; title: string },
      question: string,
    ): QuestionKind | undefined =>
      hereOf(where).get(question)?.said?.kind ?? kindFromWording(question),

    /** Their AI's taps for a question's capture card: none where its wording says its kind. */
    tapsFor: (where: { tabId: number; title: string }, question: string): readonly string[] => {
      const said = hereOf(where).get(question)?.said;
      return said?.asked === true ? said.taps : [];
    },

    /** What's been heard at an application so far, as one string: it changes as more comes. */
    stateAt: (where: { tabId: number; title: string }): string =>
      JSON.stringify([...hereOf(where)].map(([question, one]) => [question, one ?? null])),

    /**
     * The form's open questions to read, those it requires asked now and the others left for
     * their cards, and what each one's own card can offer to tap (`OwnTaps`), by field ID.
     */
    look(
      where: Where,
      steps: readonly Step[],
      /** The questions with no answer of theirs to offer already. */
      cards: readonly Card[],
      /** Their resume as text, for the taps it shows to come first. */
      resume: string,
      canHear: boolean,
    ): Record<string, OwnTaps> {
      const taps: Record<string, OwnTaps> = {};
      // Only what this look leaves is read as its card shows: nothing where their AI is held since.
      const left = new Map<string, () => void>();
      waiting.set(atOf(where), left);
      if (sort === undefined || !canHear) return taps;
      const onResume = compared(flat(resume));
      for (const card of cards) {
        const step = steps.find(({ field }) => field.id === card.id);
        if (step === undefined || isNeverGuessed(step.topic)) continue;
        if (card.ask.with !== 'words' || card.ask.lines !== 'several') continue;
        if (!isSorted(card.question)) continue;
        const here = hereOf(where);
        if (step.field.required) read(where, card);
        if (!here.has(card.question)) {
          left.set(card.id, () => {
            read(where, card);
          });
          taps[card.id] = { is: 'unread' };
          continue;
        }
        const one = here.get(card.question);
        if (one === undefined) taps[card.id] = { is: 'reading' };
        else if (one.said?.asked === true && isOwnCardKind(one.said.kind)) {
          const { after, more } = one.said;
          const shows = (tap: string) => within(onResume, compared(flat(tap)));
          if (one.said.taps.length === 0) continue;
          taps[card.id] = {
            is: 'read',
            onResume: one.said.taps.filter(shows),
            others: one.said.taps.filter((tap) => !shows(tap)),
            ...(after === undefined ? {} : { after }),
            ...(more === undefined ? {} : { more }),
          };
        }
      }
      return taps;
    },

    /** Reads an optional question as its card shows, once. */
    readCard: (where: { tabId: number; title: string }, id: string): void => {
      const left = waiting.get(atOf(where));
      left?.get(id)?.();
      left?.delete(id);
    },
  };
}
