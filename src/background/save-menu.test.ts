import { describe, expect, it } from 'vitest';
import type { Posting, Saved } from '../app/panel/saving';
import type { JobOnPage } from '../page/posting/job';
import {
  addSaveMenu,
  readPressed,
  SAVE_MENU,
  saveFromMenu,
  type MenusApi,
  type ScriptingApi,
} from './save-menu';

/* "Save this job to fillfree" in the page's own menu, over stand-ins for the browser's APIs. */

const JOB: JobOnPage = {
  title: 'Deck Officer',
  company: 'Island Lines',
  place: 'Portsmouth',
  facts: {},
  parts: [{ headings: [], lines: ['Keep the morning watch on the island crossing.'] }],
  from: 'data',
};
const PAGE = 'https://careers.islandlines.example/jobs/deck-officer';
const SAVED: Saved = {
  is: 'saved',
  job: { id: 'a1', title: 'Deck Officer', company: 'Island Lines', place: 'Portsmouth' },
};

describe('the page menu’s item', () => {
  it('is added afresh on every web page, never on a link’s menu', async () => {
    const calls: unknown[] = [];
    const menus: MenusApi = {
      removeAll: () => {
        calls.push('removeAll');
        return Promise.resolve();
      },
      create: (item) => calls.push(item),
    };

    await addSaveMenu(menus);

    expect(calls).toEqual([
      'removeAll',
      {
        id: SAVE_MENU,
        title: 'Save this job to fillfree',
        contexts: ['page', 'frame', 'selection'],
        documentUrlPatterns: ['https://*/*', 'http://*/*'],
      },
    ]);
  });
});

/** The menu's listener, with what it opened and saved, in the order it did them. */
function pressing() {
  const did: string[] = [];
  const pressed = saveFromMenu({
    open: (tabId) => did.push(`open ${String(tabId)}`),
    save: (tabId, frameId) => {
      did.push(`save ${String(tabId)} in ${String(frameId)}`);
      return Promise.resolve(SAVED);
    },
  });
  return { did, pressed };
}

describe('a press of the page menu’s item', () => {
  it('opens the panel beside the tab before anything waits, then saves the job pressed on', () => {
    const { did, pressed } = pressing();

    pressed({ menuItemId: SAVE_MENU, frameId: 3 }, { id: 7, url: PAGE });

    // Both before the listener returns: the panel opens only straight from the press.
    expect(did).toEqual(['open 7', 'save 7 in 3']);
  });

  it('saves the tab’s own page where the press came from it', () => {
    const { did, pressed } = pressing();
    pressed({ menuItemId: SAVE_MENU }, { id: 7, url: PAGE });
    expect(did).toEqual(['open 7', 'save 7 in 0']);
  });

  it('on LinkedIn only opens the panel, where saving is', () => {
    const { did, pressed } = pressing();
    pressed(
      { menuItemId: SAVE_MENU, frameId: 0 },
      { id: 7, url: 'https://www.linkedin.com/jobs/view/4100000000/' },
    );
    expect(did).toEqual(['open 7']);
  });

  it('does nothing for another item, or with no tab', () => {
    const { did, pressed } = pressing();
    pressed({ menuItemId: 'another' }, { id: 7, url: PAGE });
    pressed({ menuItemId: SAVE_MENU });
    pressed({ menuItemId: SAVE_MENU }, { url: PAGE });
    expect(did).toEqual([]);
  });
});

/** Scripting whose reader answers in each frame as given, and the frames it was put in. */
function scripting(frames: Record<number, Posting | Error | undefined>) {
  const asked: unknown[] = [];
  const api: ScriptingApi = {
    executeScript: (injection) => {
      asked.push(injection);
      const [frameId = -1] = injection.target.frameIds;
      const read = frames[frameId];
      return read instanceof Error ? Promise.reject(read) : Promise.resolve([{ result: read }]);
    },
  };
  return { api, asked };
}

const NONE: Posting = { address: PAGE };
const FOUND: Posting = { job: JOB, address: PAGE };
const IN_FRAME: Posting = { job: { ...JOB, title: 'Bosun' }, address: 'https://boards.example/1' };

describe('reading the job where the menu was pressed', () => {
  it('puts the reader in the tab’s own page, and gives back what it read', async () => {
    const { api, asked } = scripting({ 0: FOUND });

    expect(await readPressed(api)(7, 0)).toEqual(FOUND);
    expect(asked).toEqual([{ target: { tabId: 7, frameIds: [0] }, files: ['/job-reader.js'] }]);
  });

  it('reads the frame pressed in where the job is in it, and nothing else', async () => {
    const { api, asked } = scripting({ 0: FOUND, 4: IN_FRAME });

    expect(await readPressed(api)(7, 4)).toEqual(IN_FRAME);
    expect(asked).toHaveLength(1);
  });

  it('reads the page where the frame pressed in has no job, or can’t be read', async () => {
    expect(await readPressed(scripting({ 0: FOUND, 4: NONE }).api)(7, 4)).toEqual(FOUND);
    expect(
      await readPressed(scripting({ 0: FOUND, 4: new Error('Cannot access contents') }).api)(7, 4),
    ).toEqual(FOUND);
  });

  it('says no job where the frame had none and the page can’t be read', async () => {
    const { api } = scripting({ 0: new Error('Cannot access contents'), 4: NONE });
    expect(await readPressed(api)(7, 4)).toEqual(NONE);
  });

  it('throws where the page can’t be read, or gives back no job and no address', async () => {
    const why = new Error('Cannot access a chrome:// URL');
    await expect(readPressed(scripting({ 0: why }).api)(7, 0)).rejects.toBe(why);
    await expect(readPressed(scripting({ 0: undefined }).api)(7, 0)).rejects.toThrow();
    await expect(
      readPressed(scripting({ 0: why, 4: new Error('Cannot access contents') }).api)(7, 4),
    ).rejects.toBe(why);
  });
});
