import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import '../tokens.css';
import '../base.css';
import { withMotion } from '../browser-test-motion';
import { Figures } from './Figures';
import { ticksIn } from './ticks.fixture';

/* Counts in a line or a step row, ticking as an answer lands (DESIGN 7). */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const BEFORE = 'Filled 5 of 7 fields. 2 left for you.';
const AFTER = 'Filled 6 of 7 fields. 1 left for you.';

/** The words drawn in a line, and the way to draw them again, as the panel does. */
function drawn(words: string) {
  const line = document.createElement('p');
  document.body.append(line);
  root = createRoot(line);
  const draw = (next: string) => {
    flushSync(() => {
      root?.render(createElement(Figures, { words: next }));
    });
  };
  draw(words);
  return { line, draw };
}

describe('counts in words', () => {
  it('are still when first drawn', async () => {
    await withMotion();
    const { line } = drawn(BEFORE);
    expect(line.textContent).toBe(BEFORE);
    expect(ticksIn(line)).toEqual([
      ['5', undefined],
      ['7', undefined],
      ['2', undefined],
    ]);
  });

  it('tick into place where they changed, up where one rose and down where one fell', async () => {
    await withMotion();
    const { line, draw } = drawn(BEFORE);
    draw(AFTER);
    expect(line.textContent).toBe(AFTER);
    expect(ticksIn(line)).toEqual([
      ['6', 'up'],
      ['7', undefined],
      ['1', 'down'],
    ]);
  });

  it('are still where the words round them change', async () => {
    await withMotion();
    const { line, draw } = drawn(AFTER);
    draw('Filled all 7 fields. Check it before you go on.');
    expect(ticksIn(line)).toEqual([['7', undefined]]);
  });

  it('are simply there with reduced motion', () => {
    const { line, draw } = drawn(BEFORE);
    draw(AFTER);
    expect(line.textContent).toBe(AFTER);
    expect(ticksIn(line)).toEqual([
      ['6', undefined],
      ['7', undefined],
      ['1', undefined],
    ]);
  });
});
