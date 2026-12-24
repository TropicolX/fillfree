import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import '../tokens.css';
import '../base.css';
import { contrast } from '../browser-test-contrast';
import { withMotion } from '../browser-test-motion';
import { Segments, Steps, TargetBar } from './Progress';
import { ticksIn } from './ticks.fixture';

/*
 * A progress bar's segments (DESIGN 6, "Progress"): a segment to come is an empty slot whose edge
 * reads on its own, on the panel and the canvas, in both themes; one done is filled.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
  delete document.documentElement.dataset['theme'];
});

function show(element: ReturnType<typeof createElement>) {
  const host = document.createElement('div');
  host.style.width = '240px';
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(element);
  });
  return host;
}

/** The colour of the inset ring a box draws, from its computed `box-shadow`. */
const ringOf = (element: Element) =>
  /^(rgba?\([^)]*\))/u.exec(getComputedStyle(element).boxShadow)?.[1] ?? 'none';

describe('a progress bar’s segments', () => {
  it('draws one to come as an empty ring at 3:1 on panel and canvas, in both themes', () => {
    const host = show(createElement(Segments, { states: ['done', 'current', 'upcoming'] }));
    const [done, , upcoming] = host.querySelectorAll('[data-state]');
    if (done === undefined || upcoming === undefined) throw new Error('No segments.');

    for (const theme of ['light', 'dark']) {
      document.documentElement.dataset['theme'] = theme;
      for (const ground of ['--panel', '--canvas']) {
        host.style.background = `var(${ground})`;
        const behind = getComputedStyle(host).backgroundColor;
        const where = `${theme}, on ${ground}`;
        expect(getComputedStyle(upcoming).backgroundColor, where).toBe('rgba(0, 0, 0, 0)');
        expect(contrast(ringOf(upcoming), behind), where).toBeGreaterThanOrEqual(3);
        expect(contrast(getComputedStyle(done).backgroundColor, behind)).toBeGreaterThan(3);
        expect(ringOf(done), where).toBe('none');
      }
    }
  });

  it('draws a target too big for segments as one ring, filled to its share', () => {
    const host = show(createElement(TargetBar, { done: 4, of: 40 }));
    const bar = host.querySelector('[style*="--share"]');
    if (bar === null) throw new Error('No bar.');
    host.style.background = 'var(--panel)';

    expect(contrast(ringOf(bar), getComputedStyle(host).backgroundColor)).toBeGreaterThan(3);
    expect(getComputedStyle(bar).backgroundImage).toBe(
      'linear-gradient(to right, rgb(43, 59, 255) 10%, rgba(0, 0, 0, 0) 10%)',
    );
  });
});

describe('a form’s step rows', () => {
  it('tick a row’s count as an answer lands, and leave the others still', async () => {
    await withMotion();
    const rows = (left: number) =>
      createElement(Steps, {
        steps: [
          { label: 'Contact details', state: 'current', note: `${String(left)} left`, done: 0.5 },
          { label: 'Questions', state: 'upcoming', note: '1 left, optional', done: 0 },
        ],
      });
    const host = show(rows(2));
    flushSync(() => {
      root?.render(rows(1));
    });
    const [contact, questions] = host.querySelectorAll('li');
    expect(contact && ticksIn(contact)).toEqual([['1', 'down']]);
    expect(questions && ticksIn(questions)).toEqual([['1', undefined]]);
  });

  it('run a section’s ring back from where it was, as its state turns with fields still going', async () => {
    await withMotion();
    const rows = (state: 'current' | 'upcoming', done: number) =>
      createElement(Steps, { steps: [{ label: 'Contact details', state, done }], pop: true });
    const host = show(rows('current', 1));
    const arc = () => host.querySelector('circle:last-of-type');
    const ring = arc();
    if (ring === null) throw new Error('No ring.');
    const length = () => Number.parseFloat(getComputedStyle(ring).strokeDasharray);
    expect(length()).toBe(100);

    flushSync(() => {
      root?.render(rows('upcoming', 0));
    });

    // The same ring, on its way: not a new one drawn where it's going.
    expect(arc()).toBe(ring);
    expect(length()).toBeGreaterThan(50);
    await Promise.all(ring.getAnimations().map((each) => each.finished));
    expect(length()).toBe(0);
  });
});
