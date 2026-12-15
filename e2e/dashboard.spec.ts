import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { spills } from './gallery';

/** Opens a page and waits for it: the dashboard reads the theme before it renders anything. */
const open = async (page: Page, extensionId: string, route = 'jobs') => {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/${route}`);
  await page.evaluate(() => document.fonts.ready);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
};

test('the dashboard opens on jobs, with every page in the rail', async ({ page, extensionId }) => {
  await open(page, extensionId);
  const rail = page.getByRole('navigation', { name: 'fillfree' });
  await expect(rail.getByRole('link')).toHaveText([
    'Jobs',
    'Applications',
    'Interviews',
    'Profiles',
    'Stories',
    'Documents',
    'Settings',
  ]);
  await expect(rail.getByRole('link', { name: 'Jobs' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Jobs');
  await expect(page.getByText('no jobs yet.', { exact: true })).toBeVisible();
  for (const link of await rail.getByRole('link').all()) {
    expect((await link.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  }
});

test('the keyboard can skip to the page, and moving lands on the new heading', async ({
  page,
  extensionId,
}) => {
  await open(page, extensionId);
  await page.keyboard.press('Tab');
  const skip = page.getByRole('button', { name: 'Skip to the page' });
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();

  const rail = page.getByRole('navigation', { name: 'fillfree' });
  await rail.getByRole('link', { name: 'Profiles' }).focus();
  await page.keyboard.press('Enter');
  const heading = page.getByRole('heading', { level: 1 });
  await expect(heading).toHaveText('Profiles');
  await expect(heading).toBeFocused();
  await expect(rail.getByRole('link', { name: 'Profiles' })).toHaveAttribute(
    'aria-current',
    'page',
  );

  // The address is the page, so back goes back.
  await page.goBack();
  await expect(heading).toHaveText('Jobs');
});

test('an address opens its page directly', async ({ page, extensionId }) => {
  await open(page, extensionId, 'settings');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Settings');
});

test('the dashboard follows the system theme until the user picks one', async ({
  page,
  extensionId,
}) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await open(page, extensionId);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

test('an empty state keeps to the lead measure on a wide page', async ({ page, extensionId }) => {
  await page.setViewportSize({ width: 2560, height: 900 });
  // Applications' and Interviews' empty states are their heads; Profiles keeps the card.
  await open(page, extensionId, 'profiles');
  const empty = page.getByRole('region', { name: 'no profile yet.' });
  expect((await empty.boundingBox())?.width).toBe(540);
});

for (const width of [1024, 2560]) {
  test(`nothing spills at ${String(width)}px`, async ({ page, extensionId }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page, extensionId, 'applications');
    expect(await spills(page.getByRole('main'))).toEqual([]);
    expect(await spills(page.getByRole('navigation', { name: 'fillfree' }))).toEqual([]);
  });
}
