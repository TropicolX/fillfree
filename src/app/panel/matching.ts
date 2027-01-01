import { keptFor, sameAsked, type Kept } from '../../bank/kept';
import { isNeverGuessed } from '../../engine/classify';
import type { Step } from '../../engine/plan';
import { logger } from '../../lib/logger';
import { keptUnder, type KeptOffer } from './cards';
import { applicationAt } from './drafts';
import type { PanelServices } from './seen';

/*
 * Earlier answers to a question asked another way (SPEC 4.2's saved answers "reused by autofill
 * and Ask AI"; SPEC 2.3's light tasks; DESIGN 7, "Earlier answers to a question asked another
 * way"): a form's open questions with no answer kept in their words, matched by their AI to the
 * questions of answers kept before, each offered on its card for their press, never put in by
 * "Fill it".
 */

/** The most answers kept before whose questions are sent: the ones kept most recently. */
const MOST_EARLIER = 40;

/** The boxes an open question is answered in: never a choice, a tick or a file. */
const OPEN = new Set<Step['field']['kind']>(['text', 'longText']);

/**
 * What their AI said of a question at an application: still out; nothing to offer; nothing to
 * offer as it came while the question's card was on screen; or the earlier question it's the same
 * as.
 */
type Said = { is: 'waiting' } | { is: 'none' } | { is: 'aside' } | { is: 'same'; earlier: string };

/**
 * What their AI has said at a form: the earlier answers offered to its questions; the questions it
 * holds off a capture card and a one-tap question, by their cards' IDs; and those of them it has
 * yet to say anything of.
 */
export interface Matched {
  offers: KeptOffer[];
  held: string[];
  matching: string[];
}

/** Where a form is: its tab, its title, and its address where it has one. */
interface Where {
  tabId: number;
  title: string;
  address?: string | undefined;
}

/**
 * Each question is sent once for the panel's life, by its form, in one request a look. As it's
 * answered, `again` is told the form, for its cards (and the capture card held off them) to be
 * dealt again. What comes for a question whose card is on screen by then is set aside, and its
 * card stays as it is, with no capture card in its place: the person may be writing in its box.
 * A failed request says so in the log and offers nothing.
 */
export function matching(
  match: PanelServices['match'],
  /** Their AI has said what it matched at a form. */
  again: (where: Where) => void,
  /** The question whose card the panel shows now at an application, by its field's ID. */
  shown: (tabId: number, title: string) => string | undefined,
) {
  const said = new Map<string, Said>();
  const at = (where: Where, question: string) =>
    JSON.stringify([where.tabId, where.title, question]);

  /**
   * The answers kept before whose questions may be matched at a form, the 40 kept most recently,
   * and its open questions with no answer kept in their words, by their cards' IDs.
   */
  const askable = (steps: readonly Step[], kept: readonly Kept[]) => {
    const askedHere = steps.flatMap((step) => keptUnder(step, steps) ?? []);
    // Never one this form asks in its own words: that one is put in, or offered, as it is.
    const earlier = kept
      .filter((each) => !askedHere.some((question) => sameAsked(question, each.question)))
      .slice(0, MOST_EARLIER);
    const open = steps.flatMap((step) => {
      if (step.by !== 'model' || isNeverGuessed(step.topic) || !OPEN.has(step.field.kind)) {
        return [];
      }
      const question = keptUnder(step, steps);
      return question === undefined || keptFor(question, kept) !== undefined
        ? []
        : [{ id: step.field.id, question }];
    });
    return { earlier, open };
  };

  /**
   * What their AI has said at a form so far: the earlier answers offered to its questions, each
   * to one question in the form's order, under its words; and the questions no capture card or
   * one-tap question may take, by their cards' IDs: those still waiting on it (`matching`), and
   * those set aside.
   */
  const saidIn = (where: Where, { earlier, open }: ReturnType<typeof askable>): Matched => {
    const offers: KeptOffer[] = [];
    const held: string[] = [];
    const matching: string[] = [];
    for (const { id, question } of open) {
      const now = said.get(at(where, question));
      if (now?.is === 'waiting') matching.push(id);
      if (now?.is === 'waiting' || now?.is === 'aside') held.push(id);
      if (now?.is !== 'same') continue;
      const before = keptFor(now.earlier, earlier);
      if (before === undefined || offers.some((each) => each.asked === before.question)) continue;
      offers.push({ ...before, question, asked: before.question });
    }
    return { offers, held, matching };
  };

  return {
    /**
     * At a look: what their AI has said at the form so far (`matched`), having asked it about the
     * questions not yet asked, where it can hear.
     */
    look(where: Where, steps: readonly Step[], kept: readonly Kept[], canHear: boolean): Matched {
      const here = askable(steps, kept);
      const { earlier, open } = here;
      const fresh = open.filter(({ question }) => !said.has(at(where, question)));
      if (match !== undefined && canHear && fresh.length > 0 && earlier.length > 0) {
        for (const { question } of fresh) said.set(at(where, question), { is: 'waiting' });
        const now = fresh.map(({ question }) => question);
        void match(
          now,
          earlier.map(({ question }) => question),
          applicationAt(where.address, where.title),
        )
          .catch((error: unknown) => {
            logger.warn('Panel: their AI couldn’t match questions to answers kept before', error);
            return new Map<string, string>();
          })
          .then((pairs) => {
            const onScreen = shown(where.tabId, where.title);
            for (const { id, question } of fresh) {
              const before = pairs.get(question);
              said.set(
                at(where, question),
                id === onScreen
                  ? { is: 'aside' }
                  : before === undefined
                    ? { is: 'none' }
                    : { is: 'same', earlier: before },
              );
            }
            again(where);
          });
      }
      return saidIn(where, here);
    },
    /**
     * What their AI has said at a form so far, asking it nothing: for the cards a look dealt to be
     * dealt again where the person has begun, which a look would begin afresh.
     */
    matched: (where: Where, steps: readonly Step[], kept: readonly Kept[]): Matched =>
      saidIn(where, askable(steps, kept)),
  };
}
