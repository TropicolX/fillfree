import type { Page } from '@playwright/test';
import { expect, test, withMotion } from './fixtures';
import { giveResume, holdReads, releaseReads } from './onboarding-steps';

/* What setup has given fillfree so far, beside step 2's title (SPEC 4.1): the resume read as it
   goes, the AI, and the steps to come. */

test.use({ viewport: { width: 1280, height: 800 } });

const open = async (page: Page, extensionId: string) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
};

const soFar = (page: Page) => page.getByRole('region', { name: 'So far' });

/** A row's words as shown, by its label. */
const row = (page: Page, label: string) =>
  soFar(page)
    .locator('dt', { hasText: new RegExp(`^${label}$`) })
    .locator('+ dd');

const giveBroken = (page: Page) =>
  page
    .locator('input[type=file]')
    .first()
    .setInputFiles({
      name: 'resume.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(4000, 0x41)]),
    });

test('says on step 2 what the resume read found, beside the title, and what’s still to come', async ({
  page,
  extensionId,
}) => {
  await open(page, extensionId);
  await giveResume(page);
  await page.getByRole('button', { name: 'continue' }).click();

  await expect(soFar(page).getByRole('status')).toHaveText(
    'Resume read: 2 roles, 1 degree and 4 skills',
  );
  await expect(row(page, 'Resume')).toHaveText('2 roles · 1 degree · 4 skills');
  // The rest are to come, the step on screen among them, each a bar where its words will go.
  for (const label of ['AI', 'Profile', 'Answers', 'Toolbar']) {
    await expect(row(page, label)).toHaveText('Not yet');
  }
  await expect(soFar(page).locator('[data-current] > dt')).toHaveText('AI');

  // Beside the title and its lead, and above the choices, so it never pushes the step down.
  const box = await soFar(page).boundingBox();
  const lead = await page.getByRole('main').locator('h1 + p').boundingBox();
  const cards = await page.getByRole('group', { name: 'Your ChatGPT plan' }).boundingBox();
  expect(box?.x).toBeGreaterThan((lead?.x ?? 0) + (lead?.width ?? 0));
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(cards?.y ?? 0);
  const title = await page.getByRole('heading', { level: 1 }).boundingBox();
  expect(Math.abs((box?.y ?? 0) - (title?.y ?? 0))).toBeLessThanOrEqual(8);
});

test('read on step 1, the resume’s row on step 2 is settled: nothing played again', async ({
  page,
  extensionId,
}) => {
  await withMotion(page);
  await open(page, extensionId);
  await giveResume(page);
  // They saw it read on step 1 ("Read. Found 2 roles…"), so step 2 doesn't roll it up again.
  await page.getByRole('button', { name: 'continue' }).click();
  await expect(row(page, 'Resume')).toHaveText('2 roles · 1 degree · 4 skills');
  expect(
    await row(page, 'Resume').evaluate((words) => words.getAnimations({ subtree: true }).length),
  ).toBe(0);
});

