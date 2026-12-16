import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { showToast, Toasts } from './Toast';
import { splitAtHyphens } from './whole.fixture';

/* fillfree's toasts, said where they show (DESIGN.md section 6). */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

function region() {
  const host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  flushSync(() => {
    shown.render(createElement(Toasts));
  });
  return shown;
}

it('goes with the page that showed it, so an old “Undo” never comes back with the page', async () => {
  // As on the profile step: a line removed, the step left, and the person back on it at once.
  const first = region();
  showToast({ text: 'Removed your phone number.', undo: () => undefined });
  await expect.element(page.getByText('Removed your phone number.')).toBeVisible();
  first.unmount();

  region();
  await new Promise((done) => setTimeout(done, 100));
  expect(document.body.textContent).not.toContain('Removed your phone number.');
  expect(page.getByRole('button', { name: 'Undo' }).elements()).toEqual([]);
});

it('keeps a hyphen-joined word on one line, at every width', async () => {
  region();
  showToast({ text: 'Signed out of Harbour AI. The browser’s built-in AI is in use now.' });
  await expect.element(page.getByText('Signed out', { exact: false })).toBeVisible();

  const split: string[] = [];
  for (let width = 280; width <= 480; width += 1) {
    await page.viewport(width, 896);
    split.push(...splitAtHyphens().map((word) => `${word} at ${String(width)}px`));
  }
  expect(split).toEqual([]);
});
