import type { BrowserContext } from '@playwright/test';
import { expect, firstRunTab, test } from './fixtures';
import { storedSetting } from './onboarding-steps';

/*
 * Onboarding opens by itself on first install only (SPEC 4.1), and leaving it partway keeps the
 * step. The fixture closes the tab it opens; these tests keep it. That an update doesn't open it is
 * tested in Firefox (onboarding-first-run.firefox.spec.ts), which can install a newer version over
 * the one it has.
 */

test.use({ keepFirstRunTab: true });

/** The tab onboarding opened by itself; a test fails if none opens. */
async function opened(context: BrowserContext) {
  const tab = await firstRunTab(context);
  if (tab === undefined) throw new Error('Onboarding never opened.');
  return tab;
}

test('opens onboarding by itself on install, once, at the welcome', async ({
  context,
  extensionId,
}) => {
  const tab = await opened(context);

  await expect(tab).toHaveURL(`chrome-extension://${extensionId}/onboarding.html#/welcome`);
  expect(context.pages().filter((page) => page.url().includes('/onboarding.html'))).toHaveLength(1);
});

test('picks up at the step the person was on, after they leave', async ({
  context,
  extensionId,
}) => {
  const tab = await opened(context);
  await tab.goto(`chrome-extension://${extensionId}/onboarding.html#/ai`);
  await expect(tab.getByRole('heading', { level: 1 })).toHaveText('pick your AI.');
  // Onboarding saves the step once it's drawn; a person leaving has been on it longer than that.
  await expect.poll(() => storedSetting(tab, 'onboardingStep')).toBe('ai');
  await tab.close();

  const again = await context.newPage();
  await again.goto(`chrome-extension://${extensionId}/onboarding.html`);

  await expect(again).toHaveURL(`chrome-extension://${extensionId}/onboarding.html#/ai`);
  await expect(again.getByRole('heading', { level: 1 })).toBeFocused();
});

test('goes back to the step the person was on when the address loses its step', async ({
  context,
  extensionId,
}) => {
  const tab = await opened(context);
  await tab.goto(`chrome-extension://${extensionId}/onboarding.html#/profile`);
  await expect(tab.getByRole('heading', { level: 1 })).toHaveText('no details yet.');
  await expect.poll(() => storedSetting(tab, 'onboardingStep')).toBe('profile');

  // Edited to a bare address, in the same page.
  await tab.evaluate(() => {
    location.hash = '#/';
  });

  await expect(tab).toHaveURL(`chrome-extension://${extensionId}/onboarding.html#/profile`);
  await expect(tab.getByRole('heading', { level: 1 })).toHaveText('no details yet.');
});
