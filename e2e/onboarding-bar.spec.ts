import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { giveResume, putSetting, settled, storedSetting } from './onboarding-steps';

/*
 * The bar across onboarding's steps, "Skip setup", and "Finish setting up" on the dashboard and in
 * the side panel (SPEC 4.1).
 */

const at = async (page: Page, extensionId: string, step: string) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/${step}`);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
};

/** Where the six segments sit in the bar: the left of the first, the right of the last, the top. */
const segmentsBox = async (page: Page) => {
  const all = page.getByRole('banner').locator('[data-state]');
  const first = await all.first().boundingBox();
  const last = await all.last().boundingBox();
  return [first?.x, (last?.x ?? 0) + (last?.width ?? 0), first?.y];
};

const segments = (page: Page) =>
  page
    .getByRole('banner')
    .locator('[data-state]')
    .evaluateAll((all) => all.map((segment) => segment.getAttribute('data-state')));

/** How far under the bar the step's column and its headline start. */
const startOf = (page: Page) =>
  page.getByRole('main').evaluate((main) => {
    const bar = main.parentElement?.querySelector(':scope > header')?.getBoundingClientRect();
    const title = main.querySelector('h1')?.getBoundingClientRect();
    const under = bar?.bottom ?? 0;
    return {
      column: Math.round(main.getBoundingClientRect().top - under),
      headline: Math.round((title?.top ?? 0) - under),
    };
  });

test('screens 2 to 8 share the bar, with the logo and the step in words, and the welcome and “you’re set” have none', async ({
  page,
  extensionId,
}) => {
  for (const [step, words] of [
    ['resume', 'Step 1 of 6 · Your resume'],
    ['ai', 'Step 2 of 6 · Your AI'],
    ['profile', 'Step 3 of 6 · Your profile'],
    ['answers', 'Step 4 of 6 · Answer once'],
    ['pin', 'Step 5 of 6 · Pin it'],
    ['practice', 'Step 6 of 6 · Practice run'],
    ['practice-done', 'Step 6 of 6 · Practice run'],
  ] as const) {
    await at(page, extensionId, step);
    const bar = page.getByRole('banner');
    await expect(bar.getByText('fillfree', { exact: true })).toBeVisible();
    await expect(bar).toContainText(words);
    await expect(bar.locator('[data-state]')).toHaveCount(6);
    await expect(bar.getByRole('button', { name: 'Skip setup' })).toBeVisible();
  }
  for (const step of ['welcome', 'set'] as const) {
    await at(page, extensionId, step);
    // No segments in their header ("you're set" has the record's rows, beside its words).
    await expect(page.getByRole('banner').locator('[data-state]')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Skip setup' })).toHaveCount(0);
  }
});

test('says where the person is, in words and six segments, with finished steps filled', async ({
  page,
  extensionId,
}) => {
  await at(page, extensionId, 'resume');
  await expect(page.getByRole('banner')).toContainText('Step 1 of 6 · Your resume');
  expect(await segments(page)).toEqual([
    'current',
    'upcoming',
    'upcoming',
    'upcoming',
    'upcoming',
    'upcoming',
  ]);

  await giveResume(page);
  await page.getByRole('button', { name: 'continue' }).click();

  await expect(page).toHaveURL(/#\/ai$/);
  await expect(page.getByRole('banner')).toContainText('Step 2 of 6 · Your AI');
  expect(await segments(page)).toEqual([
    'done',
    'current',
    'upcoming',
    'upcoming',
    'upcoming',
    'upcoming',
  ]);
});

test('marks the step on screen when the person comes back to it, though it is finished', async ({
  page,
  extensionId,
}) => {
  await at(page, extensionId, 'resume');
  await putSetting(page, 'onboardingDone', ['resume', 'ai', 'profile', 'answers', 'pin']);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();

  await expect(page.getByRole('banner')).toContainText('Step 1 of 6 · Your resume');
  expect(await segments(page)).toEqual(['current', 'done', 'done', 'done', 'done', 'upcoming']);

  await at(page, extensionId, 'pin');
  await expect(page.getByRole('banner')).toContainText('Step 5 of 6 · Pin it');
  expect(await segments(page)).toEqual(['done', 'done', 'done', 'done', 'current', 'upcoming']);
});

test('keeps where the person is in one place on every step', async ({ page, extensionId }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 800 });
    const places: (number | undefined)[][] = [];
    for (const step of ['resume', 'ai', 'profile', 'answers', 'pin', 'practice']) {
      await at(page, extensionId, step);
      places.push(await segmentsBox(page));
    }
    expect(places.every((place) => place.join() === places[0]?.join())).toBe(true);
  }
});

test('names each step once, in the bar, and starts every step at the same line under it', async ({
  page,
  extensionId,
}) => {
  const steps = [
    ['resume', 'Your resume'],
    ['ai', 'Your AI'],
    ['profile', 'Your profile'],
    ['answers', 'Answer once'],
    ['pin', 'Pin it'],
    ['practice', 'Practice run'],
  ] as const;
  const starts: { step: string; column: number; headline: number }[] = [];
  for (const [step, name] of steps) {
    await at(page, extensionId, step);
    await expect(page.getByRole('banner')).toContainText(name);
    await expect(page.getByRole('main').getByText(name, { exact: true })).toHaveCount(0);
    // Where it ends up, not where it is as the step rises in.
    await settled(page);
    starts.push({ step, ...(await startOf(page)) });
  }
  // Short or tall, each starts where the first does, so nothing jumps between steps (DESIGN 7,
  // "A step starts at one line"): right under the bar, its headline under the column's padding.
  const [first] = starts;
  expect(starts.filter(({ column }) => column !== first?.column)).toEqual([]);
  expect(starts.filter(({ headline }) => Math.abs(headline - (first?.headline ?? 0)) > 1)).toEqual(
    [],
  );
  expect(first?.column).toBe(0);
});

test('skip setup lands on the dashboard, whose short list leads back to each step left', async ({
  page,
  extensionId,
}) => {
  await at(page, extensionId, 'resume');
  await giveResume(page);
  await page.getByRole('button', { name: 'continue' }).click();
  await expect(page).toHaveURL(/#\/ai$/);

  await page.getByRole('button', { name: 'Skip setup' }).click();

  await expect(page).toHaveURL(new RegExp(`chrome-extension://${extensionId}/dashboard.html`));
  const left = page.getByRole('region', { name: 'Finish setting up' });
  // The step to do next first, where setup was left, then the others in order.
  await expect(left.getByRole('link')).toHaveText([
    'Pick your AI',
    'Your profile',
    'Answer once',
    'Pin it',
    'Practice run',
  ]);
  await left.getByRole('link', { name: 'Answer once' }).click();
  await expect(page).toHaveURL(`chrome-extension://${extensionId}/onboarding.html#/answers`);
});

