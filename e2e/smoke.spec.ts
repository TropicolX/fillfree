import { expect, test } from './fixtures';

test('the built extension loads as Manifest V3 and its background starts', async ({
  serviceWorker,
  extensionId,
}) => {
  expect(extensionId).toMatch(/^[a-p]{32}$/);
  const manifest = await serviceWorker.evaluate(() => chrome.runtime.getManifest());
  expect(manifest.manifest_version).toBe(3);
  expect(manifest.name).toBe('fillfree');
});

test('fixture pages are served to the browser the extension runs in', async ({ context }) => {
  const page = await context.newPage();
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Fixture server' })).toBeVisible();
});

test('the fixture server refuses paths outside its folder', async ({ context }) => {
  const response = await context.request.get('/..%2f..%2fpackage.json');
  expect(response.status()).toBe(403);
});
