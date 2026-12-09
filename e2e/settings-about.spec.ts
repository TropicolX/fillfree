import { readFile } from 'node:fs/promises';
import { expect, test } from './fixtures';

/* Settings' about line, in the built extension. */

test('ends with fillfree’s version and licence, each document opening in a tab of its own', async ({
  page,
  context,
  extensionId,
}) => {
  const { version } = JSON.parse(await readFile('package.json', 'utf8')) as { version: string };
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings`);
  const about = page.getByText(/^fillfree \d/);

  await expect(about).toHaveText(
    `fillfree ${version}, free software under the AGPL-3.0-or-later. Third-party notices.`,
  );

  for (const [link, opening] of [
    ['AGPL-3.0-or-later', 'GNU AFFERO GENERAL PUBLIC LICENSE'],
    ['Third-party notices', 'Third-party notices'],
  ] as const) {
    const opened = context.waitForEvent('page');
    await about.getByRole('link', { name: link }).click();
    const tab = await opened;
    await expect(tab.locator('body')).toContainText(opening);
    await tab.close();
  }
});
