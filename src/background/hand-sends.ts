import { z } from 'zod';
import { logger } from '../lib/logger';
import type { Handlers, Sender } from '../messaging/protocol';
import { HAND_WAIT, type HandSends } from '../page/contract';
import { Answered, Document } from '../tracker/record';
import type { RecordsRepository } from '../tracker/records-repository';

/*
 * The person's own send of an application on a board's page (SPEC 4.11), as the script there
 * tells it: each press kept for its tab, with what the form held then, in the browser's session
 * storage, so the page the tab moves to is watched too; and the application kept as sent by them,
 * with what the form held, once a page says it went.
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

/** Answers the script on the boards' pages, keeping presses in `area` and sends in `records`. */
export function handSends({
  area,
  records,
  now = Date.now,
}: {
  area: HandSendStorage;
  records: Pick<RecordsRepository, 'sentByHand'>;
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
      return undefined;
    },
    watchFor: async (_, sender) => {
      const pressed = await pressedIn(sender).catch(() => undefined);
      return { for: pressed === undefined ? 0 : HAND_WAIT - (now() - pressed.at) };
    },
    // Once: the press goes as the application is kept, so another frame's word changes nothing.
    sawSent: async (_, sender) => {
      try {
        const pressed = await pressedIn(sender);
        if (pressed === undefined) return undefined;
        await area.remove(pressed.key);
        const { address, title, documents, answers } = pressed;
        await records.sentByHand({ address, title, documents, answers });
      } catch (error) {
        logger.warn('Sent by hand: the application wasn’t kept as sent', error);
      }
      return undefined;
    },
  };
}
