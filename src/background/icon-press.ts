import { z } from 'zod';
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

/**
 * The listener for a press of the icon: opens the panel in the tab's window straight from the
 * press, as the browser opens one only then (one open already stays as it is), and tells the
 * panels, with when it was pressed.
 */
export function iconPress({
  open,
  tell,
  now = Date.now,
}: {
  open: (windowId: number) => void;
  tell: (pressed: IconPressed) => void;
  now?: () => number;
}) {
  return (tab: { windowId?: number }): void => {
    if (tab.windowId === undefined) return;
    const at = now();
    open(tab.windowId);
    tell({ windowId: tab.windowId, at });
  };
}
