import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { withMotion } from '../../ui/browser-test-motion';
import { StepPage } from './StepPage';

/*
 * A step's page: in the window's middle where it's shorter than the window, holding still as
 * something opens on it and going back to the middle as something folds away; and with something
 * beside it, as the practice run's side panel is, what's beside starts level with the title, and
 * never runs past the window, however many lines the title takes.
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

it('sets a side panel as tall as what it holds, up to the window’s foot', async () => {
  await page.viewport(1000, 700);
  const host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  flushSync(() => {
    shown.render(
      createElement(StepPage, {
        bar: createElement('div', { style: { height: 'var(--step-bar-height)' } }),
        title: 'a title',
        aside: createElement('div', { 'data-held': '', style: { height: '200px' } }),
        asideAs: 'panel',
        children: createElement('div', { style: { height: '1500px' } }),
      }),
    );
  });
  await document.fonts.ready;
  const held = document.querySelector<HTMLElement>('[data-held]');
  const panel = held?.parentElement;
  if (held === null || panel === null || panel === undefined) throw new Error('Not drawn.');
  // It ends under what it holds, not at the window's foot.
  expect(panel.getBoundingClientRect().height).toBe(200);
  // As what's in it grows, so does it.
  held.style.height = '400px';
  expect(panel.getBoundingClientRect().height).toBe(400);
  // Taller than the room, it stops 24 pixels above the window's foot.
  held.style.height = '2000px';
  expect(Math.round(window.innerHeight - panel.getBoundingClientRect().bottom)).toBe(24);
});

/** A step page at 1440 by 900 with its bar and footer, its body `start` pixels tall. */
async function showStep(start: number) {
  await page.viewport(1440, 900);
  const host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  flushSync(() => {
    shown.render(
      createElement(StepPage, {
        bar: createElement('div', { 'data-bar': '', style: { height: 'var(--step-bar-height)' } }),
        title: 'a title',
        footer: 'A line at the foot.',
        children: createElement('div', {
          'data-body': '',
          style: { height: `${String(start)}px` },
        }),
      }),
    );
  });
  await document.fonts.ready;
  await drawn();
}

/** Two frames, for what's watched to have been told of a change and to have answered it. */
const drawn = () =>
  new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  });

/** The person presses on the step, as they would a button on it. */
function press() {
  const main = document.querySelector('main');
  main?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
}

/** The step's body made `pixels` tall, as something opens or folds away on it. */
function tallAs(pixels: number) {
  const body = document.querySelector<HTMLElement>('[data-body]');
  if (body === null) throw new Error('Not drawn.');
  body.style.height = `${String(pixels)}px`;
  return drawn();
}

/** The room over the step's column, under the bar, and under it, over the footer. */
function room() {
  const bar = document.querySelector('[data-bar]')?.getBoundingClientRect();
  const column = document.querySelector('main');
  const footer = document.querySelector('footer')?.getBoundingClientRect();
  if (bar === undefined || column === null || footer === undefined) throw new Error('Not drawn.');
  const { top, bottom } = column.getBoundingClientRect();
  return { above: top - bar.bottom, below: footer.top - bottom, top, column };
}

it('sits a short step in the middle of the window, between the bar and the footer', async () => {
  await showStep(200);
  const { above, below } = room();
  expect(above).toBeGreaterThan(100);
  expect(Math.abs(above - below)).toBeLessThanOrEqual(1);
});

it('starts a step taller than the window under the bar', async () => {
  await showStep(2000);
  expect(room().above).toBe(0);
});

it('keeps a step in the middle as its content comes in, before the person acts', async () => {
  await showStep(200);
  await tallAs(400);
  const { above, below } = room();
  expect(Math.abs(above - below)).toBeLessThanOrEqual(1);
});

it('grows a step down from where it is, and back to the middle as that folds', async () => {
  await showStep(200);
  const { top } = room();
  press();
  await tallAs(400);
  expect(room().top).toBe(top);
  // Folded away: the middle again, at once with reduced motion.
  await tallAs(100);
  const { above, below, column } = room();
  expect(Math.abs(above - below)).toBeLessThanOrEqual(1);
  expect(column.getAnimations()).toEqual([]);
});

it('glides a step back to the middle as something folds away', async () => {
  await withMotion();
  await showStep(400);
  const { top } = room();
  press();
  await tallAs(200);
  const [glide] = room().column.getAnimations();
  if (glide === undefined) throw new Error('No glide.');
  // It glides from where it was down to the middle.
  expect(room().top).toBeLessThan(top + 50);
  await glide.finished;
  const { above, below } = room();
  expect(Math.abs(above - below)).toBeLessThanOrEqual(1);
  expect(room().top).toBeGreaterThan(top + 90);
});

it.each([
  ['gliding', true],
  ['with reduced motion', false],
])('takes what opens on its way back to the middle there with it, %s', async (_, moving) => {
  if (moving) await withMotion();
  await showStep(400);
  press();
  await tallAs(200);
  // What comes in a frame after the fold, as an AI's line does after its ways fold away.
  await tallAs(250);
  await Promise.all(
    room()
      .column.getAnimations()
      .map(async (glide) => glide.finished),
  );
  const { above, below } = room();
  expect(Math.abs(above - below)).toBeLessThanOrEqual(1);
});

it('holds what opens once a step is back in the middle', async () => {
  await showStep(400);
  press();
  await tallAs(200);
  // Longer than the way back takes.
  await new Promise((resolve) => {
    setTimeout(resolve, 400);
  });
  const { top } = room();
  await tallAs(250);
  expect(room().top).toBe(top);
});

it('puts a held step back in the middle at once as the window changes size', async () => {
  await showStep(200);
  press();
  await tallAs(400);
  // Held: the room it took came off the room under it.
  const { above, below } = room();
  expect(above).toBeGreaterThan(below + 100);
  await page.viewport(1440, 1000);
  await drawn();
  const after = room();
  expect(Math.abs(after.above - after.below)).toBeLessThanOrEqual(1);
});
