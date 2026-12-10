import { expect, test } from './fixtures';
import { giveResume } from './onboarding-steps';

/*
 * fillfree's pages are in English whatever the browser's language: React Aria's own words, which
 * it would take from the browser, are fillfree's too.
 */

test.use({ locale: 'fr-FR' });

test('in a browser set to French, React Aria’s own words are in English', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  expect(await page.evaluate(() => navigator.language)).toBe('fr-FR');
  await giveResume(page);
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/profiles`);

  // The menu's popover has a way to close it for screen readers, named by React Aria.
  await page.getByRole('button', { name: 'Add what wasn’t found' }).click();
  await expect(page.getByRole('menu')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Dismiss', exact: true }).first()).toBeAttached();
  await expect(page.getByRole('button', { name: 'Rejeter', exact: true })).toHaveCount(0);
});
