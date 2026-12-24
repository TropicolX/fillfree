import { afterEach, describe, expect, it } from 'vitest';
import '../base.css';
import { withMotion } from '../browser-test-motion';
import { pictureOf, type Colour } from '../browser-test-picture';
import '../tokens.css';
import landing from './landing.module.css';

/*
 * Words written in on the highlighter, as they're drawn (DESIGN 5.4, the resume step's read; DESIGN
 * 6, a draft just written): read from the picture, as Firefox drew the same styles as solid bars
 * over the words where Chromium drew the words.
 */

afterEach(() => {
  document.body.replaceChildren();
});

/** Words written in on their mark, held where the mark is `wiped` of the way off them, or on them. */
async function held(kind: 'typed' | 'written', theme: 'light' | 'dark', wiped: number) {
  await withMotion();
  const ground = document.createElement('p');
  ground.dataset['theme'] = theme;
  ground.style.cssText =
    'margin: 0; padding: 12px; width: 300px; background: var(--panel); color: var(--panel-text); font: 600 20px Arial';
  const mark = document.createElement('span');
  mark.className = `${landing['landing'] ?? ''} ${landing[kind] ?? ''}`;
  // Each on one line, as a box's words and a draft's line are.
  mark.style.cssText =
    '--letters: 20; --line-letters: 20; display: inline-block; white-space: nowrap';
  const ink = document.createElement('span');
  ink.className = landing['ink'] ?? '';
  ink.textContent = 'Hull and mill HHHHH';
  mark.append(ink);
  ground.append(mark);
  document.body.append(ground);
  for (const each of mark.getAnimations({ subtree: true })) {
    each.pause();
    const { delay = 0, duration } = each.effect?.getTiming() ?? {};
    const wipes = each instanceof CSSAnimation && each.animationName.includes('landed');
    each.currentTime = wipes ? delay + Number(duration) * wiped : 1e6;
  }
  return pictureOf(mark);
}

const near = (colour: Colour, [red, green, blue]: Colour) =>
  Math.max(Math.abs(colour[0] - red), Math.abs(colour[1] - green), Math.abs(colour[2] - blue)) < 24;
const YELLOW: Colour = [255, 228, 92];
const INK: Colour = [14, 15, 26];
const WORDS = { light: INK, dark: [243, 245, 255] } as const;
const PANEL = { light: [255, 255, 255], dark: [23, 26, 43] } as const;

/** What share of a part of the picture is drawn in a colour, across from `from` to `to`. */
function shareOf(
  picture: Awaited<ReturnType<typeof pictureOf>>,
  [from, to]: readonly [number, number],
  colour: Colour,
) {
  let [is, all] = [0, 0];
  for (let x = Math.round(picture.width * from); x < picture.width * to; x += 1) {
    for (let y = 6; y < picture.height - 6; y += 1) {
      all += 1;
      if (near(picture.at(x, y), colour)) is += 1;
    }
  }
  return is / all;
}

describe.each(['typed', 'written'] as const)('words %s in on the highlighter', (kind) => {
  it.each(['light', 'dark'] as const)('are ink on the yellow all along, in %s', async (theme) => {
    const picture = await held(kind, theme, 0);

    expect(shareOf(picture, [0.05, 0.95], YELLOW)).toBeGreaterThan(0.4);
    const ink = shareOf(picture, [0.05, 0.95], INK);
    expect(ink).toBeGreaterThan(0.05);
    expect(ink).toBeLessThan(0.5);
  });

  it.each(['light', 'dark'] as const)(
    'are the page’s own where the yellow has gone, and ink where it hasn’t, in %s',
    async (theme) => {
      // Halfway through a wipe that eases the same in as out, the edge is halfway across.
      const picture = await held(kind, theme, 0.5);
      const [gone, still] = [
        [0.05, 0.44],
        [0.56, 0.95],
      ] as const;

      expect(shareOf(picture, gone, YELLOW)).toBe(0);
      expect(shareOf(picture, gone, PANEL[theme])).toBeGreaterThan(0.4);
      expect(shareOf(picture, gone, WORDS[theme])).toBeGreaterThan(0.05);
      expect(shareOf(picture, still, YELLOW)).toBeGreaterThan(0.4);
      const ink = shareOf(picture, still, INK);
      expect(ink).toBeGreaterThan(0.05);
      expect(ink).toBeLessThan(0.5);
    },
  );
});
