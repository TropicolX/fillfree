import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { FilterPill } from './FilterPill';

/*
 * A filter's pill on its own, as a page first opened shows it. The browser's own :focus-visible,
 * once a script moves focus, follows what was pressed in the page before; the ring after a
 * pointer's pick shows on a page first opened, so this is the only test here.
 */

/** Whether the element draws a ring, and in what colour. */
const ringOf = (element: Element) => {
  const { outlineStyle, outlineColor } = getComputedStyle(element);
  return outlineStyle === 'none' || outlineColor === 'rgba(0, 0, 0, 0)' ? 'none' : outlineColor;
};

it('rings its pill when focus comes back to it from the keyboard, not after a pointer’s pick', async () => {
  const host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  let level: 'senior' | undefined;
  const draw = () => {
    flushSync(() => {
      shown.render(
        createElement(FilterPill<'senior'>, {
          name: 'Level',
          any: 'Any level',
          options: [{ id: 'senior', label: 'Senior' }],
          value: level,
          onChange: (chosen) => {
            level = chosen;
            draw();
          },
        }),
      );
    });
  };
  draw();
  const pill = page.getByRole('button', { name: /Level|Senior/ });
  const focus = getComputedStyle(document.documentElement).getPropertyValue('--focus').trim();
  const [r, g, b] = [1, 3, 5].map((at) => Number.parseInt(focus.slice(at, at + 2), 16));

  // The list's choices take focus as the pointer passes over them, and give it back on the pick.
  await userEvent.click(pill);
  await userEvent.click(page.getByRole('option', { name: 'Senior' }));
  await expect.element(pill).toHaveTextContent('Senior');
  await expect.element(pill).toHaveFocus();
  expect(ringOf(pill.element())).toBe('none');

  await userEvent.keyboard('{Enter}');
  await expect.element(page.getByRole('listbox')).toBeVisible();
  await userEvent.keyboard('{Escape}');
  await expect.element(pill).toHaveFocus();
  expect(ringOf(pill.element())).toBe(`rgb(${String(r)}, ${String(g)}, ${String(b)})`);
  shown.unmount();
  host.remove();
});
