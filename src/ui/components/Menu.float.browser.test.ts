import { createElement, type ReactElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../tokens.css';
import '../base.css';
import { contrast } from '../browser-test-contrast';
import { MoreMenu } from './Menu';
import { Select } from './Select';

/*
 * A menu floats small (DESIGN.md section 6, "Menus"): its own hairline edge and a small shadow,
 * on white in light and lifted off the panel in dark, so it reads over a card of any colour. The
 * panel's own shadow, 70px across, smeared grey over the story card's yellow, and in dark a menu
 * was the panel's colour.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
  delete document.documentElement.dataset['theme'];
});

function show(theme: 'light' | 'dark', element: ReactElement) {
  if (theme === 'dark') document.documentElement.dataset['theme'] = 'dark';
  const host = document.createElement('div');
  host.style.background = 'var(--panel)';
  host.style.padding = '24px';
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  flushSync(() => {
    shown.render(element);
  });
}

/** A token's value as the page computes it, through the property it's for. */
function computed(property: 'color' | 'boxShadow', value: string): string {
  const probe = document.createElement('span');
  probe.style[property] = value;
  document.body.append(probe);
  const drawn = getComputedStyle(probe)[property];
  probe.remove();
  return drawn;
}

/** The blur of a computed shadow, "rgba(…) 0px 8px 20px 0px": its third length. */
const blurOf = (shadow: string): number =>
  Number.parseFloat(
    shadow
      .replace(/rgba?\([^)]*\)/g, '')
      .trim()
      .split(/\s+/)[2] ?? 'NaN',
  );

function expectFloatingSmall(theme: 'light' | 'dark', floating: Element) {
  const drawn = getComputedStyle(floating);
  // Its own shadow, small, not the panel's.
  expect(drawn.boxShadow).not.toBe(computed('boxShadow', 'var(--panel-shadow)'));
  expect(blurOf(drawn.boxShadow)).toBeLessThanOrEqual(24);
  // An edge that shows, in either theme: the light panel's is none.
  expect(drawn.borderTopStyle).toBe('solid');
  expect(Number.parseFloat(drawn.borderTopWidth)).toBeGreaterThanOrEqual(1);
  expect(drawn.borderTopColor).not.toBe(drawn.backgroundColor);
  // Lifted off the panel in dark, where a shadow barely shows.
  const panel = computed('color', 'var(--panel)');
  if (theme === 'dark') expect(drawn.backgroundColor).not.toBe(panel);
  else expect(drawn.backgroundColor).toBe(panel);
}

/*
 * The item under the pointer is a soft step off the menu: down from its white in light, up from it
 * in dark. The canvas, darker than the lifted menu, sank it to a well heavier than the words.
 */
async function expectHoverStepsUp(theme: 'light' | 'dark', floating: Element, item: Element) {
  await expect.poll(() => item.hasAttribute('data-hovered')).toBe(true);
  const fill = getComputedStyle(item).backgroundColor;
  const ground = getComputedStyle(floating).backgroundColor;
  expect(contrast(fill, ground)).toBeGreaterThan(1.05);
  expect(contrast(fill, ground)).toBeLessThan(1.3);
  const black = 'rgb(0, 0, 0)';
  expect(contrast(fill, black) > contrast(ground, black)).toBe(theme === 'dark');
}

