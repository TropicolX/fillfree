import { markedIn } from '../../companies/here';
import { logger } from '../../lib/logger';
import type { Desk } from './desk';
import type { PanelServices } from './seen';
import { typedIn, type LeftOn, type TypedAnswer } from './typed-answers';

/*
 * The answers typed on a form's page, offered once the person sent it themselves (DESIGN 7,
 * "Answers typed on the page"): read from what its record was sent with, and kept at their press
 * as a card's answer is.
 */
export function keepingTyped(
  desk: Desk,
  kept: PanelServices['kept'],
  leftOn: (tabId: number) => LeftOn | undefined,
) {
  return {
    /**
     * What to offer for the application sent by hand in a tab, by its record's ID: none where the
     * panel didn't read its form, nothing there was theirs, or nothing can be kept or read.
     */
    offers: async (tabId: number, id: string): Promise<readonly TypedAnswer[]> => {
      const left = leftOn(tabId);
      const { keepAnswer, records } = desk;
      if (left === undefined || left.theirs.length === 0) return [];
      if (keepAnswer === undefined || records === undefined) return [];
      try {
        const [sent, earlier] = await Promise.all([records.sent(id), kept?.() ?? []]);
        return sent === undefined ? [] : typedIn(left.theirs, sent, earlier);
      } catch (error) {
        logger.warn('Panel: the answers an application was sent with weren’t read', error);
        return [];
      }
    },
    /**
     * Keeps each answer chosen, as a card's answer is kept: under its question's words, a company
     * its words name marked to swap on reuse (SPEC 4.14), and the application noted as one that
     * used it. Fails where one wasn't kept, for them all to be tried again: keeping one again
     * takes its own place.
     */
    keep: async (tabId: number, id: string, chosen: readonly TypedAnswer[]): Promise<void> => {
      const { keepAnswer, records } = desk;
      const company = leftOn(tabId)?.company;
      try {
        if (keepAnswer === undefined) throw new Error('Nothing here can keep an answer.');
        for (const { question, topic, words } of chosen) {
          const entry = await keepAnswer({
            question,
            topic,
            words,
            company: markedIn(words, company),
          });
          await records?.used(entry.id, id).catch((error: unknown) => {
            logger.warn('Panel: an answer’s use in an application wasn’t kept', error);
          });
        }
      } catch (error) {
        logger.warn('Panel: answers typed on the page weren’t kept', error);
        throw error;
      }
    },
  };
}
