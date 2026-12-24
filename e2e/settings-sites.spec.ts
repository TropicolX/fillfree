import { REQUIRED_HOSTS } from '../src/permissions/hosts';
import { expect, test } from './fixtures';

/* Settings' "Sites fillfree may use" (SPEC 2.5 and 2.7), in the built extension. */

test('lists the sites fillfree came with, all allowed, and none the person allowed yet', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings/privacy`);
  const section = page.getByRole('region', { name: 'Sites fillfree may use' });

  await expect(section.getByText(/^None yet\./)).toBeVisible();
  // The browser's own list matches fillfree's: none of them reads as turned off.
  await expect(section.getByText('Turned off in your browser’s settings:')).toHaveCount(0);
  await section.getByRole('button', { name: `Show all ${String(REQUIRED_HOSTS.length)}` }).click();
  const cameWith = section.getByRole('list', { name: 'Sites it came with' }).getByRole('listitem');
  await expect(cameWith).toHaveCount(REQUIRED_HOSTS.length);
  await expect(cameWith.filter({ hasText: 'Turned off' })).toHaveCount(0);
  await expect(cameWith.first()).toHaveText(
    'boards-api.greenhouse.ioGreenhouse job boards, for the feed',
  );
});
