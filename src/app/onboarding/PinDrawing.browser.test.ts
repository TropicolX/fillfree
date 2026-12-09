import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { PinDrawing } from './PinDrawing';
import type { Browser } from './pin-words';

/*
 * The toolbar drawn on "pin it", on its own: before fillfree is pinned, the browser's extensions
 * menu drawn open with fillfree's row, and the control that pins it in that browser marked, as its
 * step 2 names it.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

function show(browser: Browser, pinned = false) {
  const host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  flushSync(() => {
    shown.render(createElement(PinDrawing, { pinned, landing: false, browser }));
  });
  return host;
}

describe('the drawing on "pin it"', () => {
  for (const [browser, control] of [
    ['chrome', 'pin'],
    ['edge', 'eye'],
    ['firefox', 'gear'],
  ] as const) {
    it(`opens the extensions menu and marks ${browser}'s ${control}, before it's pinned`, () => {
      const drawn = show(browser);
      const menu = drawn.querySelector('[data-menu]');
      expect(menu?.textContent).toContain('Extensions');
      expect(menu?.textContent).toContain('fillfree');
      expect(menu?.querySelector('[data-control]')?.getAttribute('data-control')).toBe(control);
    });
  }

  it('draws no menu once fillfree is pinned', () => {
    expect(show('chrome', true).querySelector('[data-menu]')).toBeNull();
  });

  it('draws fillfree’s own mark wherever its icon shows: the tab, the menu and the toolbar', () => {
    // The person looks for this icon in their real menu, so the drawing never shows a plain
    // square for it.
    const before = show('chrome');
    const icons = [...before.querySelectorAll('[data-app]')];
    expect(icons).toHaveLength(2);
    for (const icon of icons) {
      expect(icon.querySelector('svg rect')).not.toBeNull();
      const { width, height } = icon.getBoundingClientRect();
      expect([width, height]).toEqual([16, 16]);
    }
    root?.unmount();
    document.body.replaceChildren();
    // Pinned: the tab's, and the toolbar's at full size.
    expect(show('chrome', true).querySelectorAll('[data-app] svg rect').length).toBeGreaterThan(0);
  });
});
