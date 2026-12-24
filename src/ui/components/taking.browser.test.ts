import { createElement, type ReactElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import '../tokens.css';
import '../base.css';
import { withMotion } from '../browser-test-motion';
import { pictureOf, type Colour, type Picture } from '../browser-test-picture';
import { Button } from './Button';
import { Pills } from './Pills';

/*
 * An answer just picked, partway through its sweep (DESIGN 6, "Pill answers"): the letters the
 * fill has passed are white on it, and the ones ahead are still ink on the panel. Read from the
 * drawing itself, stopped partway, as a person's eye would find a pale letter.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

/** The answer as drawn `at` milliseconds into its sweep. */
async function drawnAt(element: ReactElement, at: number) {
  await withMotion();
  const host = document.createElement('div');
  host.style.cssText = 'width: 300px; display: flex; flex-direction: column; padding: 20px';
  document.body.append(host);
  await document.fonts.ready;
  root = createRoot(host);
  flushSync(() => {
    root?.render(element);
  });
  const answer = host.querySelector('button');
  if (answer === null) throw new Error('no answer');
  for (const each of answer.getAnimations({ subtree: true })) {
    each.pause();
    each.currentTime = at;
  }
  return pictureOf(answer);
}

/** Where the fill's edge is, on a line over the words, and the letters either side of it. */
function either({ width, height, at }: Picture) {
  const isFill = ([red, , blue]: Colour) => blue > 200 && red < 120;
  const over = Math.round(height * 0.15);
  // From inside its round end, so its own edge, in the fill's colour at once, isn't taken for it.
  let edge = Math.round(height / 2);
  while (edge < width && isFill(at(edge, over))) edge += 1;
  const seen = { behind: { white: 0, ink: 0 }, ahead: { ink: 0 } };
  for (let y = Math.round(height * 0.25); y < height * 0.75; y += 1) {
    for (let x = 30; x < width - 30; x += 1) {
      if (Math.abs(x - edge) < 4) continue;
      const [red, green, blue] = at(x, y);
      const ink = Math.max(red, green, blue) < 70;
      if (x < edge) {
        if (Math.min(red, green, blue) > 240) seen.behind.white += 1;
        if (ink) seen.behind.ink += 1;
      } else if (ink) seen.ahead.ink += 1;
    }
  }
  return { edge: edge / width, ...seen };
}

const WORDS = 'Yes, from anywhere';

describe('an answer just picked, partway through its sweep', () => {
  it.each([
    [
      'a pill',
      createElement(Pills, {
        choices: [{ id: 'yes', words: WORDS }],
        labelledBy: 'nothing',
        picked: 'yes',
        landing: true,
        onPick: () => undefined,
      }),
    ],
    [
      'an answer on the panel’s card',
      createElement(Button, { variant: 'answer', picked: true, children: WORDS }),
    ],
  ])('turns each letter as the fill passes it, on %s', async (_, element) => {
    // With its edge halfway across, so there are letters either side of it.
    const { edge, behind, ahead } = either(await drawnAt(element, 45));

    expect(edge).toBeGreaterThan(0.3);
    expect(edge).toBeLessThan(0.8);
    expect(behind.white).toBeGreaterThan(40);
    expect(behind.ink).toBe(0);
    // Still ink, where they used to be on their way to white.
    expect(ahead.ink).toBeGreaterThan(40);
  });
});
