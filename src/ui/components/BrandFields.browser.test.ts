import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it } from 'vitest';
import '../tokens.css';
import '../base.css';
import { withMotion } from '../browser-test-motion';
import { BrandFields } from './BrandFields';

/*
 * The welcome's drawing (DESIGN 8's moment 1): its fields rise, then the middle one fills like the
 * logo, its caret moving across with the fill, and the top one's check pops. Still, as a page's
 * head draws it, nothing moves.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

function show({ still = false } = {}) {
  const host = document.createElement('div');
  host.style.position = 'relative';
  host.style.height = '600px';
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  flushSync(() => {
    shown.render(createElement(BrandFields, { still }));
  });
  const svg = host.querySelector('svg');
  // Drawn from the top down: the top field and its check, then the middle field, its fill and its
  // caret, then the block under them.
  const [, field, fill, caret] = svg?.querySelectorAll('rect') ?? [];
  const check = svg?.querySelector('path');
  if (!svg || !field || !fill || !caret || !check)
    throw new Error('The drawing has a part missing.');
  return { svg, field, fill, caret, check };
}

/** Every animation in the drawing, held where it is `ms` after the drawing appeared. */
function at(svg: SVGSVGElement, ms: number) {
  for (const animation of svg.getAnimations({ subtree: true })) {
    animation.pause();
    animation.currentTime = ms;
  }
}

const box = (element: Element) => element.getBoundingClientRect();

it('fills the middle field once it has risen, its caret moving across with the fill, then pops the check', async () => {
  await withMotion();
  const { svg, field, fill, caret, check } = show();
  // The drawing's own units, as the page draws them.
  const unit = box(field).width / 420;

  // At 700 ms the middle field is all but up and its fill starts: nothing filled yet, and the
  // caret where the fill starts.
  at(svg, 700);
  // (At no width at all, Firefox gives the fill's box at the drawing's corner, so the caret is
  // measured against where the fill starts in the field: 28 units in.)
  expect(box(fill).width).toBeLessThan(1);
  expect((box(caret).left - box(field).left) / unit).toBeCloseTo(28, 0);
  expect(getComputedStyle(check).opacity).toBe('0');

  // Halfway, at 1050 ms, it's seen filling: neither snapped across nor barely started, and the
  // caret just past its end.
  at(svg, 1050);
  const half = box(fill).width / unit;
  expect(half).toBeGreaterThan(250 * 0.2);
  expect(half).toBeLessThan(250 * 0.8);
  const ahead = (box(caret).left - box(fill).right) / unit;
  expect(ahead).toBeGreaterThanOrEqual(0);
  expect(ahead).toBeLessThan(14);

  // At 1400 ms the fill has run its 250 units, the caret is just past its end, and the check
  // starts to pop.
  at(svg, 1400);
  expect(box(fill).width / unit).toBeCloseTo(250, 0);
  expect((box(caret).left - box(fill).right) / unit).toBeCloseTo(14, 0);
  expect(getComputedStyle(check).opacity).toBe('0');

  // By 1840 ms the check is in.
  at(svg, 1840);
  expect(getComputedStyle(check).opacity).toBe('1');
});

it('is drawn finished at once with reduced motion', () => {
  const { svg, field, fill, caret, check } = show();
  const unit = box(field).width / 420;
  expect(svg.getAnimations({ subtree: true })).toHaveLength(0);
  expect(box(fill).width / unit).toBeCloseTo(250, 0);
  expect((box(caret).left - box(fill).right) / unit).toBeCloseTo(14, 0);
  expect(getComputedStyle(check).opacity).toBe('1');
});

it('moves nothing when still, as a page’s head draws it, even with motion', async () => {
  await withMotion();
  const { svg } = show({ still: true });
  expect(svg.getAnimations({ subtree: true })).toHaveLength(0);
});
