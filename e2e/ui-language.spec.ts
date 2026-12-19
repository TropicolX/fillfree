import { CALENDARS, fillDashboard } from './dashboard-content';
import { expect, test } from './fixtures';
import { giveResume } from './onboarding-steps';

/*
 * fillfree's pages are in English whatever the browser's language: React Aria's own words, which
 * it would take from the browser, are fillfree's too, and so are its days and counts, in British
 * English where the browser lists no English.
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

test.describe('with an application', () => {
  test.use({ grantedSites: [`${CALENDARS}/*`] });

  test('in a browser set to French, its days are in British English', async ({
    page,
    context,
    extensionId,
  }) => {
    await fillDashboard(page, context, extensionId);
    await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications/record-1`);
    await page.reload();
    const history = page.getByRole('region', { name: 'History' }).getByRole('listitem');
    await expect(history.first()).toBeVisible();

    // "Moved to Interviewing 16 Dec", where French would write "16 déc.".
    const lines = await history.allTextContents();
    expect(lines.length).toBeGreaterThan(1);
    for (const line of lines) {
      expect(line).toMatch(
        /\s\d{1,2}\u00a0(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)(\u00a0\d{4})?$/u,
      );
    }
  });
});