test('the side panel picks up at the step the person left', async ({
  page,
  context,
  extensionId,
}) => {
  await at(page, extensionId, 'profile');

  const panel = await context.newPage();
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  const left = panel.getByRole('region', { name: 'Finish setting up' });
  await expect(left).toContainText('6 steps, a couple of minutes');
  const finish = left.getByRole('button', { name: /^Check your profile\s*, next/u });
  const opened = context.waitForEvent('page');
  await finish.click();

  await expect(await opened).toHaveURL(
    `chrome-extension://${extensionId}/onboarding.html#/profile`,
  );
});

test('once the side panel has filled a form, it’s one line there, that opens the same step', async ({
  page,
  context,
  extensionId,
}) => {
  await at(page, extensionId, 'profile');
  await putSetting(page, 'formUsed', true);

  const panel = await context.newPage();
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  const finish = panel.getByRole('button', { name: 'Finish setting up', exact: true });
  await expect(finish).toBeVisible();
  await expect(panel.getByText('Check your profile')).toHaveCount(0);
  const opened = context.waitForEvent('page');
  await finish.click();

  await expect(await opened).toHaveURL(
    `chrome-extension://${extensionId}/onboarding.html#/profile`,
  );
});

test('put away in the side panel, it stays away there and stays on the Jobs page', async ({
  page,
  context,
  extensionId,
}) => {
  await at(page, extensionId, 'profile');
  const panel = await context.newPage();
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  await panel.getByRole('button', { name: 'Hide Finish setting up' }).click();
  await expect(panel.getByRole('status').filter({ hasText: 'Setup hidden here.' })).toBeFocused();
  await expect.poll(() => storedSetting(panel, 'setupHiddenInPanel')).toBe(true);

  await panel.reload();
  await expect(panel.getByRole('banner')).toBeVisible();
  await page.goto(`chrome-extension://${extensionId}/dashboard.html`);
  await expect(page.getByRole('region', { name: 'Finish setting up' })).toBeVisible();
  // Looked at once the Jobs page has loaded, long after the panel read its settings.
  await expect(panel.getByText('Finish setting up')).toHaveCount(0);
  await expect(panel.getByText('Setup hidden here.')).toHaveCount(0);
});

test('once onboarding is done, neither the dashboard nor the side panel asks again', async ({
  page,
  context,
  extensionId,
}) => {
  await at(page, extensionId, 'set');
  // "you're set" records the finish as it shows. Leaving before that lands, which no person can
  // do, would leave "Finish setting up" asking.
  await expect.poll(() => storedSetting(page, 'onboardingCompletedAt')).toEqual(expect.any(Number));

  await page.goto(`chrome-extension://${extensionId}/dashboard.html`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Jobs');
  await expect(page.getByRole('region', { name: 'Finish setting up' })).toHaveCount(0);
  const panel = await context.newPage();
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  await expect(panel.getByRole('banner')).toBeVisible();
  await expect(panel.getByText('Finish setting up')).toHaveCount(0);
});

test('two onboarding tabs each finishing a step keep both', async ({
  page,
  context,
  extensionId,
}) => {
  await at(page, extensionId, 'resume');
  const other = await context.newPage();
  await at(other, extensionId, 'profile');
  await other.getByRole('button', { name: 'continue' }).click();
  await expect(other).toHaveURL(/#\/answers$/);

  // The first tab loaded before the profile was finished; finishing the resume keeps it.
  await giveResume(page);
  await page.getByRole('button', { name: 'continue' }).click();
  await expect(page).toHaveURL(/#\/ai$/);
  // Kept as the step shows; leaving at once could cut that short, which no person does.
  await expect.poll(() => storedSetting(page, 'onboardingStep')).toBe('ai');

  await page.goto(`chrome-extension://${extensionId}/dashboard.html`);
  await expect(
    page.getByRole('region', { name: 'Finish setting up' }).getByRole('link'),
  ).toHaveText(['Pick your AI', 'Answer once', 'Pin it', 'Practice run']);
});
