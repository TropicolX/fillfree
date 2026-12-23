import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { withMotion } from '../../ui/browser-test-motion';
import { PinDrawing } from './PinDrawing';
import styles from './pin-drawing.module.css';
import type { Browser } from './pin-words';

/*
 * The corner of a browser drawn on "pin it", on its own: before fillfree is pinned, the browser's
 * extensions menu drawn open with fillfree's row, and the control that pins it in that browser
 * marked, as its step 2 names it.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
  delete document.documentElement.dataset['theme'];
});

/** The colour `value` is drawn in on the page, a token resolved. */
function drawn(value: string) {
  const probe = document.createElement('span');
  probe.style.color = value;
  document.body.append(probe);
  const { color } = getComputedStyle(probe);
  probe.remove();
  return color;
}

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

/** Pins fillfree in the drawing shown, as the step does on the visit it happens. */
function pin() {
  flushSync(() => {
    root?.render(createElement(PinDrawing, { pinned: true, landing: true, browser: 'chrome' }));
  });
}

/** The drawing's toolbar, 96px, and its edges, 1px each: all there is of it once pinned. */
const TOOLBAR_ALONE = 98;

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

  it('rings what to click in the colour a press takes, in dark too', () => {
    // The ring says "click here", so it's drawn as the theme's buttons are: dark's accent is a
    // pale periwinkle that the menu's white words outshine. (In light the two are one cobalt.)
    document.documentElement.dataset['theme'] = 'dark';
    const control = show('chrome').querySelector('[data-control]');
    const primary = drawn('var(--primary)');
    const { color, boxShadow } = getComputedStyle(control ?? document.body);
    expect(color).toBe(primary);
    expect(boxShadow).toContain(primary);
  });

  it('sends a ring out from what to click three times as the page comes in', async () => {
    await withMotion();
    const control = show('chrome').querySelector('[data-control]');
    const rings = (control?.getAnimations({ subtree: true }) ?? []).map((ring) => ({
      on: (ring.effect as KeyframeEffect).pseudoElement,
      ...ring.effect?.getTiming(),
    }));
    expect(rings).toEqual([
      expect.objectContaining({ on: '::after', delay: 800, duration: 1200, iterations: 3 }),
    ]);
  });

  it('sends no ring out with reduced motion', () => {
    const control = show('chrome').querySelector('[data-control]');
    expect(control?.getAnimations({ subtree: true })).toEqual([]);
  });

  it('draws no menu once fillfree is pinned', () => {
    expect(show('chrome', true).querySelector('[data-menu]')).toBeNull();
  });

  it('draws the toolbar’s corner close up: no tab, no way back, no page under the menu', () => {
    const drawing = show('chrome').firstElementChild ?? document.body;
    expect(drawing.textContent).not.toContain('fillfree setup');
    // The toolbar starts with its address bar, running in from the faded edge.
    const frame = drawing.firstElementChild ?? document.body;
    const toolbar = frame.firstElementChild ?? document.body;
    expect(toolbar.firstElementChild?.tagName).toBe('SPAN');
    expect(toolbar.getBoundingClientRect().height).toBe(96);
    expect(getComputedStyle(frame).maskImage).toContain('linear-gradient');
    // The menu hangs from it over the page's own ground, with room under it for its shadow only.
    expect(frame.getBoundingClientRect().height).toBe(TOOLBAR_ALONE);
    const menu = drawing.querySelector('[data-menu]')?.getBoundingClientRect() ?? new DOMRect();
    expect(drawing.getBoundingClientRect().bottom - menu.bottom).toBeLessThanOrEqual(33);
  });

  it('draws the toolbar alone once pinned, the menu’s room shut', () => {
    const drawing = show('chrome', true).firstElementChild ?? document.body;
    expect(drawing.getBoundingClientRect().height).toBe(TOOLBAR_ALONE);
  });

  it('closes the menu’s room as the menu fades, on the visit it’s pinned', async () => {
    await withMotion();
    const drawing = show('chrome').firstElementChild ?? document.body;
    expect(drawing.getBoundingClientRect().height).toBeGreaterThan(TOOLBAR_ALONE + 100);
    pin();
    const closing = drawing
      .getAnimations({ subtree: true })
      .filter((each) => each instanceof CSSTransition);
    // The room closes as a move, a few rows' height (DESIGN 5.4, "Pin it").
    expect(
      closing.map((each) => [each.transitionProperty, each.effect?.getTiming().duration]),
    ).toEqual(
      expect.arrayContaining([
        ['grid-template-rows', 320],
        ['opacity', 120],
      ]),
    );
    await Promise.all(closing.map((each) => each.finished));
    expect(drawing.getBoundingClientRect().height).toBe(TOOLBAR_ALONE);
  });

  it('sends fillfree’s icon from its row in the menu into the toolbar, lifting it out first', async () => {
    await withMotion();
    const host = show('chrome');
    const start = host.querySelector('[data-menu] [data-app]')?.getBoundingClientRect();
    pin();
    const slot = host.querySelector(`.${styles['slot'] ?? 'slot'} [data-app]`);
    const traveller = host.querySelector(`.${styles['traveller'] ?? 'traveller'} [data-app]`);
    if (start === undefined || slot === null || traveller === null) throw new Error('drawn');
    const end = slot.getBoundingClientRect();
    // Every animation in the drawing held at `ms` after the pin landed.
    const hold = (ms: number) => {
      for (const animation of host.getAnimations({ subtree: true })) {
        animation.pause();
        animation.currentTime = ms;
      }
      return traveller.getBoundingClientRect();
    };
    const near = (a: number, b: number) => {
      expect(Math.abs(a - b)).toBeLessThan(1);
    };
    // It leaves the row at once, starting where the row's icon was, at its size.
    expect(getComputedStyle(host.querySelector('[data-menu] [data-app]') ?? host).visibility).toBe(
      'hidden',
    );
    const first = hold(0);
    near(first.left, start.left);
    near(first.top, start.top);
    near(first.width, start.width);
    // On its way the toolbar's own isn't shown yet, and it has risen more of the way than it's
    // gone across: it lifts out of the row, then goes in.
    const halfway = hold(300);
    expect(getComputedStyle(slot).visibility).toBe('hidden');
    // The menu's room stays open while it travels, so what's under it doesn't rise into its way.
    const drawing = host.firstElementChild ?? host;
    expect(drawing.getBoundingClientRect().height).toBeGreaterThan(TOOLBAR_ALONE + 100);
    const risen = (start.top - halfway.top) / (start.top - end.top);
    const across = (halfway.left - start.left) / (end.left - start.left);
    expect(risen).toBeGreaterThan(across);
    expect(across).toBeGreaterThan(0.2);
    // The same icon all the way, so the same size.
    near(halfway.width, start.width);
    near(end.width, start.width);
    // Landed in the toolbar's place, at its size, where the toolbar's own takes over.
    const landed = hold(600);
    near(landed.left, end.left);
    near(landed.top, end.top);
    near(landed.width, end.width);
    expect(getComputedStyle(traveller).visibility).toBe('hidden');
    expect(getComputedStyle(slot).visibility).toBe('visible');
    // As it lands a ring goes out from it, and then its check pops.
    expect(host.querySelector(`.${styles['ring'] ?? 'ring'}`)?.getAttribute('data-at')).toBe('6');
    expect(host.querySelector(`.${styles['badge'] ?? 'badge'}`)?.getAttribute('data-at')).toBe('7');
  });

  it('puts fillfree’s button in its place at once with reduced motion, nothing travelling', () => {
    const host = show('chrome');
    pin();
    const traveller = host.querySelector(`.${styles['traveller'] ?? 'traveller'}`);
    expect(traveller === null || getComputedStyle(traveller).display === 'none').toBe(true);
    const slot = host.querySelector(`.${styles['slot'] ?? 'slot'} [data-app]`);
    expect(getComputedStyle(slot ?? document.body).visibility).toBe('visible');
  });

  it('shuts the menu’s room at once with reduced motion', () => {
    const drawing = show('chrome').firstElementChild ?? document.body;
    pin();
    expect(drawing.getBoundingClientRect().height).toBe(TOOLBAR_ALONE);
  });

  it('draws fillfree’s own mark wherever its icon shows: the menu and the toolbar', () => {
    // The person looks for this icon in their real menu, so the drawing never shows a plain
    // square for it.
    const before = show('chrome');
    const icons = [...before.querySelectorAll('[data-app]')];
    expect(icons).toHaveLength(1);
    for (const icon of icons) {
      expect(icon.querySelector('svg rect')).not.toBeNull();
      const { width, height } = icon.getBoundingClientRect();
      expect([width, height]).toEqual([24, 24]);
    }
    root?.unmount();
    document.body.replaceChildren();
    // Pinned: the toolbar's, the menu row's icon, as a browser shows an extension the same one.
    const button = show('chrome', true).querySelector('[data-app]');
    expect(button?.querySelector('svg rect')).not.toBeNull();
    const { width, height } = button?.getBoundingClientRect() ?? new DOMRect();
    expect([width, height]).toEqual([24, 24]);
  });

  it('draws the puzzle piece in the middle of its button, a little bigger than fillfree’s icon', () => {
    const host = show('chrome', true);
    const icon = host.querySelector('[data-app]')?.getBoundingClientRect();
    const button = host.querySelector(`.${styles['puzzle'] ?? 'puzzle'}`);
    const piece = button?.querySelector('path');
    const svg = piece?.ownerSVGElement;
    if (icon === undefined || button == null || piece == null || svg == null) {
      throw new Error('not drawn');
    }
    // The piece's shape in the drawing's own units, as each browser measures it alike, placed.
    const box = svg.getBoundingClientRect();
    const view = svg.viewBox.baseVal;
    const unit = box.width / view.width;
    const shape = piece.getBBox();
    const room = button.getBoundingClientRect();
    const middle = (from: number, start: number, size: number) => from + (start + size / 2) * unit;
    expect(
      Math.abs(middle(box.left, shape.x - view.x, shape.width) - (room.left + room.width / 2)),
    ).toBeLessThan(1);
    expect(
      Math.abs(middle(box.top, shape.y - view.y, shape.height) - (room.top + room.height / 2)),
    ).toBeLessThan(1);
    // As it's seen: its outline's width on top of the shape's.
    const seen = (shape.width + parseFloat(getComputedStyle(piece).strokeWidth)) * unit;
    expect(seen).toBeGreaterThan(icon.width);
    expect(seen).toBeLessThan(icon.width * 1.3);
  });

  it('sets the pinned check on the corner of fillfree’s icon', () => {
    const host = show('chrome', true);
    const icon = host.querySelector('[data-app]')?.getBoundingClientRect();
    const check = host.querySelector(`.${styles['badge'] ?? 'badge'}`)?.getBoundingClientRect();
    if (icon === undefined || check === undefined) throw new Error('not drawn');
    expect(Math.abs(check.left + check.width / 2 - icon.right)).toBeLessThan(1);
    expect(Math.abs(check.top + check.height / 2 - icon.top)).toBeLessThan(1);
    expect(check.width).toBeLessThan(icon.width);
  });
});