test('read once they’ve gone on, the counts roll up on the highlighter, each with its own noun', async ({
  page,
  extensionId,
}) => {
  await withMotion(page);
  await holdReads(page);
  await open(page, extensionId);
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles('src/resume/fixtures/alex-rivera.pdf');
  // Every state of the row's words from when the read is done, as the person sees them roll up.
  await page.evaluate(() => {
    const seen: string[] = [];
    Object.assign(globalThis, { seen });
    new MutationObserver(() => {
      const words = document.querySelector('dd[data-status="read"]');
      if (words !== null) seen.push(words.textContent);
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  await page.getByRole('button', { name: 'continue' }).click();
  await expect(soFar(page).getByRole('status')).toHaveText('Reading your resume');
  await releaseReads(page);
  await expect(row(page, 'Resume')).toHaveText('2 roles · 1 degree · 4 skills');
  await expect(row(page, 'Resume').locator('[data-sweep]')).toHaveCount(1);
  const seen = await page.evaluate(() => (globalThis as unknown as { seen: string[] }).seen);
  // It rolled, and never said "1 roles" or "0 degree" on its way.
  expect(new Set(seen).size).toBeGreaterThan(2);
  for (const words of seen) {
    for (const [, count, plural] of words.matchAll(/(\d+) (?:role|degree|skill)(s?)(?![a-z])/g)) {
      expect(plural === 's', words).toBe(count !== '1');
    }
  }
});

test('while the resume is read, its row holds the highlighter running over its bar', async ({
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

  await expect(soFar(page).getByRole('status')).toHaveText('Reading your resume');
  await expect(row(page, 'Resume')).toHaveText('Reading');
  const ink = row(page, 'Resume').locator('[aria-hidden="true"] > span');
  await expect(ink).toHaveCount(1);
  expect(await ink.evaluate((element) => getComputedStyle(element).backgroundColor)).not.toBe(
    'rgba(0, 0, 0, 0)',
  );
  await releaseReads(page);
  await expect(soFar(page).getByRole('status')).toHaveText(
    'Resume read: 2 roles, 1 degree and 4 skills',
  );
});

test("says when it couldn't read the resume after the person went on, with a way back", async ({
  page,
  extensionId,
}) => {
  await holdReads(page);
  await open(page, extensionId);
  await giveBroken(page);
  await page.getByRole('button', { name: 'continue' }).click();

  await expect(soFar(page).getByRole('status')).toHaveText('Reading your resume');
  await releaseReads(page);
  await expect(soFar(page).getByRole('status')).toHaveText('Couldn’t read your resume');
  await expect(row(page, 'Resume')).toHaveText('Couldn’t read it · Try another');
  await soFar(page).getByRole('link', { name: 'Try another resume' }).click();
  await expect(page).toHaveURL(/#\/resume$/);
});

test('says “Not now” for a resume passed over', async ({ page, extensionId }) => {
  await open(page, extensionId);
  await page.getByRole('button', { name: 'Go on without a resume' }).click();
  await expect(page).toHaveURL(/#\/ai$/);
  await expect(row(page, 'Resume')).toHaveText('Not now');
  await expect(soFar(page).getByRole('status')).toHaveText('');
});

test('in a narrow window, it’s heard and not seen, but for a read that failed', async ({
  page,
  extensionId,
}) => {
  await page.setViewportSize({ width: 900, height: 800 });
  await open(page, extensionId);
  await giveResume(page);
  await page.getByRole('button', { name: 'continue' }).click();

  await expect(soFar(page).getByRole('status')).toHaveText(
    'Resume read: 2 roles, 1 degree and 4 skills',
  );
  expect((await soFar(page).boundingBox())?.width).toBeLessThanOrEqual(1);
  // It takes no room: the choices sit under the lead as they do with nothing beside it.
  const lead = await page.getByRole('main').locator('h1 + p').boundingBox();
  const cards = await page.getByRole('group', { name: 'Your ChatGPT plan' }).boundingBox();
  const gap = (cards?.y ?? 0) - ((lead?.y ?? 0) + (lead?.height ?? 0));
  await page.goto('about:blank');
  await page.goto(`chrome-extension://${extensionId}/onboarding.html?from=settings#/ai`);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  const visitLead = await page.getByRole('main').locator('h1 + p').boundingBox();
  const visitCards = await page.getByRole('group', { name: 'Your ChatGPT plan' }).boundingBox();
  expect(gap).toBe((visitCards?.y ?? 0) - ((visitLead?.y ?? 0) + (visitLead?.height ?? 0)));

  // A read that failed is seen: the resume's row alone, with its way back.
  await holdReads(page);
  await page.goto('about:blank');
  await open(page, extensionId);
  await giveBroken(page);
  await page.getByRole('button', { name: 'continue' }).click();
  await releaseReads(page);
  await expect(row(page, 'Resume')).toBeVisible();
  await expect(row(page, 'Resume')).toHaveText('Couldn’t read it · Try another');
  await expect(soFar(page).locator('p').first()).toBeHidden();
  await expect(row(page, 'AI')).toBeHidden();
});

test('isn’t there on a visit from settings, only on first setup', async ({ page, extensionId }) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html?from=settings#/ai`);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await expect(page.getByRole('group', { name: 'Your ChatGPT plan' })).toBeVisible();
  await expect(soFar(page)).toHaveCount(0);
});
