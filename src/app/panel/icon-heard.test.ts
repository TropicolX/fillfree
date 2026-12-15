import { describe, expect, it } from 'vitest';
import { iconHeard } from './icon-heard';

/* The side panel hearing of a press of fillfree's icon while it's open. */

const OPENED = 1_000;
const WINDOW = 3;

/** The panel, opened at `OPENED` in `WINDOW`, beside a form to allow or not; what it did. */
function panel(formToAllow: () => Promise<boolean>) {
  const did: string[] = [];
  const heard = iconHeard({
    opened: OPENED,
    windowOf: () => Promise.resolve(WINDOW),
    formToAllow,
    look: () => did.push('look'),
    close: () => did.push('close'),
  });
  return { heard, did };
}

describe('a press of the icon, heard by the open panel', () => {
  it('looks again beside a form on a site to allow, so the press gets the ask', async () => {
    const { heard, did } = panel(() => Promise.resolve(true));

    await heard({ windowId: WINDOW, at: 2_000 });

    expect(did).toEqual(['look']);
  });

  it('closes the panel anywhere else, as the icon did before', async () => {
    const { heard, did } = panel(() => Promise.resolve(false));

    await heard({ windowId: WINDOW, at: 2_000 });

    expect(did).toEqual(['close']);
  });

  it('closes it where the page can’t be checked', async () => {
    const { heard, did } = panel(() => Promise.reject(new Error('No tab with id: 7.')));

    await heard({ windowId: WINDOW, at: 2_000 });

    expect(did).toEqual(['close']);
  });

  it('leaves alone the press that opened it, and one in another window', async () => {
    const { heard, did } = panel(() => Promise.resolve(true));

    await heard({ windowId: WINDOW, at: OPENED - 5 });
    await heard({ windowId: WINDOW + 1, at: 2_000 });

    expect(did).toEqual([]);
  });
});
