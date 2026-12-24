import { describe, expect, it } from 'vitest';
import { ERRORS } from '../../errors/errors';
import {
  menuSavesIn,
  type MenuSave,
  type MenuSaveStorage,
  type SessionChanges,
} from './menu-saves';
import type { Saved } from './saving';

/* The page menu's presses, kept for the side panel in a stand-in for session storage. */

/** Session storage as the browser keeps it, telling who listens what changed. */
function session() {
  const kept: Record<string, unknown> = {};
  const listeners = new Set<(keys: readonly string[]) => void>();
  const tell = (keys: string[]) => {
    for (const listener of listeners) listener(keys);
  };
  const area: MenuSaveStorage = {
    get: (key) => Promise.resolve(key in kept ? { [key]: kept[key] } : {}),
    set: (items) => {
      Object.assign(kept, items);
      tell(Object.keys(items));
      return Promise.resolve();
    },
    remove: (key) => {
      // eslint-disable-next-line @typescript-eslint/no-dynamic-delete -- a stand-in's own record
      delete kept[key];
      tell([key]);
      return Promise.resolve();
    },
  };
  const changes: SessionChanges = (heard) => {
    listeners.add(heard);
    return () => listeners.delete(heard);
  };
  return { kept, area, changes, listeners };
}

const PAGE = 'https://careers.northwind.example/jobs/12';
const SAVED: Extract<Saved, { is: 'saved' }> = {
  is: 'saved',
  job: {
    id: 'a1',
    title: 'Freight Planner',
    company: 'Northwind Freight',
    place: 'Leeds',
    pay: { currency: 'GBP', min: 32_000, max: 36_000, per: 'year' },
    stage: 'saved',
  },
};

describe('the page menu’s presses', () => {
  it('gives a press back while its tab shows the page it was pressed on', async () => {
    const { area, changes } = session();
    const saves = menuSavesIn(area, changes);

    await saves.set(7, PAGE, { is: 'saving' });
    expect(await saves.shownAt(7, PAGE)).toEqual({ is: 'saving' });
    await saves.set(7, PAGE, SAVED);
    expect(await saves.shownAt(7, PAGE)).toEqual(SAVED);
    // With what the save made, for its "Undo".
    const made: MenuSave = { ...SAVED, job: { ...SAVED.job, made: { jobId: 'j1' } } };
    await saves.set(7, PAGE, made);
    expect(await saves.shownAt(7, PAGE)).toEqual(made);
  });

  it('gives none once the tab shows another page, or the browser no longer says which', async () => {
    const { area, changes } = session();
    const saves = menuSavesIn(area, changes);
    await saves.set(7, PAGE, SAVED);

    expect(await saves.shownAt(7, `${PAGE}/apply`)).toBeUndefined();
    expect(await saves.shownAt(7, undefined)).toBeUndefined();
    expect(await saves.shownAt(8, PAGE)).toBeUndefined();
  });

  it('gives a press kept with no address back on whatever page its tab shows', async () => {
    const { area, changes } = session();
    const saves = menuSavesIn(area, changes);
    await saves.set(7, undefined, SAVED);
    expect(await saves.shownAt(7, undefined)).toEqual(SAVED);
    expect(await saves.shownAt(7, PAGE)).toEqual(SAVED);
  });

  it('gives a failure back with fillfree’s own words, and anything else kept as none', async () => {
    const { kept, area, changes } = session();
    const saves = menuSavesIn(area, changes);

    await saves.set(7, PAGE, { is: 'failed', error: ERRORS.jobUnfound });
    expect(await saves.shownAt(7, PAGE)).toEqual({ is: 'failed', error: ERRORS.jobUnfound });
    expect(kept['menuSave 7']).toEqual({
      address: PAGE,
      save: { is: 'failed', error: 'jobUnfound' },
    });

    kept['menuSave 7'] = { address: PAGE, save: { is: 'failed', error: 'aiUnreachable' } };
    expect(await saves.shownAt(7, PAGE)).toBeUndefined();
    // A save kept before saves said where they stand: the panel looks the job up itself.
    const { stage: _, ...unstaged } = SAVED.job;
    kept['menuSave 7'] = { address: PAGE, save: { is: 'saved', job: unstaged } };
    expect(await saves.shownAt(7, PAGE)).toBeUndefined();
    kept['menuSave 7'] = 'saved';
    expect(await saves.shownAt(7, PAGE)).toBeUndefined();
  });

  it('forgets a press once dropped, and only that tab’s', async () => {
    const { area, changes } = session();
    const saves = menuSavesIn(area, changes);
    await saves.set(7, PAGE, SAVED);
    await saves.set(8, PAGE, { is: 'saving' });

    await saves.drop(7);

    expect(await saves.shownAt(7, PAGE)).toBeUndefined();
    expect(await saves.shownAt(8, PAGE)).toEqual({ is: 'saving' });
  });

  it('tells whoever watches a tab of each change to its press, and no other, till they stop', async () => {
    const { area, changes, listeners } = session();
    const saves = menuSavesIn(area, changes);
    let heard = 0;
    const stop = saves.watch(7, () => {
      heard += 1;
    });

    await saves.set(7, PAGE, { is: 'saving' });
    await saves.set(8, PAGE, { is: 'saving' });
    await saves.set(7, PAGE, SAVED);
    await saves.drop(7);
    expect(heard).toBe(3);

    stop();
    expect(listeners.size).toBe(0);
  });
});
