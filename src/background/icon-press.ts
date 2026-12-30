import { z } from 'zod';
import { logger } from '../lib/logger';
import type { Contract } from '../messaging/protocol';

/*
 * fillfree's toolbar icon in Chrome and Edge (DESIGN, "The panel beside a form on a site fillfree
 * may not use yet"). It opens the side panel from fillfree's own code, as the browser lets fillfree
 * into the tab it's pressed on (`activeTab`) only then; opened by the browser itself
 * (`openPanelOnActionClick`), the panel gets into nothing. A panel open already hears of the press
 * and decides (`src/app/panel/icon-heard.ts`): beside a form on a site the person hasn't allowed,
 * it looks again, so a press on the form always gets the panel's ask; anywhere else it closes, as
 * the icon did before. Firefox's sidebar has its own press, which lets fillfree in already.
 */

/** What the background tells fillfree's pages of a press of the icon: in which window, and when. */
export const IconNews = {
  pressed: {
    request: z.object({ windowId: z.number(), at: z.number() }),
    response: z.undefined(),
  },
} satisfies Contract;

/** A press of the icon, as the panels hear of it. */
export type IconPressed = z.infer<typeof IconNews.pressed.request>;

/** A tab the icon is pressed on: the press lets fillfree see its address. */
interface PressedTab {
  id?: number | undefined;
  url?: string | undefined;
  windowId?: number;
}

/**
 * Keeps the page the icon was pressed on (`src/permissions/pages-pressed.ts`). A page of the
 * browser's own has no site to keep, and one that can't be kept is logged.
 */
export const keepPressed =
  (keep: (tabId: number, address: string) => Promise<void>) =>
  async ({ id, url }: PressedTab): Promise<void> => {
    if (id === undefined || url === undefined || !/^https?:/.test(url)) return;
    try {
      await keep(id, url);
    } catch (error) {
      logger.warn('Icon: the page it was pressed on wasn’t kept', error);
    }
  };

/**
 * The listener for a press of the icon: opens the panel in the tab's window straight from the
 * press, as the browser opens one only then (one open already stays as it is), keeps the page it
 * was pressed on, then tells the panels, with when it was pressed.
 */
export function iconPress({
  open,
  kept,
  tell,
  now = Date.now,
}: {
  open: (windowId: number) => void;
  kept: (tab: PressedTab) => Promise<void>;
  tell: (pressed: IconPressed) => void;
  now?: () => number;
}) {
  return async (tab: PressedTab): Promise<void> => {
    if (tab.windowId === undefined) return;
    const { windowId } = tab;
    const at = now();
    open(windowId);
    await kept(tab);
    tell({ windowId, at });
  };
}
