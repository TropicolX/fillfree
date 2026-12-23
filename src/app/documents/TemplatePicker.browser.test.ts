import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { A4 } from '../../documents/pages';
import { TEMPLATE_IDS } from '../../documents/template-ids';
import '../../ui/base.css';
import '../../ui/tokens.css';
import { TemplatePicker } from './TemplatePicker';

/* The template picker alone, in a column as wide as a test gives it. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

/** The picker in a column `width` wide. */
function show(width: number) {
  const host = document.createElement('div');
  host.style.width = `${String(width)}px`;
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  flushSync(() => {
    shown.render(
      createElement(TemplatePicker, {
        chosen: 'plain',
        firsts: {},
        paper: A4,
        onChoose: () => undefined,
      }),
    );
  });
}

const shown = () =>
  page
    .getByRole('radiogroup', { name: 'Template' })
    .getByRole('radio')
    .elements()
    .map((radio) => radio.getAttribute('value'));

describe('the template picker', () => {
  it('shows every card, with no “Show all”, where two rows hold them', async () => {
    show(2_000);
    await expect.element(page.getByRole('radio', { name: 'Plain' })).toBeChecked();
    expect(shown()).toEqual(TEMPLATE_IDS);
    expect(page.getByRole('button', { name: /^Show/ }).query()).toBeNull();
  });

  it('shows four cards in a column a card wide, the rest at “Show all”', async () => {
    show(260);
    await expect.element(page.getByRole('button', { name: 'Show all 10 templates' })).toBeVisible();
    // A card a row in a 260px column, so four rows of them.
    expect(shown()).toEqual(TEMPLATE_IDS.slice(0, 4));
  });

  it('shows two rows where a row holds more than one card', async () => {
    show(700);
    await expect.element(page.getByRole('button', { name: 'Show all 10 templates' })).toBeVisible();
    // Three cards a row in a 700px column.
    expect(shown()).toEqual(TEMPLATE_IDS.slice(0, 6));
  });

  it('draws the top of each first page, half as tall as it’s wide, on a card 280px wide at most', async () => {
    show(400);
    await expect.element(page.getByRole('radio', { name: 'Plain' })).toBeChecked();
    const card = page.getByRole('radio', { name: 'Plain' }).element().closest('label');
    const drawn = card?.querySelector('svg');
    if (!card || !drawn) throw new Error('No card drawn.');
    const inset = 28;
    expect(drawn.getAttribute('viewBox')).toBe(
      `${String(inset)} 0 ${String(A4.width - 2 * inset)} ${String((A4.width - 2 * inset) / 2)}`,
    );
    // One card a row in a 400px column, held to 280px.
    expect(card.getBoundingClientRect().width).toBe(280);
    const { width, height } = drawn.getBoundingClientRect();
    expect(height).toBeCloseTo(width / 2, 0);
  });
});
