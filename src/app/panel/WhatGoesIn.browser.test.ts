import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import type { Proposed } from './proposed';
import { WhatGoesIn } from './WhatGoesIn';

/* "What goes in" on its own, with a made-up form's questions. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

/** The list, as wide as the panel's body at its narrowest. */
function show(rows: readonly Proposed[]) {
  const host = document.createElement('div');
  host.style.width = '288px';
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  flushSync(() => {
    shown.render(createElement(WhatGoesIn, { rows }));
  });
  return host;
}

const SPONSOR =
  'Will you now or in the future require sponsorship for an employment visa to work in the country where this role is based?';

describe('what goes in', () => {
  it('says a date in words, as the browser’s language writes one, on one line', async () => {
    show([{ id: 'e1', asked: 'Start date', value: '2027-03-01', from: 'profile', sure: true }]);
    const row = page.getByRole('region', { name: 'What goes in' }).getByRole('listitem').first();
    await expect.element(row).toBeVisible();
    // The test browser's language is American English.
    expect(row.element().textContent).toContain('March\u00a01,\u00a02027');
  });

  it('shows each question whole in the form’s words, wrapping, however long', async () => {
    const host = show([
      { id: 'e1', asked: 'First name', value: 'Linnea', from: 'profile', sure: true },
      { id: 'e2', asked: SPONSOR, value: 'No', from: 'saved', sure: true },
    ]);
    const rows = page.getByRole('region', { name: 'What goes in' }).getByRole('listitem');
    await expect.element(rows.nth(1)).toBeVisible();

    // The whole question, where the end of it says what the answer means.
    const question = rows.nth(1).getByText(SPONSOR, { exact: true });
    await expect.element(question).toBeVisible();
    expect(rows.nth(1).element().textContent).not.toContain('…');

    // It wraps within the list rather than running past it: three lines or more at this width,
    // where "First name" takes one.
    const one = rows.nth(0).getByText('First name', { exact: true }).element();
    const whole = question.element().getBoundingClientRect();
    expect(whole.height).toBeGreaterThan(one.getBoundingClientRect().height * 2.5);
    expect(whole.right).toBeLessThanOrEqual(host.getBoundingClientRect().right);
  });

  it('breaks a question with no spaces in it, as an address, inside the list', async () => {
    const asked = 'Portfolio (https://example.com/work/harbourpilot/ferrytimetablesredrawn)';
    const host = show([{ id: 'e1', asked, value: 'Linnea', from: 'profile', sure: true }]);
    const question = page.getByText(asked, { exact: true });
    await expect.element(question).toBeVisible();
    // Where its words are drawn, not its box, which the list stretches to its own width.
    const words = document.createRange();
    words.selectNodeContents(question.element());
    expect(words.getBoundingClientRect().right).toBeLessThanOrEqual(
      host.getBoundingClientRect().right,
    );
  });
});
