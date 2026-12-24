import { readFile } from 'node:fs/promises';
import type { FileChooser, Route } from '@playwright/test';
import { KEY_PROVIDERS } from '../src/app/onboarding/key-providers';
import { expect, test } from './fixtures';
import { storedSetting } from './onboarding-steps';
import { part } from './settings-parts';

/* Settings' "Your data" (SPEC 4.13 and 2.5), in the built extension. */

test.use({ grantedSites: [KEY_PROVIDERS.openrouter.site] });

/** Made up, and in no real key's shape past how OpenRouter's keys start. */
const KEY = 'sk-or-key-for-a-stand-in-not-real';

test('“Download a backup” saves everything fillfree keeps as one file, with no key in it', async ({
  page,
  extensionId,
}) => {
  // A connection with a key, made as a person makes one, so there is a secret to leave out.
  await page.route('https://openrouter.ai/**', (route: Route) =>
    route.fulfill({
      json: new URL(route.request().url()).pathname.endsWith('/models')
        ? { data: [{ id: 'heron/lark-70b', name: 'Lark 70B' }] }
        : {
            model: 'heron/lark-70b',
            choices: [{ message: { content: 'ready' }, finish_reason: 'stop' }],
          },
    }),
  );
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/connect/openrouter`);
  await page.getByLabel('Key', { exact: true }).fill(KEY);
  await page.getByRole('button', { name: 'Find my models' }).click();
  await page.getByRole('button', { name: /Model/ }).click();
  await page.getByRole('option', { name: 'Lark 70B' }).click();
  await page.getByRole('button', { name: 'Test and connect' }).click();
  await expect(page.getByRole('heading', { name: /is connected\.$/ })).toBeVisible();

  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings/privacy`);
  const section = page.getByRole('region', { name: 'Your data' });
  const downloading = page.waitForEvent('download');
  await section.getByRole('button', { name: 'Download a backup' }).click();
  const download = await downloading;

  // Named for the day, and said so on the page.
  expect(download.suggestedFilename()).toMatch(/^fillfree-backup-\d{4}-\d{2}-\d{2}\.json$/);
  await expect(section.getByRole('status')).toHaveText(
    `Backup made: ${download.suggestedFilename()}. Look for it in your browser’s downloads.`,
  );

  // The file is a fillfree export of what's stored: the connection is in it, its key is not.
  const text = await readFile(await download.path(), 'utf8');
  const file = JSON.parse(text) as {
    format: string;
    tables: { settings: { key: string; value: unknown }[] };
  };
  expect(file.format).toBe('fillfree-export');
  const kept = file.tables.settings.find(({ key }) => key === 'aiConnections');
  expect(kept?.value).toEqual(await storedSetting(page, 'aiConnections'));
  expect(kept?.value).toEqual([expect.objectContaining({ kind: 'openrouter' })]);
  expect(text).not.toContain(KEY);
});

test('“Restore a backup” asks first, then puts back what the backup holds, and says which it was', async ({
  page,
  extensionId,
}) => {
  // A backup of settings as they start: the theme following the computer.
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings/privacy`);
  const section = page.getByRole('region', { name: 'Your data' });
  const downloading = page.waitForEvent('download');
  await section.getByRole('button', { name: 'Download a backup' }).click();
  const backup = await (await downloading).path();

  // Something changes after it: the theme is set to dark, and kept.
  const theme = page.getByRole('radiogroup', { name: 'Theme' });
  await part(page, 'Look and help').click();
  await theme.getByText('Dark', { exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect.poll(() => storedSetting(page, 'theme')).toBe('dark');
  await part(page, 'Privacy and data').click();

  // Chosen as a person chooses: "Choose a backup", then the browser's own file picker. Pressing
  // it is what lets the same file be chosen twice, as after a "Cancel".
  const choose = async (file: Parameters<FileChooser['setFiles']>[0]) => {
    const picking = page.waitForEvent('filechooser');
    await section.getByRole('button', { name: 'Choose a backup' }).click();
    await (await picking).setFiles(file);
  };

  // A file that isn't a backup changes nothing, and nothing is asked.
  await choose({
    name: 'notes.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"notes":"not a backup"}'),
  });
  await expect(section.getByRole('alert')).toHaveText(
    'That file isn’t a fillfree backup. Nothing changed.',
  );
  expect(await storedSetting(page, 'theme')).toBe('dark');

  // The backup: asked first, with "Cancel" leaving everything as it is.
  await choose(backup);
  const dialog = page.getByRole('dialog', { name: 'Replace everything with this backup?' });
  await expect(dialog).toContainText('It was made on');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();
  expect(await storedSetting(page, 'theme')).toBe('dark');

  // Then restored: every part of the page reads what's kept afresh, and the section says so.
  await choose(backup);
  await dialog.getByRole('button', { name: 'Replace everything' }).click();
  await expect(section.getByText('Restored the backup made on')).toBeVisible();
  await expect(section.getByRole('heading', { name: 'Your data' })).toBeFocused();
  await expect(part(page, 'Look and help')).toHaveAccessibleName(
    'Look and help Same as your computer',
  );
  await expect.poll(() => storedSetting(page, 'theme')).not.toBe('dark');
  // Said once. Another page of the dashboard and back, without loading again, and it's gone.
  const rail = page.getByRole('navigation', { name: 'fillfree' });
  await rail.getByRole('link', { name: 'Jobs' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Jobs' })).toBeVisible();
  await rail.getByRole('link', { name: 'Settings' }).click();
  await part(page, 'Privacy and data').click();
  await expect(section.getByRole('button', { name: 'Choose a backup' })).toBeVisible();
  await expect(section.getByText('Restored the backup made on')).toHaveCount(0);
  // And a visit later, it's just settings again.
  await page.reload();
  await expect(section.getByRole('button', { name: 'Choose a backup' })).toBeVisible();
  await expect(section.getByText('Restored the backup made on')).toHaveCount(0);
});
