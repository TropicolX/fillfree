import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { StepPage } from './StepPage';

/*
 * A step's page with something beside it, as the practice run's side panel is: what's beside
 * starts level with the title, and never runs past the window, however many lines the title takes.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

it('starts what sits beside a step level with its title, and keeps it in the window', async () => {
  await page.viewport(1000, 700);
  const host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  flushSync(() => {
    shown.render(
      createElement(StepPage, {
        // The bar across the top, at its height.
        bar: createElement('div', { style: { height: 'var(--step-bar-height)' } }),
        title: 'a title long enough to take more than one of its lines here',
        // Taller than any window: it has to stop at the window's foot.
        aside: createElement('div', { 'data-tall': '', style: { height: '2000px' } }),
        children: createElement('p', null, 'What the step asks.'),
      }),
    );
  });
  await document.fonts.ready;
  const title = document.querySelector('h1');
  const aside = document.querySelector('[data-tall]')?.parentElement;
  if (title === null || aside === undefined || aside === null) throw new Error('Not drawn.');
  // The title wraps; the side starts level with the title's highlighter, which rises a little
  // above the title's line, and its foot is in the window.
  expect(title.getBoundingClientRect().height).toBeGreaterThan(64);
  const rise = title.getBoundingClientRect().top - aside.getBoundingClientRect().top;
  expect(rise).toBeGreaterThanOrEqual(0);
  expect(rise).toBeLessThanOrEqual(8);
  expect(aside.getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight);
});
