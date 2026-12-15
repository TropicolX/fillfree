import { describe, expect, it } from 'vitest';
import { iconPress, type IconPressed } from './icon-press';

/* A press of fillfree's toolbar icon, in Chrome and Edge. */

describe('a press of the icon', () => {
  it('opens the panel in the tab’s window, then tells the panels it was pressed, and when', () => {
    const done: string[] = [];
    const told: IconPressed[] = [];
    const press = iconPress({
      open: (windowId) => done.push(`open ${String(windowId)}`),
      tell: (pressed) => {
        done.push('tell');
        told.push(pressed);
      },
      now: () => 1_700,
    });

    press({ windowId: 3 });

    // Opened first, straight from the press, as the browser opens a panel only then.
    expect(done).toEqual(['open 3', 'tell']);
    expect(told).toEqual([{ windowId: 3, at: 1_700 }]);
  });

  it('does nothing for a tab with no window', () => {
    const done: string[] = [];
    const press = iconPress({
      open: () => done.push('open'),
      tell: () => done.push('tell'),
    });

    press({});

    expect(done).toEqual([]);
  });
});
