import { afterEach, describe, expect, it } from 'vitest';
import { setLogSink } from '../lib/logger';
import { iconPress, keepPressed, type IconPressed } from './icon-press';

/* A press of fillfree's toolbar icon, in Chrome and Edge. */

describe('a press of the icon', () => {
  it('opens the panel in the tab’s window, keeps the page, then tells the panels, and when', async () => {
    const done: string[] = [];
    const told: IconPressed[] = [];
    const press = iconPress({
      open: (windowId) => done.push(`open ${String(windowId)}`),
      kept: async ({ id }) => {
        await Promise.resolve();
        done.push(`keep ${String(id)}`);
      },
      tell: (pressed) => {
        done.push('tell');
        told.push(pressed);
      },
      now: () => 1_700,
    });

    const pressed = press({ id: 7, windowId: 3 });

    // Opened first, straight from the press, as the browser opens a panel only then.
    expect(done).toEqual(['open 3']);
    await pressed;
    // Kept before they're told, as a panel looks at the page as it hears.
    expect(done).toEqual(['open 3', 'keep 7', 'tell']);
    expect(told).toEqual([{ windowId: 3, at: 1_700 }]);
  });

  it('does nothing for a tab with no window', async () => {
    const done: string[] = [];
    const press = iconPress({
      open: () => done.push('open'),
      kept: () => Promise.resolve(void done.push('keep')),
      tell: () => done.push('tell'),
    });

    await press({});

    expect(done).toEqual([]);
  });
});

describe('keeping the page it was pressed on', () => {
  let unsink: (() => void) | undefined;
  afterEach(() => {
    unsink?.();
    unsink = undefined;
  });

  it('keeps a web page, by its tab and address, and none of the browser’s own', async () => {
    const kept: [number, string][] = [];
    const keep = keepPressed((tabId, address) => Promise.resolve(void kept.push([tabId, address])));

    await keep({ id: 7, url: 'https://northwind.bamboohr.com/careers/41', windowId: 3 });
    await keep({ id: 7, url: 'chrome://newtab/', windowId: 3 });
    await keep({ id: 7, windowId: 3 });
    await keep({ url: 'https://northwind.bamboohr.com/careers/41', windowId: 3 });

    expect(kept).toEqual([[7, 'https://northwind.bamboohr.com/careers/41']]);
  });

  it('says so where it can’t be kept, and goes on', async () => {
    const logged: string[] = [];
    unsink = setLogSink((_level, message) => logged.push(message));
    const keep = keepPressed(() => Promise.reject(new Error('QUOTA_BYTES quota exceeded')));

    await keep({ id: 7, url: 'https://northwind.bamboohr.com/careers/41' });

    expect(logged).toEqual(['Icon: the page it was pressed on wasn’t kept']);
  });
});
