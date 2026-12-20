import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '../tokens.css';
import '../base.css';
import { withMotion } from '../browser-test-motion';
import { Checkbox } from './Choice';

/*
 * A box ticked by the person draws its tick (DESIGN.md section 6, "Checkboxes, radios and
 * switches"): the check goes along its stroke from its short arm to its long one as the fill
 * lands, a box ticked as it opens is drawn whole, and an untick clears at once.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

function draw(ticked: boolean) {
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(createElement(Checkbox, { defaultSelected: ticked, children: 'Send references' }));
  });
  // The check's stroke is drawn on the svg, and its path takes it from there.
  const check = host.querySelector('svg');
  if (check === null) throw new Error('no check');
  return check;
}

/** How much of the check is still to draw, 1 for none of it, 0 for all. */
const toDraw = (check: Element) => Number.parseFloat(getComputedStyle(check).strokeDashoffset);
const box = () => page.getByRole('checkbox', { name: 'Send references' });
/** A press on the row's words, as the input itself is hidden under them. */
const press = () => page.getByText('Send references', { exact: true }).click();

describe('a checkbox’s tick', () => {
  it('ticked by the person, draws from its short arm to its long one as the fill lands', async () => {
    await withMotion();
    const check = draw(false);
    expect(toDraw(check)).toBe(1);

    await press();
    await expect.element(box()).toBeChecked();
    // Drawn over a moment, once the fill is in: not there at once, all there after.
    const style = getComputedStyle(check);
    expect(style.transitionProperty).toBe('stroke-dashoffset');
    expect(style.transitionDuration).toBe('0.24s');
    expect(style.transitionDelay).toBe('0.12s');
    expect(toDraw(check)).toBeGreaterThan(0);
    await Promise.all(check.getAnimations().map(({ finished }) => finished));
    expect(toDraw(check)).toBe(0);
  });

  it('ticked as it opens, is drawn whole, and unticked, clears at once', async () => {
    await withMotion();
    const check = draw(true);
    expect(toDraw(check)).toBe(0);
    expect(check.getAnimations()).toHaveLength(0);

    await press();
    await expect.element(box()).not.toBeChecked();
    expect(toDraw(check)).toBe(1);
    expect(check.getAnimations()).toHaveLength(0);
  });

  it('with reduced motion, is whole as it’s ticked, and only fades in', async () => {
    const check = draw(false);
    await press();
    await expect.element(box()).toBeChecked();
    expect(toDraw(check)).toBe(0);
    expect(getComputedStyle(check).transitionProperty).toBe('opacity');
  });
});
