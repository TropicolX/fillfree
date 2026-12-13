import { describe, expect, it } from 'vitest';
import { handSentsBeside, handSentsIn } from './hand-sent';
import type { MenuSaveStorage, SessionChanges } from './menu-saves';

/* Applications sent by hand, kept for the side panel in a stand-in for session storage. */

/** Session storage as the browser keeps it, telling who listens what changed. */
function session() {
  const kept: Record<string, unknown> = {};
  const listeners = new Set<(keys: readonly string[]) => void>();
  const area: MenuSaveStorage = {
    get: (key) => Promise.resolve(key in kept ? { [key]: kept[key] } : {}),
    set: (items) => {
      Object.assign(kept, items);
      for (const listener of listeners) listener(Object.keys(items));
      return Promise.resolve();
    },
    remove: (key) => {
      Reflect.deleteProperty(kept, key);
      for (const listener of listeners) listener([key]);
      return Promise.resolve();
    },
  };
  const changes: SessionChanges = (heard) => {
    listeners.add(heard);
    return () => listeners.delete(heard);
  };
  return { kept, area, changes };
}

const THANKS = 'https://jobs.lever.co/northwind/5d2e8f40-aa13-4b6e-9c3f-0e7d1b2a4c58/thanks';

describe('applications sent by hand, as the side panel says them', () => {
  it('gives one back while its tab shows the page that said it went, however it was reached', async () => {
    const { area, changes } = session();
    const sents = handSentsIn(area, changes);

    await sents.set(7, THANKS, { id: 'r1', was: 'none' });

    expect(await sents.shownAt(7, THANKS)).toEqual({ id: 'r1', was: 'none' });
    expect(await sents.shownAt(7, `${THANKS}?lever-source=Indeed#top`)).toEqual({
      id: 'r1',
      was: 'none',
    });
  });

  it('gives none for another page, another tab, an address that isn’t one, or none', async () => {
    const { area, changes, kept } = session();
    const sents = handSentsIn(area, changes);
    await sents.set(7, THANKS, { id: 'r1', was: 'unsent' });

    expect(await sents.shownAt(7, THANKS.replace(/thanks$/, 'apply'))).toBeUndefined();
    expect(await sents.shownAt(8, THANKS)).toBeUndefined();
    expect(await sents.shownAt(7, 'not an address')).toBeUndefined();
    expect(await sents.shownAt(7, undefined)).toBeUndefined();
    // Nor for what isn't fillfree's own.
    kept['handSent 9'] = { address: THANKS, id: 'r1', was: 'sent' };
    expect(await sents.shownAt(9, THANKS)).toBeUndefined();
    kept['handSent 10'] = { address: 'not an address', id: 'r1', was: 'none' };
    expect(await sents.shownAt(10, undefined)).toBeUndefined();
    expect(await sents.shownAt(10, 'not an address')).toBeUndefined();
  });

  it('tells a tab’s watcher when its own changes or goes, and stops when told', async () => {
    const { area, changes } = session();
    const sents = handSentsIn(area, changes);
    let heard = 0;
    const stop = sents.watch(7, () => {
      heard += 1;
    });

    await sents.set(8, THANKS, { id: 'r2', was: 'none' });
    await sents.set(7, THANKS, { id: 'r1', was: 'none' });
    await sents.forget(7);
    expect(await sents.shownAt(7, THANKS)).toBeUndefined();
    stop();
    await sents.set(7, THANKS, { id: 'r1', was: 'none' });

    expect(heard).toBe(2);
  });

  it('beside the tabs, asks the browser the tab’s address, and gives none for a tab that’s gone', async () => {
    const { area, changes } = session();
    const sents = handSentsIn(area, changes);
    await sents.set(7, THANKS, { id: 'r1', was: 'none' });
    await sents.set(8, THANKS, { id: 'r2', was: 'none' });
    const beside = handSentsBeside(sents, (tabId) =>
      tabId === 7 ? Promise.resolve(THANKS) : Promise.reject(new Error('No tab with id: 8.')),
    );

    expect(await beside.shown(7)).toEqual({ id: 'r1', was: 'none' });
    expect(await beside.shown(8)).toBeUndefined();
  });
});
