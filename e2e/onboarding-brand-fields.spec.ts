import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { settled } from './onboarding-steps';

/*
 * The brand ground's three fields (DESIGN 8's moment 1) on the welcome, and the record in their slab
 * on "you're set": in any window, from a narrow one to the reference's 1440 by 900, neither covers
 * the words or the buttons.
 */

const SIZES = [
  [360, 740],
  [390, 844],
  [480, 800],
  [600, 800],
  [768, 700],
  [768, 1024],
  [840, 560],
  [900, 560],
  [900, 600],
  [900, 700],
  [1024, 560],
  [1024, 600],
  [1024, 700],
  [1280, 600],
  [1280, 720],
  [1440, 900],
] as const;

/** The most one window's check may take, its entrance waited for, under load: twice what it takes. */
const PER_WINDOW = 4_000;

/** The words and buttons on the screen that the drawing (or the record) covers, by their text. */
function covered(page: Page, step: 'welcome' | 'set'): Promise<string[]> {
  return page.evaluate((on) => {
    // On "you're set", the record's card follows the words in the page; on the welcome, the
    // drawing's fields and the card in its block's place, after them.
    const drawing = document.querySelector('svg[aria-hidden="true"][viewBox="0 0 560 416"]');
    const parts =
      on === 'set'
        ? [...document.querySelectorAll('main + div')]
        : [
            ...(drawing?.querySelectorAll('rect') ?? []),
            ...(drawing?.nextElementSibling ? [drawing.nextElementSibling] : []),
          ];
    if (parts.length === 0) return ['nothing beside the words'];
    const shapes = parts.map((shape) => shape.getBoundingClientRect());
    const under = (box: DOMRect) =>
      box.width > 0 &&
      shapes.some(
        (shape) =>
          box.left < shape.right &&
          shape.left < box.right &&
          box.top < shape.bottom &&
          shape.top < box.bottom,
      );
    const hits = new Set<string>();
    const main = document.querySelector('main');
    if (main === null) return ['the page has no main'];
    // Every run of text by the boxes its words take, not the width of its block, so a line's tail
    // beside a word set apart ("applies" then " for you.") counts too.
    const texts = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
    for (let text = texts.nextNode(); text !== null; text = texts.nextNode()) {
      if ((text.nodeValue ?? '').trim() === '') continue;
      const range = document.createRange();
      range.selectNodeContents(text);
      if ([...range.getClientRects()].some(under)) {
        hits.add(text.parentElement?.textContent.trim() ?? '');
      }
    }
    // And every button's whole box.
    for (const button of main.querySelectorAll('button')) {
      if (under(button.getBoundingClientRect())) hits.add(button.textContent.trim());
    }
    return [...hits];
  }, step);
}

/** The words in the welcome's card that are shown cut short: they're whole, or not shown at all. */
function cut(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll('[data-surface="brand"] dd')]
      .filter((value) => value.clientWidth > 1 && value.scrollWidth > value.clientWidth + 1)
      .map((value) => value.textContent),
  );
}

for (const step of ['welcome', 'set'] as const) {
  test(`on ${step === 'set' ? '“you’re set”, the record' : 'the welcome, the drawing'} covers nothing, in any window`, async ({
    page,
    extensionId,
  }) => {
    // Each window waits for the page's entrance to finish (`settled`): 16 of them took 26 seconds
    // on "you're set" with only this file running, and passed 30 under a full run's load.
    test.setTimeout(SIZES.length * PER_WINDOW);
    for (const [width, height] of SIZES) {
      await page.goto('about:blank');
      await page.setViewportSize({ width, height });
      await page.goto(`chrome-extension://${extensionId}/onboarding.html#/${step}`);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await settled(page);
      expect.soft(await covered(page, step), `${String(width)} by ${String(height)}`).toEqual([]);
      if (step === 'welcome') {
        expect.soft(await cut(page), `${String(width)} by ${String(height)}`).toEqual([]);
      }
    }
  });
}
