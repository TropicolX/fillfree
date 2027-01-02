import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { giveResume, settled } from './onboarding-steps';

/*
 * What setup's first and last screens draw, sheets of paper on a wall (DESIGN 7, "Setup on their own
 * paper"): in any window, from a narrow one to the reference's 1440 by 900, none of it covers the
 * words or the buttons.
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
  [1920, 1080],
] as const;

/** The most one window's check may take, its entrance waited for, under load: twice what it takes. */
const PER_WINDOW = 4_000;

/**
 * The words and buttons of the screen that a drawn sheet covers, by their text: every sheet in sight
 * but those the words themselves are on, as the steps left for later are.
 */
function covered(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const main = document.querySelector('main');
    if (main === null) return ['the page has no main'];
    const shapes = [...document.querySelectorAll('[data-theme="light"]')]
      .filter((sheet) => sheet.closest('[aria-hidden="true"]') !== null)
      .map((sheet) => sheet.getBoundingClientRect())
      .filter(({ width }) => width > 0);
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
    // Every run of text by the boxes its words take, not the width of its block, so a line's tail
    // beside a word set apart counts too.
    const texts = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
    for (let text = texts.nextNode(); text !== null; text = texts.nextNode()) {
      const isDrawn = text.parentElement?.closest('[aria-hidden="true"]') != null;
      if (isDrawn || (text.nodeValue ?? '').trim() === '') continue;
      const range = document.createRange();
      range.selectNodeContents(text);
      if ([...range.getClientRects()].some(under)) {
        hits.add(text.parentElement?.textContent.trim() ?? '');
      }
    }
    // And every button's whole box.
    for (const button of document.querySelectorAll('button')) {
      if (under(button.getBoundingClientRect())) {
        hits.add(button.textContent.trim() || (button.ariaLabel ?? ''));
      }
    }
    return [...hits];
  });
}

for (const step of ['welcome', 'set'] as const) {
  test(`on ${step === 'set' ? '“you’re set”' : 'the welcome'}, nothing drawn covers the words, in any window`, async ({
    page,
    extensionId,
  }) => {
    // Each window waits for the page's entrance to finish (`settled`).
    test.setTimeout(SIZES.length * PER_WINDOW);
    if (step === 'set') {
      await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
      await giveResume(page);
    }
    for (const [width, height] of SIZES) {
      await page.goto('about:blank');
      await page.setViewportSize({ width, height });
      await page.goto(`chrome-extension://${extensionId}/onboarding.html#/${step}`);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await settled(page);
      expect.soft(await covered(page), `${String(width)} by ${String(height)}`).toEqual([]);
    }
  });
}
