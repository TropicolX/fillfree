import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '../tokens.css';
import '../base.css';
import { withMotion } from '../browser-test-motion';
import { Tally } from './Tally';

/* A count that moves as it changes while it's shown (DESIGN 7, "Progress moves where it's seen"). */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

/** A heading counting with a tally, as a board column's does: "Applied 2". */
function heading() {
  const host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  const show = (count: number) => {
    flushSync(() => {
      shown.render(createElement('h3', null, 'Applied ', createElement(Tally, { count })));
    });
  };
  const tally = () => host.querySelector('h3 > span');
  return { show, tally };
}

/** Each animation running on the tally and its old figure, as name, duration and easing. */
const running = (tally: Element | null) =>
  (tally?.getAnimations({ subtree: true }) ?? [])
    .filter((animation) => animation instanceof CSSAnimation)
    .map((animation) => {
      const effect = animation.effect as KeyframeEffect;
      return [
        animation.animationName.replace(/^_|_.*$/gu, ''),
        effect.pseudoElement ?? '',
        effect.getComputedTiming().duration,
        // A CSS animation's timing function is its keyframes'.
        effect.getKeyframes()[0]?.easing,
      ];
    });

it('draws its count as it’s first shown, standing still', async () => {
  await withMotion();
  const { show, tally } = heading();
  show(4);

  await expect.element(page.getByRole('heading', { name: 'Applied 4' })).toBeVisible();
  expect(tally()?.hasAttribute('data-way')).toBe(false);
  expect(running(tally())).toEqual([]);
});

it('slides one more in from below and the old figure out above, at a card’s travel', async () => {
  await withMotion();
  const { show, tally } = heading();
  show(2);
  show(3);

  expect(tally()?.getAttribute('data-way')).toBe('up');
  expect(tally()?.getAttribute('data-was')).toBe('2');
  expect(running(tally())).toEqual(
    expect.arrayContaining([
      ['out-up', '::before', 320, 'cubic-bezier(0.65, 0, 0.35, 1)'],
      ['in-up', '', 320, 'cubic-bezier(0.65, 0, 0.35, 1)'],
    ]),
  );
  // Heard as it ends, never the old one.
  await expect.element(page.getByRole('heading', { name: 'Applied 3' })).toBeVisible();
  expect(tally()?.textContent).toBe('3');

  for (const animation of tally()?.getAnimations({ subtree: true }) ?? []) animation.finish();
  await expect.poll(() => tally()?.hasAttribute('data-way')).toBe(false);
  expect(tally()?.textContent).toBe('3');
});

it('slides one fewer the other way', async () => {
  await withMotion();
  const { show, tally } = heading();
  show(3);
  show(2);

  expect(tally()?.getAttribute('data-way')).toBe('down');
  expect(tally()?.getAttribute('data-was')).toBe('3');
  expect(running(tally()).map(([name]) => name)).toEqual(
    expect.arrayContaining(['out-down', 'in-down']),
  );
});

it('counts through more than one at once, from the old number to the new', async () => {
  await withMotion();
  const { show, tally } = heading();
  show(2);
  // Each figure drawn on the way, and each the tally's text said.
  const drawn = new Set<string>();
  const said = new Set<string>();
  const watch = new MutationObserver(() => {
    drawn.add(tally()?.getAttribute('data-passing') ?? '');
    said.add(tally()?.textContent ?? '');
  });
  const host = tally()?.parentElement;
  if (host) watch.observe(host, { subtree: true, attributes: true, childList: true });
  show(12);

  await expect.poll(() => tally()?.hasAttribute('data-passing'), { timeout: 2000 }).toBe(false);
  watch.disconnect();
  const passed = [...drawn].filter(Boolean).map(Number);
  expect(passed.some((count) => count > 2 && count < 12)).toBe(true);
  expect(Math.min(...passed)).toBeGreaterThanOrEqual(2);
  // Heard as it ends from the start: never a number on the way.
  expect([...said]).toEqual(['12']);
  expect(tally()?.textContent).toBe('12');
  expect(tally()?.hasAttribute('data-way')).toBe(false);
});

it('goes on from the figure it had reached where a count-through is cut short', async () => {
  await withMotion();
  const { show, tally } = heading();
  show(12);
  // Counting down to 2, cut short on its way by 20: it turns where it is and counts up from there.
  let cut: number | undefined;
  const after: number[] = [];
  const watch = new MutationObserver(() => {
    const passing = tally()?.getAttribute('data-passing');
    if (passing === null || passing === undefined) return;
    if (cut !== undefined) after.push(Number(passing));
    else if (Number(passing) <= 9) {
      cut = Number(passing);
      show(20);
      after.push(Number(tally()?.getAttribute('data-passing')));
    }
  });
  const host = tally()?.parentElement;
  if (host) watch.observe(host, { subtree: true, attributes: true, childList: true });
  show(2);

  await expect.poll(() => tally()?.hasAttribute('data-passing'), { timeout: 3000 }).toBe(false);
  watch.disconnect();
  expect(cut).toBeGreaterThan(2);
  expect(after[0]).toBe(cut);
  expect(after).toEqual([...after].sort((a, b) => a - b));
  expect(Math.max(...after)).toBeLessThanOrEqual(20);
  expect(tally()?.textContent).toBe('20');
});

it('is the new count at once with reduced motion', () => {
  const { show, tally } = heading();
  show(2);
  show(3);

  expect(tally()?.textContent).toBe('3');
  expect(tally()?.hasAttribute('data-way')).toBe(false);
  expect(running(tally())).toEqual([]);
});