describe('a menu floating over the panel', () => {
  for (const theme of ['light', 'dark'] as const) {
    it(`has its own edge and small shadow, in ${theme}`, async () => {
      show(
        theme,
        createElement(MoreMenu, {
          label: 'More for this question',
          items: [
            { id: 'type', label: 'I’ll type it myself' },
            { id: 'not', label: 'Don’t ask me this kind again' },
          ],
          onAction: () => undefined,
        }),
      );
      await userEvent.click(page.getByRole('button', { name: 'More for this question' }));
      const menu = page.getByRole('menu');
      await expect.element(menu).toBeVisible();
      const floating = menu.element().parentElement;
      if (floating === null) throw new Error('No popover.');
      expectFloatingSmall(theme, floating);
    });

    it(`draws a select's list as a menu, in ${theme}`, async () => {
      show(
        theme,
        createElement(Select, {
          label: 'Notice period',
          options: [
            { id: 'now', label: 'Right away' },
            { id: 'month', label: 'A month' },
          ],
        }),
      );
      await userEvent.click(page.getByRole('button', { name: /Notice period/ }));
      const list = page.getByRole('listbox');
      await expect.element(list).toBeVisible();
      const floating = list.element().closest('[data-trigger]');
      if (floating === null) throw new Error('No popover.');
      expectFloatingSmall(theme, floating);
    });

    it(`marks the item under the pointer a step off the menu, not sunk, in ${theme}`, async () => {
      show(
        theme,
        createElement(MoreMenu, {
          label: 'More for this question',
          items: [
            { id: 'type', label: 'I’ll type it myself' },
            { id: 'not', label: 'Don’t ask me this kind again' },
          ],
          onAction: () => undefined,
        }),
      );
      await userEvent.click(page.getByRole('button', { name: 'More for this question' }));
      const item = page.getByRole('menuitem', { name: 'Don’t ask me this kind again' });
      await userEvent.hover(item);
      const floating = page.getByRole('menu').element().parentElement;
      if (floating === null) throw new Error('No popover.');
      await expectHoverStepsUp(theme, floating, item.element());
    });

    it(`marks the option under the pointer a step off the list, not sunk, in ${theme}`, async () => {
      show(
        theme,
        createElement(Select, {
          label: 'Notice period',
          options: [
            { id: 'now', label: 'Right away' },
            { id: 'month', label: 'A month' },
          ],
        }),
      );
      await userEvent.click(page.getByRole('button', { name: /Notice period/ }));
      const option = page.getByRole('option', { name: 'A month' });
      await userEvent.hover(option);
      const floating = page.getByRole('listbox').element().closest('[data-trigger]');
      if (floating === null) throw new Error('No popover.');
      await expectHoverStepsUp(theme, floating, option.element());
    });
  }
});

/** Whether a ring is drawn round it: an outline with width and a colour that shows. */
function ringed(element: Element): boolean {
  const drawn = getComputedStyle(element);
  return (
    drawn.outlineStyle !== 'none' &&
    Number.parseFloat(drawn.outlineWidth) > 0 &&
    drawn.outlineColor !== 'rgba(0, 0, 0, 0)'
  );
}

/*
 * Only the keys ring an item (DESIGN.md section 6, "Menus"). React Aria moves focus to the item
 * under the pointer too, and the browser's own heuristic can count that as keyboard focus, so a
 * hovered item was ringed as if tabbed to.
 */
describe('a menu item’s ring', () => {
  const menu = () =>
    createElement(MoreMenu, {
      label: 'More for this question',
      items: [
        { id: 'type', label: 'I’ll type it myself' },
        { id: 'not', label: 'Don’t ask me this kind again' },
      ],
      onAction: () => undefined,
    });
  const select = () =>
    createElement(Select, {
      label: 'Notice period',
      options: [
        { id: 'now', label: 'Right away' },
        { id: 'month', label: 'A month' },
      ],
    });

  it('isn’t drawn round the menu item under the pointer', async () => {
    show('light', menu());
    await userEvent.click(page.getByRole('button', { name: 'More for this question' }));
    const item = page.getByRole('menuitem', { name: 'Don’t ask me this kind again' });
    await userEvent.hover(item);
    await expect.poll(() => document.activeElement).toBe(item.element());
    expect(ringed(item.element())).toBe(false);
  });

  it('is drawn round the menu item the keys are on', async () => {
    show('light', menu());
    page.getByRole('button', { name: 'More for this question' }).element().focus();
    await userEvent.keyboard('{ArrowDown}');
    const item = page.getByRole('menuitem', { name: 'I’ll type it myself' });
    await expect.poll(() => document.activeElement).toBe(item.element());
    expect(ringed(item.element())).toBe(true);
  });

  it('isn’t drawn round the option under the pointer', async () => {
    show('light', select());
    await userEvent.click(page.getByRole('button', { name: /Notice period/ }));
    const option = page.getByRole('option', { name: 'A month' });
    await userEvent.hover(option);
    await expect.poll(() => document.activeElement).toBe(option.element());
    expect(ringed(option.element())).toBe(false);
  });

  it('is drawn round the option the keys are on', async () => {
    show('light', select());
    page
      .getByRole('button', { name: /Notice period/ })
      .element()
      .focus();
    await userEvent.keyboard('{ArrowDown}');
    const option = page.getByRole('option', { name: 'Right away' });
    await expect.poll(() => document.activeElement).toBe(option.element());
    expect(ringed(option.element())).toBe(true);
  });
});
