import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { withMotion } from '../../ui/browser-test-motion';
import moment from '../../ui/components/moment.module.css';
import { StoryCheck } from './StoryCheck';

/* A story while their AI reads it (DESIGN 7, "A story's waits show the story"), as a person sees it. */

const TOLD =
  'The rota left two of us short in launch week, so I swapped the night shifts round with the other ' +
  'boat.\n\nWe kept every crossing, and nobody worked a double.';

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

/** The check of a story told here, being heard until `hears` is given what was. */
function show(words = TOLD, heard?: readonly string[]) {
  const { promise, resolve: hears } = Promise.withResolvers<readonly string[]>();
  const host = document.createElement('div');
  host.style.width = '320px';
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  flushSync(() => {
    shown.render(
      createElement(StoryCheck, {
        words,
        story: { words },
        hear: () => promise,
        ...(heard === undefined ? {} : { heard }),
        onDone: () => undefined,
      }),
    );
  });
  return { host, hears };
}

/** The story's marks, one a line. */
const marks = () =>
  [...document.querySelectorAll('p:not([role])')]
    .flatMap((each) => [...each.children])
    .filter((each) => each instanceof HTMLSpanElement);
/** The highlighter's yellow, as the browser says it. */
function highlighter(): string {
  const one = document.createElement('i');
  one.style.color = 'var(--highlighter)';
  document.body.append(one);
  const { color } = getComputedStyle(one);
  one.remove();
  return color;
}
const chips = () => page.getByRole('list', { name: 'What I heard' });

it('shows the whole story as they told it, every line of it on the highlighter', async () => {
  show();
  await expect.element(page.getByText('Reading your story back')).toBeVisible();
  expect(marks()[0]?.parentElement?.textContent).toBe(TOLD);

  const lines = marks();
  expect(lines.length).toBeGreaterThan(3);
  const tops = lines.map((line) => {
    // One line each, whole: with reduced motion the highlighter's there from the first.
    expect(line.getClientRects()).toHaveLength(1);
    expect(getComputedStyle(line).backgroundColor).toBe(highlighter());
    return line.getBoundingClientRect().top;
  });
  expect(tops).toEqual([...new Set(tops)].sort((a, b) => a - b));
});

it('goes over it a line after another at a draft’s pace, once', async () => {
  await withMotion();
  const { host } = show();
  const goes = () => marks().map((line) => line.getAnimations()[0]?.effect?.getComputedTiming());
  const first = goes();
  expect(first).toHaveLength(marks().length);
  let ends: number | undefined;
  for (const going of first) {
    const from = going?.delay ?? NaN;
    // Each begins as the one before it ends.
    if (ends !== undefined) expect(Math.abs(from - ends)).toBeLessThan(40);
    ends = from + Number(going?.duration);
  }
  // As long as a draft of it takes to be written, and no longer than the longest.
  const root = getComputedStyle(document.documentElement);
  const most = parseFloat(root.getPropertyValue('--moment-write')) * 1000;
  expect(ends).toBeLessThan(most + 1000);

  // Its lines break elsewhere: the marks move with them, and aren't drawn again.
  const were = marks().map((line) => line.textContent);
  host.style.width = '260px';
  await expect.poll(() => marks().map((line) => line.textContent)).not.toEqual(were);
  expect(goes().filter((going) => going !== undefined)).toEqual([]);
  expect(marks()[0]?.parentElement?.textContent).toBe(TOLD);
});

it('has what was heard come in from the right in its place', async () => {
  await withMotion();
  const { hears } = show();
  await expect.element(page.getByText('Reading your story back')).toBeVisible();
  hears(['the night shifts', 'every crossing']);
  await expect.element(chips()).toBeInTheDocument();
  expect(
    chips()
      .element()
      .closest(`.${String(moment['onward'])}`),
  ).not.toBeNull();
  expect(marks()).toEqual([]);
  expect(page.getByText('Reading your story back').query()).toBeNull();
});

it('has nothing come in where it was heard before, as the step itself does', async () => {
  show(TOLD, ['the night shifts']);
  await expect.element(chips()).toBeVisible();
  expect(
    chips()
      .element()
      .closest(`.${String(moment['onward'])}`),
  ).toBeNull();
});
