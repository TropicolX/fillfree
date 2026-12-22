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

  it('shows two rows in a narrow column, the rest at “Show all”', async () => {
    show(260);
    await expect.element(page.getByRole('button', { name: 'Show all 10 templates' })).toBeVisible();
    // Two cards a row in a 260px column.
    expect(shown()).toEqual(TEMPLATE_IDS.slice(0, 4));
  });
});
