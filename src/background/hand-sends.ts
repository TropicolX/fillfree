import { z } from 'zod';
import type { HandSents } from '../app/panel/hand-sent';
import { logger } from '../lib/logger';
import type { Handlers, Sender } from '../messaging/protocol';
import { HAND_WAIT, type HandSends } from '../page/contract';
import { Answered, Document } from '../tracker/record';
import type { RecordsRepository } from '../tracker/records-repository';

/*
 * The person's own send of an application on a board's page (SPEC 4.11), as the script there
 * tells it: each press kept for its tab, with what the form held then, in the browser's session
 * storage, so the page the tab moves to is watched too; and the application kept as sent by them,
 * with what the form held, once a page says it went, for the side panel beside the tab to say.
 */

/** The browser's session storage, as this uses it, so a test can stand in for it. */
export interface HandSendStorage {
  get: (key: string) => Promise<Record<string, unknown>>;
  set: (items: Record<string, unknown>) => Promise<void>;
  remove: (key: string) => Promise<void>;
}

const Pressed = z.object({
  address: z.string(),
  title: z.string(),
  at: z.number(),
  documents: z.array(Document),
  answers: z.array(Answered),
});

const keyOf = (tabId: number) => `handSend ${String(tabId)}`;

/**
 * Answers the script on the boards' pages, keeping presses in `area`, sends in `records`, and
 * what the side panel says of each in `sents`.
 */
export function handSends({
  area,
  records,
  sents,
  now = Date.now,
}: {
  area: HandSendStorage;
  records: Pick<RecordsRepository, 'sentByHand'>;
  sents: Pick<HandSents, 'set' | 'forget'>;
  now?: () => number;
}): Handlers<typeof HandSends> {
  /** The press in the sender's tab, while its pages are still watched. */
  const pressedIn = async ({ tab }: Sender) => {
    if (tab?.id === undefined) return undefined;
    const key = keyOf(tab.id);
    const kept = Pressed.safeParse((await area.get(key))[key]);
    if (!kept.success || now() - kept.data.at >= HAND_WAIT) return undefined;
    return { key, ...kept.data };
  };
  return {
    pressedSend: async (press, { tab }) => {
      if (tab?.id === undefined) return undefined;
      try {
        await area.set({ [keyOf(tab.id)]: { ...press, at: now() } });
      } catch (error) {
        logger.warn('Sent by hand: the press wasn’t kept for its tab', error);
      }
      // The panel's line beside the tab was for the send before, whether or not this one is
      // kept as new: a board that thanks every applicant at one address would show it again.
      try {
        await sents.forget(tab.id);
      } catch (error) {
        logger.warn('Sent by hand: the side panel’s last line wasn’t cleared for its tab', error);
      }
      return undefined;
    },
    watchFor: async (_, sender) => {
      const pressed = await pressedIn(sender).catch(() => undefined);
      return { for: pressed === undefined ? 0 : HAND_WAIT - (now() - pressed.at) };
    },
    // Once: the press goes as the application is kept, so another frame's word changes nothing.
    sawSent: async (_, sender) => {
      let sent;
      try {
        const pressed = await pressedIn(sender);
        if (pressed === undefined) return undefined;
        await area.remove(pressed.key);
        const { address, title, documents, answers } = pressed;
        sent = await records.sentByHand({ address, title, documents, answers });
      } catch (error) {
        logger.warn('Sent by hand: the application wasn’t kept as sent', error);
        return undefined;
      }
      // Said beside the tab while it shows this page; not for one sent before, which nothing
      // changed. Where the browser gives no address, there's no telling when the page has gone.
      const { tab } = sender;
      if (sent.was === 'sent' || tab?.id === undefined || tab.url === undefined) return undefined;
      try {
        await sents.set(tab.id, tab.url, { id: sent.record.id, was: sent.was });
      } catch (error) {
        logger.warn('Sent by hand: the side panel’s line wasn’t kept for its tab', error);
      }
      return undefined;
    },
  };
}
