import type { MenuSaves } from '../app/panel/menu-saves';
import type { Posting, Saved } from '../app/panel/saving';
import { logger } from '../lib/logger';
import { PageContract } from '../page/contract';
import { isAskFirstPage } from '../permissions/hosts';

/*
 * "Save this job to fillfree" in the page's own right-click menu (SPEC 4.11), on any web page.
 * The browser lets fillfree read the tab it's pressed in for that press only (`activeTab`), so a
 * site fillfree may not use is read without being added to the ones it may, and nothing is asked
 * (SPEC 2.7). Sites it may use are read the same way, at the press.
 */

/** The menu item's ID, the one fillfree adds. */
export const SAVE_MENU = 'fillfree-save-job';

/** The script that reads the job on a page and gives it back (`src/entrypoints/job-reader.ts`). */
const READER = '/job-reader.js' as const;

/** What the browser says of a press of a menu item. */
export interface Clicked {
  menuItemId: string | number;
  /** The frame it was pressed in: `0` for the tab's own page. */
  frameId?: number;
}

/** A tab as the browser describes it to a menu item pressed in it. */
export interface MenuTab {
  id?: number;
  /** There once it's pressed, as the press lets fillfree see the tab. */
  url?: string;
}

/** The part of the browser's menus fillfree uses, so a test can stand in for it. */
export interface MenusApi {
  removeAll: () => Promise<void>;
  create: (item: {
    id: string;
    title: string;
    contexts: ['page', 'frame', 'selection'];
    documentUrlPatterns: string[];
  }) => unknown;
}

/** The part of the browser's scripting fillfree uses, so a test can stand in for it. */
export interface ScriptingApi {
  executeScript: (injection: {
    target: { tabId: number; frameIds: number[] };
    files: (typeof READER)[];
  }) => Promise<{ result?: unknown }[]>;
}

/**
 * Adds the menu item to every web page's menu, pressed on the page itself, in a frame on it, or
 * on words picked on it. Not on a link's menu, where it would read as saving the link's page.
 * Added afresh as fillfree is installed or updated and as the browser starts, so there's one.
 */
export async function addSaveMenu(menus: MenusApi): Promise<void> {
  await menus.removeAll();
  menus.create({
    id: SAVE_MENU,
    title: 'Save this job to fillfree',
    contexts: ['page', 'frame', 'selection'],
    documentUrlPatterns: ['https://*/*', 'http://*/*'],
  });
}

/**
 * Reads the job in a tab with the reader, in the frame the menu was pressed in, else in the tab's
 * own page: an employer's page may hold a board's posting in a frame, and a press in any other
 * frame (a map, a video) means the page. Throws where the page can't be read at all.
 */
export function readPressed(scripting: ScriptingApi) {
  const readIn = async (tabId: number, frameId: number): Promise<Posting> => {
    const [done] = await scripting.executeScript({
      target: { tabId, frameIds: [frameId] },
      files: [READER],
    });
    return PageContract.readPosting.response.parse(done?.result);
  };
  return async (tabId: number, frameId: number): Promise<Posting> => {
    if (frameId === 0) return readIn(tabId, 0);
    const there = await readIn(tabId, frameId).catch(() => undefined);
    if (there?.job !== undefined) return there;
    return there === undefined ? readIn(tabId, 0) : readIn(tabId, 0).catch(() => there);
  };
}

/**
 * The listener for a press of the menu item: opens the side panel beside the tab, then saves the
 * job it shows, keeping how it gets on for the panel to show (`menu-saves.ts`). On LinkedIn it
 * only opens the panel, as saving there lives in the panel (SPEC 2.6). `save` never throws: each
 * way it fails is logged where it's kept.
 */
export function saveFromMenu({
  open,
  save,
  presses,
}: {
  /** Opens the side panel beside the tab: called straight from the press, as it must be. */
  open: (tabId: number) => void;
  save: (tabId: number, frameId: number) => Promise<Saved>;
  presses: Pick<MenuSaves, 'set'>;
}) {
  // Not kept, the panel shows the page as it is; the job is saved all the same.
  const unkept = (error: unknown) => {
    logger.warn('Save menu: how a press got on wasn’t kept for the side panel', error);
  };
  return (clicked: Clicked, tab?: MenuTab): void => {
    if (clicked.menuItemId !== SAVE_MENU || tab?.id === undefined) return;
    const { id: tabId, url: address } = tab;
    // Before anything waits: a browser opens its side panel only in answer to a press.
    open(tabId);
    if (address !== undefined && isAskFirstPage(address)) return;
    void (async () => {
      await presses.set(tabId, address, { is: 'saving' }).catch(unkept);
      const saved = await save(tabId, clicked.frameId ?? 0);
      await presses.set(tabId, address, saved).catch(unkept);
    })();
  };
}
