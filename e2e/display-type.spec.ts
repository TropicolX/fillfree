import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { connectAis } from './your-ais';

/*
 * fillfree's big display type, set as its pages set it, keeps apart the letters people read
 * together. Each pair is drawn twice, one letter seen at a time, and the clear pixels between them
 * counted row by row: none is two letters touching, as "of" and "ed" did in "8 of 13 filled in.".
 */

/** Heads as fillfree's pages say them, whose letter pairs are checked. */
const HEADS = [
  '8 of 13 filled in.',
  'done in 4 seconds.',
  'watch it work.',
  '2 in play.',
  'you’re set.',
];

/** Each pair of letters read together in the heads, once; "fi" and "fl" are one glyph. */
const PAIRS = [
  ...new Set(
    HEADS.flatMap((head) =>
      head.split(' ').flatMap((word) =>
        Array.from(word)
          .slice(1)
          .map((letter, at) => `${word[at] ?? ''}${letter}`),
      ),
    ),
  ),
].filter((pair) => pair !== 'fi' && pair !== 'fl');

/** The fewest clear pixels between each pair's letters, in a row both reach, set in `type`. */
async function clearBetween(page: Page, type: { font: string; tracking: string }) {
  const cells = await page.evaluate(
    ({ pairs, font, tracking }) => {
      document.querySelector('#pairs')?.remove();
      const list = document.createElement('div');
      list.id = 'pairs';
      list.style.cssText = `position: fixed; inset: 0 auto auto 0; z-index: 2147483647; padding: 8px;
        background: #fff; color: #000; font: var(${font}); letter-spacing: var(${tracking});
        display: flex; flex-wrap: wrap; gap: 0 24px; width: 1400px; white-space: pre;`;
      for (const pair of pairs) {
        const cell = document.createElement('span');
        cell.dataset['pair'] = pair;
        for (const letter of pair) {
          const one = document.createElement('span');
          one.textContent = letter;
          cell.append(one);
        }
        list.append(cell);
      }
      document.body.append(list);
      const at = list.getBoundingClientRect();
      return [...list.children].map((cell) => {
        const box = cell.getBoundingClientRect();
        return {
          pair: (cell as HTMLElement).dataset['pair'] ?? '',
          x: Math.round(box.left - at.left),
          y: Math.round(box.top - at.top),
          width: Math.round(box.width),
          height: Math.round(box.height),
        };
      });
    },
    { pairs: PAIRS, ...type },
  );
  const list = page.locator('#pairs');
  const only = async (seen: 1 | 2) => {
    await page.evaluate((shown) => {
      for (const cell of document.querySelectorAll<HTMLElement>('#pairs > span')) {
        [...cell.children].forEach((letter, at) => {
          (letter as HTMLElement).style.color = at + 1 === shown ? '' : 'transparent';
        });
      }
    }, seen);
    return [...(await list.screenshot())];
  };
  const first = await only(1);
  const second = await only(2);
  return page.evaluate(
    async ({ first, second, cells }) => {
      const read = async (bytes: number[]) => {
        const bitmap = await createImageBitmap(
          new Blob([new Uint8Array(bytes)], { type: 'image/png' }),
        );
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        const context = canvas.getContext('2d');
        if (context === null) throw new Error('No canvas to read the picture with.');
        context.drawImage(bitmap, 0, 0);
        return context.getImageData(0, 0, bitmap.width, bitmap.height);
      };
      const [a, b] = await Promise.all([read(first), read(second)]);
      // Black on white: a pixel more than half dark is ink.
      const inked = (image: ImageData, x: number, y: number) =>
        (image.data[(y * image.width + x) * 4] ?? 255) < 128;
      return cells.flatMap(({ pair, x, y, width, height }) => {
        let fewest = Infinity;
        for (let row = y; row < y + height; row += 1) {
          let right = -1;
          let left = -1;
          for (let column = x; column < x + width; column += 1) {
            if (inked(a, column, row)) right = column;
            if (left === -1 && inked(b, column, row)) left = column;
          }
          if (right !== -1 && left !== -1) fewest = Math.min(fewest, left - right - 1);
        }
        return Number.isFinite(fewest) ? [{ pair, clear: fewest }] : [];
      });
    },
    { first, second, cells },
  );
}

test('the big display type keeps apart the letters read together, at the step’s size, a head band’s and the hero’s largest', async ({
  page,
  extensionId,
}) => {
  // Wide enough for the hero at its largest, 112px.
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto(`chrome-extension://${extensionId}/dashboard.html`);
  await page.evaluate(async () => {
    await document.fonts.load(`800 64px 'fillfree display'`);
  });

  for (const type of [
    { font: '--type-step', tracking: '--type-step-tracking' },
    { font: '--type-head-band', tracking: '--type-step-tracking' },
    { font: '--type-hero', tracking: '--type-hero-tracking' },
  ]) {
    const gaps = await clearBetween(page, type);
    expect(gaps.length, type.font).toBeGreaterThan(20);
    expect(
      gaps.filter(({ clear }) => clear < 1).map(({ pair, clear }) => `${pair} ${String(clear)}`),
      type.font,
    ).toEqual([]);
  }
});

test('in a 320px window the step’s type, at its smallest, keeps the same letters apart', async ({
  page,
  extensionId,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto(`chrome-extension://${extensionId}/dashboard.html`);
  await page.evaluate(async () => {
    await document.fonts.load(`800 39px 'fillfree display'`);
  });
  const gaps = await clearBetween(page, { font: '--type-step', tracking: '--type-step-tracking' });
  expect(gaps.length).toBeGreaterThan(20);
  expect(
    gaps.filter(({ clear }) => clear < 1).map(({ pair, clear }) => `${pair} ${String(clear)}`),
  ).toEqual([]);
});

// A highlighted word never wraps, so a setup title's size scales with a narrow window (DESIGN 5):
// "connected.", and a practice run's own time, the longest, stay inside the title from 320px up.
test('a setup title’s longest highlighted words stay inside it from a 320px window up', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/ai`);
  await connectAis(page, [
    {
      id: 'openrouter-free',
      kind: 'openrouter',
      model: 'heron/lark-70b:free',
      capabilities: { strong: true, structured: true, streaming: true, contextTokens: 131072 },
    },
  ]);
  await page.reload();
  const title = page.getByRole('heading', { level: 1 });
  await expect(title).toHaveText('your AI is connected.');
  for (const width of [320, 360, 400, 440]) {
    await page.setViewportSize({ width, height: 800 });
    for (const words of ['connected.', '128 seconds.']) {
      const over = await title.evaluate((heading, said) => {
        const marked = heading.querySelector('[data-size="setup"]');
        if (marked === null) throw new Error('The title has no highlighter');
        marked.textContent = said;
        return marked.getBoundingClientRect().right - heading.getBoundingClientRect().right;
      }, words);
      expect(over, `${words} at ${String(width)}px`).toBeLessThanOrEqual(0);
    }
  }
});
