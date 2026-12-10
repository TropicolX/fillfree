import type { Page } from '@playwright/test';
import { expect, test, withMotion } from './fixtures';
import { giveResume, holdReads, releaseReads } from './onboarding-steps';

/* How the resume read went, in step 2's top bar (SPEC 4.1's medium moment). */

test.use({ viewport: { width: 1280, height: 800 } });

const open = async (page: Page, extensionId: string) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
};

/**
 * The pill's words as shown: the first of the two drawn in one place, the second, unseen, keeping
 * the room of the words it ends on.
 */
const shownWords = (page: Page) =>
  page.getByRole('banner').locator('[data-status="read"] > [aria-hidden="true"] > span').first();

test('says on step 2 what the resume read found, its numbers as stored', async ({
  page,
  extensionId,
}) => {
  await open(page, extensionId);
  await giveResume(page);
  await page.getByRole('button', { name: 'continue' }).click();

  const bar = page.getByRole('banner');
  await expect(bar.getByRole('status')).toHaveText('Resume read: 2 roles, 1 degree and 4 skills');
  await expect(shownWords(page)).toHaveText('Resume read · 2 roles · 1 degree · 4 skills');
});

test('read on step 1, the pill on step 2 is settled: no news played again', async ({
  page,
  extensionId,
}) => {
  await withMotion(page);
  await open(page, extensionId);
  await giveResume(page);
  // They saw it read on step 1 ("Read. Found 2 roles…"), so step 2 doesn't roll it up again.
  await page.getByRole('button', { name: 'continue' }).click();
  await expect(shownWords(page)).toHaveText('Resume read · 2 roles · 1 degree · 4 skills');
  expect(
    await page
      .locator('header [data-status="read"]')
      .evaluate((pill) => pill.getAnimations({ subtree: true }).length),
  ).toBe(0);
});

test('as the pill comes in, its check is with it, and each number reads with its own noun', async ({
  page,
  extensionId,
}) => {
  await withMotion(page);
  // Read once they've gone on, so it's news on step 2.
  await holdReads(page);
  await open(page, extensionId);
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles('src/resume/fixtures/alex-rivera.pdf');
  // Every state of the pill's words from when it appears, as the person sees them roll up.
  await page.evaluate(() => {
    const seen: string[] = [];
    const widths = new Set<number>();
    Object.assign(globalThis, { seen, widths });
    new MutationObserver(() => {
      const pill = document.querySelector('header [data-status="read"]');
      if (pill === null) return;
      // The words as shown, the first of the two drawn in the same place.
      const words = pill.querySelector(':scope > [aria-hidden="true"] > span');
      if (words === null) return;
      seen.push(words.textContent);
      widths.add(pill.getBoundingClientRect().width);
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  await page.getByRole('button', { name: 'continue' }).click();
  await expect(page.getByRole('banner').getByRole('status')).toHaveText('Reading your resume');
  await releaseReads(page);
  await expect(shownWords(page)).toHaveText('Resume read · 2 roles · 1 degree · 4 skills');
  const seen = await page.evaluate(() => (globalThis as unknown as { seen: string[] }).seen);
  // It rolled, and never said "1 roles" or "0 degree" on its way.
  expect(new Set(seen).size).toBeGreaterThan(2);
  for (const words of seen) {
    for (const [, count, plural] of words.matchAll(/(\d+) (?:role|degree|skill)(s?)(?![a-z])/g)) {
      expect(plural === 's', words).toBe(count !== '1');
    }
  }
  // And the pill holds one width as its words change, so nothing beside it moves.
  const widths = await page.evaluate(() => [
    ...(globalThis as unknown as { widths: Set<number> }).widths,
  ]);
  expect(widths).toHaveLength(1);

  // The check pops with the pill, not after it: in by 300 ms.
  await page.evaluate(() => {
    const pill = document.querySelector('header [data-status="read"]');
    for (const animation of pill?.getAnimations({ subtree: true }) ?? []) {
      animation.pause();
      animation.currentTime = 300;
    }
  });
  const check = page.locator('header [data-status="read"] > span').first();
  expect(
    await check.evaluate((element) => Number(getComputedStyle(element).opacity)),
  ).toBeGreaterThanOrEqual(0.75);
});

test('says the resume is still being read, then what it found, when the person goes on early', async ({
  page,
  extensionId,
}) => {
  await holdReads(page);
  await open(page, extensionId);
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles('src/resume/fixtures/alex-rivera.pdf');
  await page.getByRole('button', { name: 'continue' }).click();

  const bar = page.getByRole('banner');
  await expect(bar.getByRole('status')).toHaveText('Reading your resume');
  await releaseReads(page);
  await expect(bar.getByRole('status')).toHaveText('Resume read: 2 roles, 1 degree and 4 skills');
});

test("says when it couldn't read the resume after the person went on, with a way back", async ({
  page,
  extensionId,
}) => {
  await holdReads(page);
  await open(page, extensionId);
  const broken = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(4000, 0x41)]);
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({ name: 'resume.pdf', mimeType: 'application/pdf', buffer: broken });
  await page.getByRole('button', { name: 'continue' }).click();

  const bar = page.getByRole('banner');
  await expect(bar.getByRole('status')).toHaveText('Reading your resume');
  await releaseReads(page);
  await expect(bar.getByRole('status')).toHaveText("Couldn't read your resume");
  await bar.getByRole('link', { name: 'Try another resume' }).click();
  await expect(page).toHaveURL(/#\/resume$/);
});

test('keeps saying what happened, and the way back, in a narrow window', async ({
  page,
  extensionId,
}) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await open(page, extensionId);
  await giveResume(page);
  await page.getByRole('button', { name: 'continue' }).click();

  // Out of sight in the crowded bar, but still said.
  await expect(page.getByRole('banner').getByRole('status')).toHaveText(
    'Resume read: 2 roles, 1 degree and 4 skills',
  );
});
